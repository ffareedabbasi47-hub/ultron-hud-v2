import { MicLeveler, detection, captureProcessor } from './mic';
import { voiceCommand } from './voiceCommand';
import { PC_TOOL_DECLARATIONS, type AgentToolStep } from './gemini';
import { prepareReader, discardReader, wantsWhisper, speakOutLoud, stopSpeaking, mainAudio, delivery, LIVE_WS_BASE, base64ToFloat32Pcm24 } from './onlineVoice';
import { readyToStream, finishStream, orderedMode, orderedReply, LiveCue, liveSlangRule, requestedRoast, attachRoastCue, dostStyle } from './roast';

export type LiveConnectionState = 'disconnected' | 'connecting' | 'listening' | 'speaking' | 'paused' | 'error';

export interface MicDeviceInfo {
  deviceId: string;
  label: string;
}

export interface LiveEngineCallbacks {
  onState: (state: LiveConnectionState, detail?: string) => void;
  onUtterance?: (text: string) => void;
  onTranscript: (role: 'user' | 'ultron', text: string, turnId?: string) => void;
  onAudioLevel: (level: number, source: 'mic' | 'ai') => void;
  onMicTx?: (kbps: number) => void;
  onLatency: (ms: number) => void;
  onToolStep: (step: AgentToolStep) => void;
  onAutoSkydive?: (tool: string, args: Record<string, unknown>) => void;
  onSleepRequested?: () => void;
  onError: (message: string) => void;
}

export async function listMicrophones(): Promise<MicDeviceInfo[]> {
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    return devs
      .filter((d) => d.kind === 'audioinput')
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
  } catch {
    return [];
  }
}

/**
 * Clean linear PCM16 encoder with native 16kHz fast path (zero aliasing, zero tanh fuzz!).
 * Only uses adaptive linear gain (`gain`) so quiet speech stays crystal-clear without
 * distorting loud vowels or blowing up silent room hiss into fake invented words.
 */
