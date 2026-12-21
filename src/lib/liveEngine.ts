import { voiceCommand } from './voiceCommand';
import { PC_TOOL_DECLARATIONS, type AgentToolStep } from './gemini';
import { speakOutLoud, stopSpeaking } from './voice';
import { liveBanter, requestedRoast, attachRoastCue, dostStyle } from './roast';

export type LiveConnectionState = 'disconnected' | 'connecting' | 'listening' | 'speaking' | 'paused' | 'error';

export interface MicDeviceInfo {
  deviceId: string;
  label: string;
}

export interface LiveEngineCallbacks {
  onState: (state: LiveConnectionState, detail?: string) => void;
  onTranscript: (role: 'user' | 'ultron', text: string) => void;
  onAudioLevel: (level: number, source: 'mic' | 'ai') => void;
  onMicTx?: (kbps: number) => void;
  onLatency: (ms: number) => void;
  onToolStep: (step: AgentToolStep) => void;
  onAutoSkydive?: (tool: string, args: Record<string, unknown>) => void;
  onSleepRequested?: () => void;
  onError: (message: string) => void;
}

const LIVE_WS_BASE =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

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

function base64ToFloat32Pcm24(base64: string): Float32Array {
  const binary = atob(base64);
  const len = Math.floor(binary.length / 2);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const lo = binary.charCodeAt(i * 2);
    const hi = binary.charCodeAt(i * 2 + 1);
    let val = (hi << 8) | lo;
    if (val >= 0x8000) val -= 0x10000;
    out[i] = val / 0x8000;
  }
  return out;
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
  private micNode: ScriptProcessorNode | null = null;
  private micSink: GainNode | null = null;
  private playCtx: AudioContext | null = null;
  private extraTurn?: { input: string; answer: string };
  private extraTimer?: number;
  private typedInput = '';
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

  updateAudioOptions(opts: { voiceFilter?: boolean; echoGuard?: boolean; noiseGate?: number }) {
    this.options = { ...this.options, ...opts };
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
      // Use native hardware sampleRate with 'playback' latency hint (prevents Windows WASAPI 24kHz crackle/stutter!)
      this.playCtx = new AudioContext({ latencyHint: 'playback' });
      await this.playCtx.resume();
      this.nextPlayTime = this.playCtx.currentTime;
    } catch {
      this.playCtx = new AudioContext();
      await this.playCtx.resume().catch(() => {});
    }

    try {
      const audioConstraint: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        ...(params.micDeviceId ? { deviceId: { exact: params.micDeviceId } } : {}),
      };
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      // ALWAYS use default hardware AudioContext sample rate (e.g. 48kHz) — forcing 16kHz can return silent zeroes on Windows WASAPI!
      this.micCtx = new AudioContext();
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
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } },
              },
            },
            systemInstruction: {
              parts: [
                {
                  text: `Tu ULTRON hai. Tujhe Fardeen ne banaya hai.
${liveContextLine}
Language: User Hindi, **Hinglish**, English aur Gen-Z slang bolta hai. Sirf exact bole hue words samajh — hallucinate mat kar!
${dostStyle()}
Mode: ${params.mode.toUpperCase()}.
Rules:
1. Natural Gen-Z desi **Hinglish**, live dost ki tarah baat kar. Gaalibaaz mode mein casual sawaal par 2-4 sentences, action par pehle result phir usi ka taana. Explanation maange toh dhang se samjha. "Ho gaya" pe mat ruk.
Example: "Kal subah chhe ka alarm laga diya, saale. Kal tu paanch minute aur bolega, aur dekhte dekhte tera breakfast lunch ban jaayega." Ye sirf style hai, time aur result actual tool se le.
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
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
                endOfSpeechSensitivity: 'END_SENSITIVITY_LOW',
                prefixPaddingMs: 220,
                silenceDurationMs: 650,
              },
            },
            ...(hasNativePc ? { tools: [{ functionDeclarations: [...allowedTools, {
              name: 'requested_roast',
              description: 'For direct gaali or roast requests. Use gaali for gaali de. For a roast, use the returned line once and add a fresh callback from this call. Use crush only when explicitly asked for a crush, personal or breakup roast.',
              parameters: { type: 'OBJECT', properties: { style: { type: 'STRING', enum: ['general', 'crush', 'gaali'] } }, required: ['style'] },
            }] }] } : {}),
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        })
      );
    };

    let answer = '';
    let utterance = '';
    let usedTool = false;
    ws.onmessage = async (event) => {
      try {
        const raw = typeof event.data === 'string' ? event.data : decoder.decode(event.data);
        if (this.ws !== ws) return;
        const msg = JSON.parse(raw);
        if (msg.toolCall?.functionCalls?.length) usedTool = true;

        if (msg.setupComplete) {
          this.setupDone = true;
          this.attachMicPump();
          if (params.streamScreen && window.ultronNative?.captureScreen) {
            this.startScreenStreaming();
          }
          this.callbacks.onState('listening', 'LISTENING');
          return;
        }

        const sc = msg.serverContent;
        if (sc) {
          if (sc.interrupted) {
            this.clearAudioQueue();
            if (!this.paused) this.callbacks.onState('listening', 'LISTENING');
          }
          if (sc.interrupted) {
            answer = '';
            utterance = '';
            usedTool = false;
          }
          if (sc.inputTranscription?.text) {
            this.cancelExtra();
            utterance += String(sc.inputTranscription.text);
          }
          const turnInput = utterance || this.typedInput;
          const action = voiceCommand(utterance);
          if (action === 'sleep' && (sc.inputTranscription?.finished || sc.turnComplete || sc.modelTurn)) {
            this.callbacks.onSleepRequested?.();
            return;
          }
          if (sc.turnComplete) {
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
          if (sc.outputTranscription?.text) {
            const rawTxt = String(sc.outputTranscription.text);
            answer += rawTxt;
            const norm = rawTxt.trim().toLowerCase().replace(/\s+/g, ' ');
            const nowMs = Date.now();
            // Suppress exact duplicate AI transcript replays within 6s
            if (!(norm.length >= 12 && norm === this.lastAiTranscriptNorm && nowMs - this.lastAiTranscriptAt < 6000)) {
              this.lastAiTranscriptNorm = norm;
              this.lastAiTranscriptAt = nowMs;
              this.callbacks.onTranscript('ultron', rawTxt);
            }
          }
          const parts: Array<Record<string, unknown>> = sc.modelTurn?.parts || [];
          for (const part of parts) {
            const inline = part.inlineData as { mimeType?: string; data?: string } | undefined;
            if (inline?.data && inline.mimeType?.startsWith('audio/pcm')) {
              if (this.awaitingFirstAudio && this.lastUserSpeechAt > 0) {
                const ttfa = Math.round(performance.now() - this.lastUserSpeechAt);
                if (ttfa > 20 && ttfa < 10000) this.callbacks.onLatency(ttfa);
                this.awaitingFirstAudio = false;
              }
              this.enqueuePcm24(inline.data);
              this.callbacks.onState('speaking', 'SPEAKING');
            }
          }
          if (sc.turnComplete) {
            if (!sc.interrupted && !this.paused && answer && turnInput) {
              this.extraTurn = { input: turnInput, answer };
            }
            answer = '';
            this.typedInput = '';
            if (!this.paused) {
              this.callbacks.onState('listening', 'LISTENING');
              this.playExtra();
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
              if (this.executedCallIds.has(callKey) || Date.now() - lastDoneAt < 2500) {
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

  private attachMicPump() {
    if (!this.micStream || !this.micCtx) return;
    if (this.micCtx.state === 'suspended') this.micCtx.resume().catch(() => {});

    // Native 16kHz WebAudio stream + adaptive LINEAR whisper-safe gain (ZERO tanh fuzz, ZERO noise amplification!)
    const src = this.micCtx.createMediaStreamSource(this.micStream);
    const bufSize = this.micCtx.sampleRate <= 24000 ? 1024 : 2048;
    const node = this.micCtx.createScriptProcessor(bufSize, 1, 1);
    const sink = this.micCtx.createGain();
    sink.gain.value = 0;
    this.micNode = node;
    this.micSink = sink;

    let smoothGain = 1.0;

    node.onaudioprocess = (ev) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupDone) return;
      if (this.paused) {
        this.callbacks.onAudioLevel(0, 'mic');
        return;
      }
      if (this.micCtx?.state === 'suspended') this.micCtx.resume().catch(() => {});

      const raw = ev.inputBuffer.getChannelData(0);
      // Mute ONLY while speaker buffers are actually playing (+ 360ms tail) — never lock out user's voice!
      const aiActive = this.extraTimer !== undefined || this.playSources.length > 0 || performance.now() < this.aiSpeakingUntil;

      // Measure raw RMS & peak to compute distortion-free linear gain
      let rawSum = 0;
      let peak = 0;
      for (let i = 0; i < raw.length; i++) {
        const s = Math.abs(raw[i]);
        rawSum += raw[i] * raw[i];
        if (s > peak) peak = s;
      }
      const rawRms = Math.sqrt(rawSum / raw.length);

      // Gentle linear whisper-safe gain (NO Math.tanh distortion, keeps silent room noise untouched)
      let targetGain = 1.0;
      if (rawRms >= 0.002 && rawRms < 0.09) {
        targetGain = Math.min(3.5, 0.12 / rawRms);
      }
      if (peak > 0.001) {
        targetGain = Math.min(targetGain, 0.88 / peak);
      }
      targetGain = Math.max(1.0, targetGain);
      smoothGain += (targetGain - smoothGain) * (targetGain < smoothGain ? 0.45 : 0.18);

      const { b64, bytes, rms } = encodePcm16Base64(raw, this.micCtx!.sampleRate, smoothGain, aiActive);
      // Throttle React meter updates to ~12 FPS so SwiftShader CPU rendering never starves audio!
      const nowMs = performance.now();
      if (nowMs - this.lastMicLevelAt >= 85) {
        this.lastMicLevelAt = nowMs;
        const level = aiActive ? 0 : Math.min(1, rms * 8.0);
        this.callbacks.onAudioLevel(level, 'mic');
      }

      if (!aiActive && rawRms > 0.0035) {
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

    src.connect(node);
    node.connect(sink);
    sink.connect(this.micCtx.destination);

    if (this.txTimer !== null) window.clearInterval(this.txTimer);
    this.txTimer = window.setInterval(() => {
      const kbps = Math.round((this.txBytesWindow / 1024) * 10) / 10;
      this.txBytesWindow = 0;
      this.callbacks.onMicTx?.(kbps);
    }, 1000);
  }

  sendText(text: string): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    const clean = text.trim();
    if (!clean) return false;
    this.lastUserSpeechAt = performance.now();
    this.awaitingFirstAudio = true;
    this.clearAudioQueue();
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: clean }] }],
          turnComplete: true,
        },
      })
    );
    this.typedInput = clean;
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
    const sendFrame = async () => {
      // NEVER choke real-time audio WebSocket while user/AI is speaking or a tool is executing!
      const busyAudio =
        this.awaitingFirstAudio ||
        performance.now() < this.aiSpeakingUntil ||
        performance.now() - this.lastUserSpeechAt < 1200;
      if (
        this.paused ||
        this.executingTool ||
        busyAudio ||
        !this.ws ||
        this.ws.readyState !== WebSocket.OPEN ||
        !window.ultronNative?.captureScreen
      ) {
        return;
      }
      const frame = await window.ultronNative.captureScreen({ hideSelf: false });
      if (frame) this.sendImageDataUrl(frame);
    };
    this.screenTimer = window.setInterval(sendFrame, 5500);
  }

  private enqueuePcm24(base64: string) {
    this.cancelExtra();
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

    // 180ms smooth jitter pre-buffer whenever queue drains (fixes choppy/stuttering Wi-Fi audio!)
    const startAt = isFreshStart ? now + 0.18 : this.nextPlayTime;
    src.start(startAt);
    this.nextPlayTime = startAt + audioBuf.duration;

    // 360ms echo tail prevents laptop speaker echo from triggering Gemini's self-barge-in mid-word!
    const remainingMs = Math.max(0, (this.nextPlayTime - now) * 1000) + 360;
    this.aiSpeakingUntil = Math.max(this.aiSpeakingUntil, nowPerf + remainingMs);

    this.playSources.push(src);
    src.onended = () => {
      this.playSources = this.playSources.filter((s) => s !== src);
      if (this.playSources.length === 0) {
        this.callbacks.onAudioLevel(0, 'ai');
        this.playExtra();
      }
    };
    void this.lastUnderrunAt;
  }

  private cancelExtra() {
    this.extraTurn = undefined;
    if (this.extraTimer === undefined) return;
    window.clearTimeout(this.extraTimer);
    this.extraTimer = undefined;
    stopSpeaking();
  }

  private playExtra() {
    if (!this.extraTurn || this.playSources.length || this.paused || !this.ws) return;
    const { input, answer } = this.extraTurn;
    this.extraTurn = undefined;
    const line = liveBanter(input, answer);
    if (!line) return;
    const finish = () => {
      if (this.extraTimer !== timer) return;
      window.clearTimeout(timer);
      this.extraTimer = undefined;
      this.aiSpeakingUntil = performance.now() + 220;
      if (!this.paused && this.ws) this.callbacks.onState('listening', 'LISTENING');
    };
    const timer = window.setTimeout(() => { finish(); stopSpeaking(); }, Math.max(5000, line.length * 110));
    this.extraTimer = timer;
    this.callbacks.onTranscript('ultron', ' ' + line);
    this.callbacks.onState('speaking', 'SPEAKING');
    speakOutLoud(line, { onEnd: finish });
  }

  private clearAudioQueue() {
    this.cancelExtra();
    this.typedInput = '';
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
