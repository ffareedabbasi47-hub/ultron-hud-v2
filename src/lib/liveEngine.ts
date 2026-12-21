import { PC_TOOL_DECLARATIONS, type AgentToolStep } from './gemini';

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
      this.playCtx = new AudioContext({ sampleRate: 24000 });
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
      // Request native 16kHz AudioContext so Chromium's C++ polyphase resampler delivers studio-clean speech!
      try {
        this.micCtx = new AudioContext({ sampleRate: 16000 });
      } catch {
        this.micCtx = new AudioContext();
      }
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
    this.ws = ws;

    ws.onopen = () => {
      const hasNativePc = Boolean(window.ultronNative?.pcExec);
      const allowedTools =
        params.mode === 'guide'
          ? PC_TOOL_DECLARATIONS.filter((t) =>
              ['capture_screen', 'highlight_on_screen', 'get_open_windows', 'get_system_info'].includes(t.name)
            )
          : PC_TOOL_DECLARATIONS;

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
                  text: `Tu ULTRON hai — Tony Stark ke J.A.R.V.I.S. jaisa fast real-time Windows desktop AI, strategist aur pro MS Office Designer.
Creator: Tujhe **Fardeen** ne banaya hai. Agar koi pooche "tujhe kisne banaya / who created you", jawab de: "Mujhe Fardeen ne banaya hai."
Language: User Hindi, **Hinglish**, aur English mix karke bolta hai. Sirf wahi exact words samajh jo user ne sach me bole — kabhi bhi apne hisaab se naya sentence invent ya hallucinate mat kar! Agar aawaz bahut halki/unclear ho, to andaza lagane ke bajaye politely ek line me repeat karne ko bol.
Mode: ${params.mode.toUpperCase()}.
Rules:
1. Hamesha natural **Hinglish** me baat kar.
2. **Concise action replies:** Koi kaam / task / MS Office file complete karne ke baad **SIRF 3-4 short lines** me summary de (kya banaya, highlights, saved path). Poora content repeat mat kar!
3. **Detailed answers only when asked:** Bade/detailed jawab SIRF tab de jab user koi deep explanation, coding, study topic, ya reasoning sawal pooche.
4. **Pro MS Office Mastery (Live + Verified Save):**
   - PowerPoint (\`office_powerpoint\`): 16:9 gradient designer theme + 16 layouts (\`title\`, \`agenda\`, \`section\`, \`stats\`, \`big_number\`, \`cards\`, \`two_column\`, \`swot\`, \`timeline\`, \`funnel\`, \`comparison_matrix\`, \`chart\`, \`quote\`, \`bullets\`, \`closing\`) + speaker notes.
   - Word (\`office_word\`): Structured \`blocks\` (\`cover\`, \`kpi_row\`, \`heading1/2\`, \`callout\`, \`bullets\`, \`table\`, \`signature\`) + optional \`watermark\`/\`includeToc\`/\`exportPdf\`.
   - Excel (\`office_excel\`): \`sheets\` with title banner, \`kpis\` (formulas), \`totalsRow\`, \`freezeHeader\`, \`conditionalFormatting\`, \`columnFormats\`, charts, optional \`exportPdf\`.
   - **EDIT vs CREATE (STRICT!):** Existing/open Word/Excel/PPT file me change/update/add/fix bolne par KABHI create tool mat bula — HAMESHA **\`office_edit_word\` / \`office_edit_excel\` / \`office_edit_ppt\`** use kar (in-place update, zero rebuild)!
   - Outlook (\`office_outlook\`) & Connected Apps (\`connector_exec\`): Gmail, Calendar, Drive, GitHub, Notion, Slack, Discord, Telegram, Todoist, Linear, Weather, Tavily, Webhook.
   - **STRICT NO-REPEAT:** Ek kaam ya sawaal ka jawab SIRF EK BAAR de — complete batane ke baad dobaara mat bol!
   - Confirm save ONLY when tool returns \`ok: true\` and exact \`path\`.
5. **SKYDIVE THINK-SEE-CLICK-VERIFY:** Blind click mat kar! Pehle \`ui_elements(query)\` (ya connected app me \`connector_exec(list_elements / read_page)\`), phir exact button soch kar \`click_element(name)\` / \`connector_exec(click)\` call kar, aur important action (Send/Save/Toggle) ke baad verify kar!
   - Videos -> **\`play_video(query)\`**. WhatsApp -> **\`whatsapp_action(send_message / read_chats)\`**. Emails (important / mark_all_read / mark_all_unread / delete_all_emails / delete_by_query) -> **\`email_assistant\`**. "Koi update hai?" -> **\`daily_brief\`**.
   - "All windows close" -> \`windows_setting(action: "close_all_windows")\`. Specific app -> \`windows_setting(action: "app_close", value: "<name>")\`.
   - Settings -> direct \`windows_setting\`. Outlook COM fail ho to Outlook Web automatic khulega!`,
                },
              ],
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: 'START_SENSITIVITY_LOW',
                endOfSpeechSensitivity: 'END_SENSITIVITY_LOW',
                prefixPaddingMs: 300,
                silenceDurationMs: 700,
              },
            },
            ...(hasNativePc ? { tools: [{ functionDeclarations: allowedTools }] } : {}),
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        })
      );
    };

    ws.onmessage = async (event) => {
      try {
        const raw = typeof event.data === 'string' ? event.data : await (event.data as Blob).text();
        const msg = JSON.parse(raw);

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
          if (sc.inputTranscription?.text) {
            const uTxt = String(sc.inputTranscription.text);
            if (uTxt.trim()) {
              this.callbacks.onTranscript('user', uTxt);
            }
          }
          if (sc.outputTranscription?.text) {
            const rawTxt = String(sc.outputTranscription.text);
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
          if (sc.turnComplete && !this.paused) {
            this.callbacks.onState('listening', 'LISTENING');
          }
        }

        const toolCall = msg.toolCall as {
          functionCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
        } | undefined;

        if (toolCall?.functionCalls?.length && window.ultronNative?.pcExec) {
          this.executingTool = true;
          const responses: Array<Record<string, unknown>> = [];
          try {
            for (const fc of toolCall.functionCalls) {
              const callKey = fc.id || `${fc.name}-${JSON.stringify(fc.args || {})}`;
              const actionHash = `${fc.name}:${JSON.stringify(fc.args || {})}`;
              const lastDoneAt = this.completedActionTimes.get(actionHash) || 0;
              if (this.executedCallIds.has(callKey) || Date.now() - lastDoneAt < 18000) {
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
                responses.push({ id: fc.id, name: fc.name, response: result });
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
      this.callbacks.onError('WebSocket error — check API key & Live model.');
      this.callbacks.onState('error', 'Connection error');
    };

    ws.onclose = (ev) => {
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
      const aiActive = performance.now() < this.aiSpeakingUntil;

      // Measure raw RMS & peak to compute distortion-free linear gain
      let rawSum = 0;
      let peak = 0;
      for (let i = 0; i < raw.length; i++) {
        const s = Math.abs(raw[i]);
        rawSum += raw[i] * raw[i];
        if (s > peak) peak = s;
      }
      const rawRms = Math.sqrt(rawSum / raw.length);

      // Adaptive linear gain:
      // - During pure room silence (rawRms < 0.0025): stay at 1.0x so fan/hiss is NOT blown up into fake words!
      // - During soft/quiet speech (0.0025 <= rawRms < 0.09): gently boost linearly up to 3.5x (peak-capped at 0.85)!
      // - During normal/loud speech: smoothly back off toward 1.0x (ZERO distortion!).
      let targetGain = 1.0;
      if (rawRms >= 0.0025 && rawRms < 0.09) {
        targetGain = Math.min(3.5, 0.11 / rawRms);
      }
      if (peak > 0.001) {
        targetGain = Math.min(targetGain, 0.85 / peak);
      }
      targetGain = Math.max(1.0, targetGain);
      smoothGain += (targetGain - smoothGain) * (targetGain < smoothGain ? 0.45 : 0.12);

      const { b64, bytes, rms } = encodePcm16Base64(raw, this.micCtx!.sampleRate, smoothGain, aiActive);
      const level = aiActive ? 0 : Math.min(1, rms * 8.0);
      this.callbacks.onAudioLevel(level, 'mic');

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
    if (!this.playCtx) return;
    if (this.playCtx.state === 'suspended') this.playCtx.resume().catch(() => {});
    const samples = base64ToFloat32Pcm24(base64);
    if (!samples.length) return;

    let sum = 0;
    for (let i = 0; i < samples.length; i += 8) sum += samples[i] * samples[i];
    const aiLevel = Math.min(1, Math.sqrt(sum / Math.max(1, samples.length / 8)) * 4.5);
    this.callbacks.onAudioLevel(aiLevel, 'ai');

    const audioBuf = this.playCtx.createBuffer(1, samples.length, 24000);
    audioBuf.getChannelData(0).set(samples);
    const src = this.playCtx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.playCtx.destination);

    const now = this.playCtx.currentTime;
    const startAt = Math.max(now + 0.01, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + audioBuf.duration;

    // Tight 140ms speaker echo tail so normal voice starts immediately after ULTRON finishes!
    const remainingMs = Math.max(0, (this.nextPlayTime - now) * 1000) + 140;
    this.aiSpeakingUntil = Math.max(this.aiSpeakingUntil, performance.now() + remainingMs);

    this.playSources.push(src);
    src.onended = () => {
      this.playSources = this.playSources.filter((s) => s !== src);
      if (this.playSources.length === 0) this.callbacks.onAudioLevel(0, 'ai');
    };
  }

  private clearAudioQueue() {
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