function encodePcm16Base64(
  input: Float32Array,
  inputRate: number,
  gain = 1,
  sendSilence = false
): { b64: string; bytes: number; rms: number } {
  const targetRate = 16000;
  let outSamples: Float32Array;
  if (Math.abs(inputRate - targetRate) < 1) {
    outSamples = input;
  } else {
    // Fallback linear-interpolation resampler (cleaner than boxcar averaging!)
    const ratio = inputRate / targetRate;
    const outLen = Math.max(1, Math.floor(input.length / ratio));
    outSamples = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = input[idx] || 0;
      const s1 = input[Math.min(input.length - 1, idx + 1)] || s0;
      outSamples[i] = s0 + (s1 - s0) * frac;
    }
  }

  const buffer = new ArrayBuffer(outSamples.length * 2);
  const view = new DataView(buffer);
  let sumSq = 0;
  for (let i = 0; i < outSamples.length; i++) {
    const val = Math.max(-1, Math.min(1, outSamples[i] * gain));
    sumSq += val * val;
    view.setInt16(i * 2, sendSilence ? 0 : val < 0 ? val * 0x8000 : val * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return { b64: btoa(binary), bytes: bytes.byteLength, rms: Math.sqrt(sumSq / outSamples.length) };
}

const VISUAL_TOOLS = new Set([
  'capture_screen',
  'highlight_on_screen',
  'move_mouse',
  'click_at',
  'scroll',
  'type_text',
  'press_hotkey',
  'open_app',
  'focus_window',
  'office_word',
  'office_excel',
  'office_powerpoint',
  'office_outlook',
  'office_edit_word',
  'office_edit_excel',
  'office_edit_ppt',
  'play_video',
  'whatsapp_action',
  'email_assistant',
  'daily_brief',
  'alarm_reminder',
  'schedule_meeting',
  'get_weather_location',
  'connector_exec',
  'ui_elements',
  'click_element',
  'windows_setting',
  'manage_file',
  'run_command',
]);

export class GeminiLiveEngine {
  private ws: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private micCtx: AudioContext | null = null;
  private micNode: ScriptProcessorNode | AudioWorkletNode | null = null;
  private micSink: GainNode | null = null;
  private playCtx: AudioContext | null = null;
  private reminder?: string;
  private extraTimer?: number;
  private readingReply = false;
  private extraPlaying = false;
  private playSources: AudioBufferSourceNode[] = [];
  private nextPlayTime = 0;
  private screenTimer: number | null = null;
  private txTimer: number | null = null;
  private txBytesWindow = 0;
  private lastUserSpeechAt = 0;
  private awaitingFirstAudio = false;
  private setupDone = false;
  private paused = false;
  private executingTool = false;
  private aiSpeakingUntil = 0;
  private lastMicLevelAt = 0;
  private lastAiLevelAt = 0;
  private lastUnderrunAt = 0;
  private executedCallIds = new Set<string>();
  private completedActionTimes = new Map<string, number>();
  private lastAiTranscriptNorm = '';
  private lastAiTranscriptAt = 0;
  private options = {
    softVoice: true, voiceInterrupt: true, fastReply: true,
    voiceFilter: true,
    echoGuard: true,
    noiseGate: 0.026,
  };
  private callbacks: LiveEngineCallbacks;

  constructor(callbacks: LiveEngineCallbacks) {
    this.callbacks = callbacks;
  }

  get isActive(): boolean {
    return Boolean(this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING));
  }

  get isPaused(): boolean {
    return this.paused;
  }

  updateAudioOptions(opts: { softVoice?: boolean; voiceInterrupt?: boolean; voiceFilter?: boolean; echoGuard?: boolean; noiseGate?: number }) {
    const changed = opts.softVoice !== undefined && opts.softVoice !== this.options.softVoice;
    this.options = { ...this.options, ...opts };
    if (changed) {
      const track = this.micStream?.getAudioTracks()[0];
      if (track) void track.applyConstraints({ ...track.getConstraints(), noiseSuppression: !opts.softVoice }).catch(() => {});
    }
  }

  setPaused(nextPaused: boolean) {
    this.paused = nextPaused;
    if (nextPaused) {
      this.clearAudioQueue();
      this.callbacks.onAudioLevel(0, 'mic');
      this.callbacks.onMicTx?.(0);
      this.callbacks.onState('paused', 'PAUSED');
    } else if (this.setupDone) {
      this.callbacks.onState('listening', 'LISTENING');
    }
  }

  async connect(params: {
    apiKey: string;
    model: string;
    mode: 'guide' | 'act';
    streamScreen: boolean;
    micDeviceId?: string;
    softVoice?: boolean; voiceInterrupt?: boolean; fastReply?: boolean;
    voiceFilter?: boolean;
    echoGuard?: boolean;
    noiseGate?: number;
  }): Promise<void> {
    this.disconnect();
    const cleanKey = params.apiKey.trim();
    if (!cleanKey) {
      this.callbacks.onError('Gemini API key required for Live Voice.');
      return;
    }

    this.options = {
      softVoice: params.softVoice ?? true, voiceInterrupt: params.voiceInterrupt ?? true, fastReply: params.fastReply ?? true,
      voiceFilter: params.voiceFilter ?? true,
      echoGuard: params.echoGuard ?? true,
      noiseGate: params.noiseGate ?? 0.012,
    };
    this.paused = false;
    this.lastUserSpeechAt = 0;
    this.awaitingFirstAudio = false;
    this.executedCallIds.clear();
    this.completedActionTimes.clear();
    this.lastAiTranscriptNorm = '';
    this.lastAiTranscriptAt = 0;
    this.callbacks.onState('connecting', 'Opening mic…');

    try {
      this.playCtx = new AudioContext({ latencyHint: 'interactive' });
      await this.playCtx.resume();
      this.nextPlayTime = this.playCtx.currentTime;
    } catch {
      this.playCtx = new AudioContext();
      await this.playCtx.resume().catch(() => {});
    }

    try {
      const audioConstraint: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: !this.options.softVoice,
        autoGainControl: true,
        channelCount: 1,
        ...(params.micDeviceId ? { deviceId: { exact: params.micDeviceId } } : {}),
      };
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      // Let the audio engine resample continuously before 16 ms framing.
      try { this.micCtx = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' }); }
      catch { this.micCtx = new AudioContext({ latencyHint: 'interactive' }); }
      await this.micCtx.resume();
    } catch (err) {
      this.cleanupMedia();
      this.callbacks.onError(`Mic error: ${err instanceof Error ? err.message : 'Check Windows microphone'}`);
      this.callbacks.onState('error', 'Mic error');
      return;
    }

    const modelName = params.model.startsWith('models/') ? params.model : `models/${params.model}`;
    this.callbacks.onState('connecting', `Connecting ${params.model}…`);

    const ws = new WebSocket(`${LIVE_WS_BASE}?key=${encodeURIComponent(cleanKey)}`);
    ws.binaryType = 'arraybuffer';
    const decoder = new TextDecoder();
    this.ws = ws;

    ws.onopen = async () => {
      const hasNativePc = Boolean(window.ultronNative?.pcExec);
      const allowedTools =
        params.mode === 'guide'
          ? PC_TOOL_DECLARATIONS.filter((t) =>
              ['capture_screen', 'highlight_on_screen', 'get_open_windows', 'get_system_info', 'get_weather_location'].includes(t.name)
            )
          : PC_TOOL_DECLARATIONS;

      let liveContextLine = `Local Time: ${new Date().toLocaleString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`;
      try {
        const ctx = await Promise.race([
          window.ultronNative?.getLiveContext?.() ?? Promise.resolve(null),
          new Promise<null>((r) => setTimeout(() => r(null), 900)),
        ]);
        if (ctx?.ok) {
          liveContextLine = `LIVE CONTEXT — Time: ${ctx.clock.time} | Date: ${ctx.clock.date} | TZ: ${ctx.clock.timezone} | Location/Weather: ${ctx.summary}`;
        }
      } catch {}

      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

      ws.send(
        JSON.stringify({
          setup: {
            model: modelName,
            generationConfig: mainAudio,
            systemInstruction: {
              parts: [
                {
                  text: `Tu ULTRON hai. Tujhe Fardeen ne banaya hai.
${liveContextLine}
Language: User Hindi, **Hinglish**, English aur Gen-Z slang bolta hai. Dheemi awaaz mein bhi Hindi aur English code-switching sun. Names, numbers aur negation (mat, nahi) dhyaan se samajh. Chhoti pause, hesitation ya adhuri baat pe mat bol. Pehle poora sawaal sun, phir jawab ya tool call kar. Background noise ko command mat samajh. Agar risky command unclear hai toh sirf unclear hissa pooch, guess mat kar.
${dostStyle()}
${liveSlangRule(this.options.fastReply)}
Never speak while waiting. For tasks wait for the result and use its opening once. Give one continuous answer, no preamble or separate punchline.
${delivery}
Mode: ${params.mode.toUpperCase()}.
Rules:
1. Natural Gen-Z desi **Hinglish**, live dost ki tarah baat kar. Gaalibaaz mode mein casual sawaal par 2-4 sentences, action par result ke andar hi opening aur usi ka taana. Explanation maange toh dhang se samjha. "Ho gaya" pe mat ruk.
Agar koi joke bol chuka hai toh sirf uska pehla lafz badal ke phir mat bol. Har naye turn mein naya observation pakad.
2. **CLOSING, VIDEO, HOME & SLEEP (EXACT TOOLS!):**
   - "Soja / so ja / band ho ja / sleep / good night / bye" -> **\`sleep_ultron()\`** .
   - "Ye video band kar / video roko" -> **\`windows_setting(action: "close_video")\`**.
   - "Home par ja sab kuch band karke / sab band kar" -> **\`windows_setting(action: "go_home")\`**.
   - "Ye window band kar / isko band kar" -> **\`windows_setting(action: "close_active_window")\`**.
   - Specific app band -> **\`windows_setting(action: "app_close", value: "<name>")\`**.
   - Play/pause/next/prev -> \`media_play_pause\`, \`media_stop\`, \`media_next\`, \`media_prev\`.
3. **SETTINGS — ASLI KAAM KAR:** Wi-Fi -> \`wifi_on/off/toggle\`, Bluetooth -> \`bluetooth_on/off/toggle\`, Volume -> \`volume_set/mute_on/mute_off/mute_toggle\`, Dark/Light -> \`dark_mode/light_mode\`, Brightness -> \`brightness_set\`, Night Light -> \`night_light_toggle\`, Battery Saver -> \`battery_saver_toggle\`.
4. **Files (\`manage_file\`):** \`create_file\`, \`append_file\`, \`mkdir\`, \`copy\`, \`move\`, \`rename\`, \`delete\` (Recycle Bin!), \`search\`, \`organize\`, \`reveal\`.
5. **Time/Weather/Location:** \`get_weather_location()\`. **Alarms/Reminders:** \`alarm_reminder\`. **Meetings:** \`schedule_meeting\`.
6. **MS Office:** Create (\`office_word/excel/powerpoint\`), EDIT in-place (\`office_edit_word/excel/ppt\`), Outlook (\`office_outlook\`).
7. **SKYDIVE APP CONTROL:** \`ui_elements(query)\` / \`connector_exec(list_elements / read_page)\` -> \`click_element(name)\` / \`connector_exec(click)\`! Videos -> \`play_video(query)\`. WhatsApp -> \`whatsapp_action\`. Emails -> \`email_assistant\`. Updates -> \`daily_brief\`.
8. **NO REPEAT:** Ek kaam ka jawab sirf ek baar de!`,
                },
              ],
            },
            realtimeInputConfig: {
              automaticActivityDetection: detection(this.options.fastReply),
            },
            ...(hasNativePc ? { tools: [{ functionDeclarations: [...allowedTools, {
              name: 'requested_roast',
              description: (this.options.fastReply ? 'Use casual only for the scheduled fictional crush joke every 3-4 casual turns in mixed mode. Skip this tool for ordinary chat.' : 'Use casual for every ordinary Gaalibaaz chat turn.') + ' Other styles only on explicit request. Use gaali for gaali de. For a roast, use the returned line once and add a fresh callback from this call. Use crush only when explicitly asked for a crush, personal or breakup roast.',
              parameters: { type: 'OBJECT', properties: { style: { type: 'STRING', enum: ['general', 'crush', 'gaali', 'casual'] } }, required: ['style'] },
            }] }] } : {}),
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        })
      );
    };

    let turnId = "ultron-" + Date.now() + "-" + crypto.randomUUID();
    const cues = new LiveCue();
    let utterance = '';
    let pending: {input:string; text:string; audio:string[]; streaming:boolean; played:boolean} | undefined;
    let explicitRoast = false;
    let generationDone = false, transcriptDone = false, released = false;
    let usedTool = false;
    ws.onmessage = async (event) => {
      try {
        const raw = typeof event.data === 'string' ? event.data : decoder.decode(event.data);
        if (this.ws !== ws) return;
        const msg = JSON.parse(raw);
        if (msg.toolCall?.functionCalls?.some((fc: {name:string}) => fc.name !== 'requested_roast')) usedTool = true;

        if (msg.setupComplete) {
          this.setupDone = true;
          await this.attachMicPump();
          if (this.ws !== ws) return;
          if (params.streamScreen && window.ultronNative?.captureScreen) {
            this.startScreenStreaming();
          }
          this.callbacks.onState('listening', 'LISTENING');
          return;
        }

        const sc = msg.serverContent;
        if (sc) {
          if (sc.interrupted) {
            generationDone = transcriptDone = released = false;
            pending = undefined;
            explicitRoast = false;
            this.clearAudioQueue();
            if (!this.paused) this.callbacks.onState('listening', 'LISTENING');
            discardReader();
            turnId = "ultron-" + Date.now() + "-" + crypto.randomUUID();
            this.typedQuestion = '';
            utterance = '';
            usedTool = false;
          }
          if (sc.inputTranscription?.text) {
            this.cancelReminder();
            utterance += String(sc.inputTranscription.text);
          }
          const action = voiceCommand(utterance);
          if (sc.generationComplete) generationDone = true;
          if (sc.outputTranscription?.finished) transcriptDone = true;
          if (!released && !sc.interrupted && orderedMode() && (sc.outputTranscription?.text || sc.modelTurn?.parts?.some((p: any) => p.inlineData?.data))) {
            pending ??= {input:'', text:'', audio:[], streaming:false, played:false};
          }
          if (pending) pending.input = utterance || this.typedQuestion || pending.input;
          if (action === 'sleep' && (sc.inputTranscription?.finished || sc.turnComplete || sc.modelTurn)) {
            this.callbacks.onSleepRequested?.();
            return;
          }
          if (sc.turnComplete) {
            this.typedQuestion = '';
            if (utterance) this.callbacks.onUtterance?.(utterance);
            const fallback = !usedTool && !this.paused && action && action !== 'sleep' && window.ultronNative?.pcExec;
            utterance = '';
            usedTool = false;
            if (fallback) {
              const step = { tool: 'windows_setting', args: { action } };
              this.callbacks.onToolStep(step);
              const result = await fallback(step.tool, step.args);
              if (this.ws !== ws) return;
              this.callbacks.onToolStep({ ...step, result });
              if (!result.ok) this.callbacks.onError(String(result.error || 'Command failed'));
            }
          }
          if (sc.inputTranscription?.text) {
            const uTxt = String(sc.inputTranscription.text);
            if (uTxt.trim()) {
              this.callbacks.onTranscript('user', uTxt);
            }
          }
          if (!released && !sc.interrupted && sc.outputTranscription?.text) {
            const rawTxt = String(sc.outputTranscription.text);
            const norm = rawTxt.trim().toLowerCase().replace(/\s+/g, ' ');
            const nowMs = Date.now();
            // Suppress exact duplicate AI transcript replays within 6s
            if (!(norm.length >= 12 && norm === this.lastAiTranscriptNorm && nowMs - this.lastAiTranscriptAt < 6000)) {
              this.lastAiTranscriptNorm = norm;
              this.lastAiTranscriptAt = nowMs;
              if (pending) pending.text += rawTxt;
              if (!pending || pending.streaming) {
                this.callbacks.onTranscript('ultron', rawTxt, turnId);
              } else if (this.options.fastReply && !this.paused && readyToStream(pending.text)) {
                discardReader();
                pending.streaming = true;
                this.callbacks.onTranscript('ultron', pending.text, turnId);
                if (pending.audio.length) {
                  for (const chunk of pending.audio) this.enqueuePcm24(chunk);
                  pending.audio.length = 0;
                  pending.played = true;
                  this.callbacks.onState('speaking', 'SPEAKING');
                }
              } else if (this.options.fastReply && !this.paused && !sc.turnComplete && /[\s,.!?।]/u.test(pending.text.trimStart())) {
                prepareReader(wantsWhisper(pending.input));
              }
            }
          }
          const parts: Array<Record<string, unknown>> = sc.modelTurn?.parts || [];
          for (const part of parts) {
            if (released || sc.interrupted) break;
            const inline = part.inlineData as { mimeType?: string; data?: string } | undefined;
            if (inline?.data && inline.mimeType?.startsWith('audio/pcm')) {
              if (pending && !pending.streaming) { pending.audio.push(inline.data); continue; }
              if (pending) pending.played = true;
              this.enqueuePcm24(inline.data);
              this.callbacks.onState('speaking', 'SPEAKING');
            }
          }
          // Audio and transcription can finish in either order. Keep tool and
          // mic lifecycle tied to turnComplete, but do not wait out playback time.
          const early = this.options.fastReply && generationDone && transcriptDone &&
            pending?.text.trim() && pending.audio.length && !pending.streaming && !this.paused;
          if (!released && (sc.turnComplete || early)) {
            released = true;
            const reply = pending;
            pending = undefined;
            const explicit = explicitRoast;
            explicitRoast = false;
            if (reply?.streaming && !this.paused && !sc.interrupted) {
              // The original voice is already audible. Never replay a corrected copy.
              if (reply.played) finishStream(reply.input, reply.text, explicit);
              else if (reply.text) this.playLine(orderedReply(reply.input, reply.text, explicit), wantsWhisper(reply.input));
            } else if (reply && !this.paused && !sc.interrupted) {
              const line = orderedReply(reply.input, reply.text, explicit);
              if (line) this.callbacks.onTranscript('ultron', line, turnId);
              if (line && (line !== reply.text || !reply.audio.length)) {
                this.playLine(line, wantsWhisper(reply.input), reply.audio);
              } else if (reply.audio.length) {
                for (const chunk of reply.audio) this.enqueuePcm24(chunk);
                this.callbacks.onState('speaking', 'SPEAKING');
              }
            }
            discardReader();
          }
          if (sc.turnComplete) {
            generationDone = transcriptDone = released = false;
            turnId = "ultron-" + Date.now() + "-" + crypto.randomUUID();
            if (!this.paused && !this.playSources.length && this.extraTimer === undefined) {
              this.callbacks.onState('listening', 'LISTENING');
              this.playReminder();
            }
          }
        }

        const toolCall = msg.toolCall as {
          functionCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
        } | undefined;

        if (toolCall?.functionCalls?.some(fc => fc.name === 'sleep_ultron')) {
          this.callbacks.onSleepRequested?.();
          return;
        }
        if (toolCall?.functionCalls?.length && window.ultronNative?.pcExec) {
          this.executingTool = true;
          const responses: Array<Record<string, unknown>> = [];
          try {
            for (const fc of toolCall.functionCalls) {
              const callKey = fc.id || (fc.name === 'requested_roast' ? crypto.randomUUID() : '') || `${fc.name}-${JSON.stringify(fc.args || {})}`;
              const actionHash = `${fc.name}:${JSON.stringify(fc.args || {})}`;
              const lastDoneAt = this.completedActionTimes.get(actionHash) || 0;
              if (this.executedCallIds.has(callKey) || (fc.name !== 'requested_roast' && Date.now() - lastDoneAt < 2500)) {
                if (fc.id) {
                  responses.push({
                    id: fc.id,
                    name: fc.name,
                    response: { ok: true, deduped: true, note: 'Already executed — do NOT repeat announcement.' },
                  });
                }
                continue; // HARD DEDUP! Never run or announce same action twice!
              }
              this.executedCallIds.add(callKey);
              this.completedActionTimes.set(actionHash, Date.now());
              if (this.executedCallIds.size > 120) {
                const first = this.executedCallIds.values().next().value;
                if (first) this.executedCallIds.delete(first);
              }
              if (this.completedActionTimes.size > 80) {
                const firstK = this.completedActionTimes.keys().next().value;
                if (firstK) this.completedActionTimes.delete(firstK);
              }

              const args = fc.args || {};
              if (fc.name === 'requested_roast') {
                if (args.style === 'casual') {
                  const { theme, ...cue } = cues.take(turnId, utterance.trim() || this.typedQuestion || 'casual', this.options.fastReply);
                  if (this.options.fastReply && cue.opening) prepareReader(wantsWhisper(utterance || this.typedQuestion));
                  const response = cue.angle?.startsWith('Sawaal') ? { ...cue, theme } : cue;
                  responses.push({id:fc.id, name:fc.name, response});
                  continue;
                }
                explicitRoast = true;
                const joke = requestedRoast(args.style === 'gaali' ? 'gaali de' : args.style === 'crush' ? 'crush roast' : 'roast me');
                responses.push({ id: fc.id, name: fc.name, response: { joke: joke ?? 'Roast off hai.' } });
                continue;
              }
              this.callbacks.onToolStep({ tool: fc.name, args });
              if (VISUAL_TOOLS.has(fc.name)) {
                this.callbacks.onAutoSkydive?.(fc.name, args);
              }
              const result = await window.ultronNative.pcExec(fc.name, args);
              this.callbacks.onToolStep({ tool: fc.name, args, result });
              if (fc.name === 'capture_screen' && typeof result.dataUrl === 'string') {
                this.sendImageDataUrl(result.dataUrl);
                responses.push({
                  id: fc.id,
                  name: fc.name,
                  response: { ok: true, width: result.width, height: result.height },
                });
              } else {
                responses.push({ id: fc.id, name: fc.name, response: attachRoastCue(fc.name, args, result) });
              }
            }
            if (responses.length && this.ws?.readyState === WebSocket.OPEN) {
              this.ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
            }
          } finally {
            this.executingTool = false;
          }
        }
      } catch (err) {
        this.callbacks.onError(err instanceof Error ? err.message : 'Live message error');
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.callbacks.onError('WebSocket error — check API key & Live model.');
      this.callbacks.onState('error', 'Connection error');
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      const wasSetup = this.setupDone;
      this.cleanupMedia();
      this.ws = null;
      this.setupDone = false;
      if (ev.code !== 1000 && ev.code !== 1005) {
        this.callbacks.onError(ev.reason || `Live socket closed (${ev.code}). Try another Live model.`);
        this.callbacks.onState('error', `Closed (${ev.code})`);
      } else {
        this.callbacks.onState('disconnected', wasSetup ? 'Ended' : 'Disconnected');
      }
    };
  }

  private async attachMicPump() {
    if (!this.micStream || !this.micCtx) return;
    if (this.micCtx.state === 'suspended') this.micCtx.resume().catch(() => {});

    const ctx = this.micCtx;
    const src = ctx.createMediaStreamSource(this.micStream);
    const sink = ctx.createGain();
    sink.gain.value = 0;
    this.micSink = sink;
    const leveler = new MicLeveler();
    let speechSamples = 0;
    const pump = (raw: Float32Array) => {
      if (this.micCtx !== ctx) return;
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupDone) return;
      if (this.paused) {
        this.callbacks.onAudioLevel(0, 'mic');
        return;
      }
      if (this.micCtx?.state === 'suspended') this.micCtx.resume().catch(() => {});

      const aiActive = this.extraPlaying || this.playSources.length > 0 || performance.now() < this.aiSpeakingUntil;
      const frame = leveler.process(raw, this.options.softVoice, aiActive, this.options.voiceInterrupt);
      const { b64, bytes, rms } = encodePcm16Base64(raw, ctx.sampleRate, frame.gain, frame.muted);
      // Throttle React meter updates to ~12 FPS so SwiftShader CPU rendering never starves audio!
      const nowMs = performance.now();
      if (nowMs - this.lastMicLevelAt >= 85) {
        this.lastMicLevelAt = nowMs;
        const level = frame.muted ? 0 : Math.min(1, rms * 8.0);
        this.callbacks.onAudioLevel(level, 'mic');
      }

      // Stop a playing reminder before the server transcript arrives.
      speechSamples = frame.speaking ? speechSamples + raw.length : 0;
      if (!this.readingReply && speechSamples >= ctx.sampleRate * 0.096 && this.extraTimer !== undefined) {
        this.cancelReminder();
      }
      if (frame.speaking && !aiActive) {
        this.lastUserSpeechAt = performance.now();
        this.awaitingFirstAudio = true;
      }

      this.txBytesWindow += bytes;
      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              mimeType: 'audio/pcm;rate=16000',
              data: b64,
            },
          },
        })
      );
    };

    let node: AudioWorkletNode | ScriptProcessorNode;
    try {
      if (!ctx.audioWorklet || ctx.sampleRate !== 16000) throw new Error('Use compatibility input');
      const url = URL.createObjectURL(new Blob([captureProcessor], {type:'text/javascript'}));
      try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      if (this.micCtx !== ctx) return;
      const worklet = new AudioWorkletNode(ctx, 'ultron-mic', {channelCount:1, channelCountMode:'explicit'});
      worklet.port.onmessage = event => pump(event.data);
      node = worklet;
    } catch {
      if (this.micCtx !== ctx) return;
      const compat = ctx.createScriptProcessor(ctx.sampleRate <= 24000 ? 256 : 1024, 1, 1);
      compat.onaudioprocess = event => pump(event.inputBuffer.getChannelData(0));
      node = compat;
    }
    this.micNode = node;
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 75;
    src.connect(high);
    if (ctx.sampleRate > 16000) {
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 7200;
      high.connect(low).connect(node);
    } else high.connect(node);
    node.connect(sink);
    sink.connect(this.micCtx.destination);

    if (this.txTimer !== null) window.clearInterval(this.txTimer);
    this.txTimer = window.setInterval(() => {
      const kbps = Math.round((this.txBytesWindow / 1024) * 10) / 10;
      this.txBytesWindow = 0;
      this.callbacks.onMicTx?.(kbps);
    }, 1000);
  }

  private typedQuestion = '';

  currentLiveStyle() { return liveSlangRule(this.options.fastReply); }

  sendText(text: string): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    const clean = text.trim();
    if (!clean) return false;
    this.lastUserSpeechAt = performance.now();
    this.awaitingFirstAudio = true;
    this.clearAudioQueue();
    this.typedQuestion = clean;
    this.ws.send(
      JSON.stringify({
        realtimeInput: { text: clean },
      })
    );
    this.callbacks.onTranscript('user', clean);
    return true;
  }

  sendImageDataUrl(dataUrl: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (!dataUrl.startsWith('data:image/')) return;
    const [meta, base64] = dataUrl.split(',');
    const mimeMatch = meta.match(/data:(image\/[a-zA-Z+]+);base64/);
    if (!mimeMatch || !base64) return;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          video: { mimeType: mimeMatch[1], data: base64 },
        },
      })
    );
  }

  disconnect() {
    this.cleanupMedia();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Ended');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setupDone = false;
    this.paused = false;
    this.executingTool = false;
    this.lastUserSpeechAt = 0;
    this.awaitingFirstAudio = false;
    this.callbacks.onMicTx?.(0);
    this.callbacks.onState('disconnected');
  }

  private startScreenStreaming() {
    if (this.screenTimer !== null) return;
    const socket = this.ws;
    let capturing = false;
    const available = () => socket && this.ws === socket && socket.readyState === WebSocket.OPEN &&
      socket.bufferedAmount < 16384 && !this.paused && !this.executingTool && !this.extraPlaying &&
      (!this.awaitingFirstAudio || performance.now() - this.lastUserSpeechAt > 8000) &&
      performance.now() >= this.aiSpeakingUntil && performance.now() - this.lastUserSpeechAt >= 1200;
    const sendFrame = async () => {
      if (capturing || !available() || !window.ultronNative?.captureScreen) return;
      capturing = true;
      try {
        const frame = await window.ultronNative.captureScreen({ hideSelf: false });
        if (frame && available()) this.sendImageDataUrl(frame);
      } catch {
        // Skip this frame on a transient capture failure.
      } finally { capturing = false; }
    };
    this.screenTimer = window.setInterval(sendFrame, 5500);
  }

  private enqueuePcm24(base64: string) {
    this.cancelReminder();
    if (!this.playCtx) return;
    if (this.playCtx.state === 'suspended') this.playCtx.resume().catch(() => {});
    const samples = base64ToFloat32Pcm24(base64);
    if (!samples.length) return;

    const nowPerf = performance.now();
    if (nowPerf - this.lastAiLevelAt >= 85) {
      this.lastAiLevelAt = nowPerf;
      let sum = 0;
      for (let i = 0; i < samples.length; i += 8) sum += samples[i] * samples[i];
      const aiLevel = Math.min(1, Math.sqrt(sum / Math.max(1, samples.length / 8)) * 4.5);
      this.callbacks.onAudioLevel(aiLevel, 'ai');
    }

    const now = this.playCtx.currentTime;
    const isFreshStart = this.nextPlayTime <= now;
    if (isFreshStart) {
      // Gentle 16-sample fade-in on fresh burst / post-underrun so zero click/pop!
      const fadeLen = Math.min(16, samples.length);
      for (let i = 0; i < fadeLen; i++) samples[i] *= i / fadeLen;
      this.lastUnderrunAt = nowPerf;
    }

    const audioBuf = this.playCtx.createBuffer(1, samples.length, 24000);
    audioBuf.getChannelData(0).set(samples);
    const src = this.playCtx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.playCtx.destination);

    const lead = this.options.fastReply ? 0.035 : 0.15;
    const startAt = isFreshStart ? now + lead : this.nextPlayTime;
    src.start(startAt);
    if (this.awaitingFirstAudio && this.lastUserSpeechAt > 0) {
      const output = (this.playCtx.outputLatency || 0) + (this.playCtx.baseLatency || 0);
      const elapsed = nowPerf - this.lastUserSpeechAt + (startAt - now + output) * 1000;
      this.callbacks.onLatency(Math.round(elapsed));
      this.awaitingFirstAudio = false;
    }
    this.nextPlayTime = startAt + audioBuf.duration;

    const remainingMs = Math.max(0, (this.nextPlayTime - now) * 1000) + 80;
    this.aiSpeakingUntil = Math.max(this.aiSpeakingUntil, nowPerf + remainingMs);

    this.playSources.push(src);
    src.onended = () => {
      this.playSources = this.playSources.filter((s) => s !== src);
      if (this.playSources.length === 0) {
        this.callbacks.onAudioLevel(0, 'ai');
        if (this.ws && !this.paused && !this.extraPlaying) this.callbacks.onState('listening', 'LISTENING');
        this.playReminder();
      }
    };
    void this.lastUnderrunAt;
  }

  private cancelReminder() {
    if (this.extraTimer === undefined) return;
    window.clearTimeout(this.extraTimer);
    this.extraTimer = undefined;
    this.extraPlaying = false;
    this.readingReply = false;
    stopSpeaking();
  }

  readReminder(text: string) {
    this.reminder = text;
    this.playReminder();
  }

  private playReminder() {
    if (this.playSources.length || this.paused || !this.ws || this.extraTimer !== undefined) return;
    const line = this.reminder;
    this.reminder = undefined;
    if (!line) return;
    this.playLine(line, false, [], true);
  }

  private playLine(line: string, whisper: boolean, original: string[] = [], reminder = false) {
    this.cancelReminder();
    // Only a real user transcript or explicit stop cancels a reply. The raw
    // level detector also sees fan noise and speaker echo.
    this.readingReply = !reminder;
    let started = false;
    const finish = () => {
      if (this.extraTimer !== timer) return;
      window.clearTimeout(timer);
      this.extraTimer = undefined;
      this.extraPlaying = false;
      this.readingReply = false;
      this.aiSpeakingUntil = performance.now() + 220;
      if (this.reminder) queueMicrotask(() => this.playReminder());
      if (!this.paused && this.ws && !this.playSources.length) this.callbacks.onState('listening', 'LISTENING');
    };
    const recover = () => {
      if (this.extraTimer !== timer || !this.ws || this.paused) return;
      finish();
      if (!started && original.length) {
        // Reuse only Gemini's original PCM for this turn. Never replay after speech starts.
        for (const chunk of original) this.enqueuePcm24(chunk);
        this.callbacks.onState('speaking', 'SPEAKING');
      } else {
        this.callbacks.onError('Gemini online voice unavailable. Check your connection and voice model.');
      }
    };
    const timer = window.setTimeout(() => { recover(); stopSpeaking(); }, Math.max(22000, line.length * 180));
    this.extraTimer = timer;
    speakOutLoud(line, {
      fast: this.options.fastReply,
      firstAudioTimeout: original.length ? 3000 : undefined,
      whisper,
      onStart: (leadMs) => {
        if (!reminder && this.awaitingFirstAudio && this.lastUserSpeechAt > 0) {
          this.callbacks.onLatency(Math.round(performance.now() - this.lastUserSpeechAt + leadMs));
          this.awaitingFirstAudio = false;
        }
        started = true;
        this.extraPlaying = true;
        this.callbacks.onState('speaking', 'SPEAKING');
      },
      onError: recover,
      onEnd: finish,
    });
  }

  private clearAudioQueue() {
    discardReader();
    this.reminder = undefined;
    this.cancelReminder();
    for (const s of this.playSources) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    this.playSources = [];
    this.aiSpeakingUntil = 0;
    if (this.playCtx) this.nextPlayTime = this.playCtx.currentTime;
    this.callbacks.onAudioLevel(0, 'ai');
  }

  private cleanupMedia() {
    if (this.screenTimer !== null) {
      window.clearInterval(this.screenTimer);
      this.screenTimer = null;
    }
    if (this.txTimer !== null) {
      window.clearInterval(this.txTimer);
      this.txTimer = null;
    }
    this.txBytesWindow = 0;
    this.aiSpeakingUntil = 0;
    this.clearAudioQueue();
    try {
      if (this.micNode && 'port' in this.micNode) this.micNode.port.close();
      this.micNode?.disconnect();
      this.micSink?.disconnect();
    } catch {
      // ignore
    }
    this.micNode = null;
    this.micSink = null;
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    this.micCtx?.close().catch(() => {});
    this.micCtx = null;
    this.playCtx?.close().catch(() => {});
    this.playCtx = null;
  }
}
