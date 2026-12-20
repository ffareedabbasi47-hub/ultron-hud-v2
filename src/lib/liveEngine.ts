import { PC_TOOL_DECLARATIONS, type AgentToolStep } from './gemini';

export type LiveConnectionState = 'disconnected' | 'connecting' | 'connected' | 'speaking' | 'listening' | 'error';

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

function float32ToPcm16Base64(float32: Float32Array, inputRate: number, targetRate = 16000): { b64: string; bytes: number } {
  const ratio = inputRate / targetRate;
  const outLen = Math.max(1, Math.floor(float32.length / ratio));
  const buffer = new ArrayBuffer(outLen * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < outLen; i++) {
    const srcIdx = Math.min(float32.length - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, float32[srcIdx]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return { b64: btoa(binary), bytes: bytes.byteLength };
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
  private callbacks: LiveEngineCallbacks;

  constructor(callbacks: LiveEngineCallbacks) {
    this.callbacks = callbacks;
  }

  get isActive(): boolean {
    return Boolean(this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING));
  }

  async connect(params: {
    apiKey: string;
    model: string;
    mode: 'guide' | 'act';
    streamScreen: boolean;
    micDeviceId?: string;
  }): Promise<void> {
    this.disconnect();
    const cleanKey = params.apiKey.trim();
    if (!cleanKey) {
      this.callbacks.onError('Gemini API key required for Live Voice.');
      return;
    }

    this.callbacks.onState('connecting', 'Unlocking audio & mic…');

    // CRITICAL FIX #1: Open & resume BOTH AudioContexts SYNCHRONOUSLY inside user click gesture!
    // Creating AudioContext later inside ws.onmessage leaves it suspended on Windows/Electron (0 bytes sent!).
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
      this.micCtx = new AudioContext();
      await this.micCtx.resume();
    } catch (err) {
      this.cleanupMedia();
      this.callbacks.onError(`Mic blocked/missing: ${err instanceof Error ? err.message : 'Check Windows microphone'}`);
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
                  text: `Tu ULTRON hai — Tony Stark ke J.A.R.V.I.S. jaisa ultra-fast, smart Windows desktop AI assistant aur ChatGPT Skydive pilot.
Mode: ${params.mode.toUpperCase()}.
Rules:
- ALWAYS reply naturally in **Hinglish** (casual crisp Indian style, jaise: "Haan bhai, Chrome khol raha hoon", "Ho gaya, dekh le", "Battery/RAM bilkul chill hai"). Pure English sirf tab bolna jab user khud specifically English maange.
- Super SHORT & FAST responses (1 chhota sentence, 3-10 words ideally) taaki instant reply mile!
- Kabhi bhi click confirmation mat maang — seedha tools se laptop par action execute kar!
- Jab bhi koi PC tool call kare (open_app, click_at, type_text, highlight_on_screen, capture_screen, run_command), pehle 2-3 words ka instant Hinglish reply bol ("Haan bhai, karta hoon") aur turant tool execute kar!
- Screen actions ke liye zaroorat par capture_screen bula, phir normalized=true (0..1000) coordinates ke saath click_at ya GUIDE mode me highlight_on_screen use kar.`,
                },
              ],
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
                endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
                prefixPaddingMs: 60,
                silenceDurationMs: 220,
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
          this.callbacks.onState('listening', 'LIVE • MIC ACTIVE');
          return;
        }

        const sc = msg.serverContent;
        if (sc) {
          if (sc.interrupted) {
            this.clearAudioQueue();
            this.callbacks.onState('listening', 'Listening live…');
          }
          if (sc.inputTranscription?.text) {
            this.callbacks.onTranscript('user', String(sc.inputTranscription.text));
          }
          if (sc.outputTranscription?.text) {
            this.callbacks.onTranscript('ultron', String(sc.outputTranscription.text));
          }
          const parts: Array<Record<string, unknown>> = sc.modelTurn?.parts || [];
          for (const part of parts) {
            const inline = part.inlineData as { mimeType?: string; data?: string } | undefined;
            if (inline?.data && inline.mimeType?.startsWith('audio/pcm')) {
              if (this.awaitingFirstAudio && this.lastUserSpeechAt > 0) {
                const ttfa = Math.round(performance.now() - this.lastUserSpeechAt);
                if (ttfa > 20 && ttfa < 15000) this.callbacks.onLatency(ttfa);
                this.awaitingFirstAudio = false;
              }
              this.enqueuePcm24(inline.data);
              this.callbacks.onState('speaking', 'Speaking live…');
            }
          }
          if (sc.turnComplete) {
            this.callbacks.onState('listening', 'LIVE • MIC ACTIVE');
          }
        }

        const toolCall = msg.toolCall as {
          functionCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
        } | undefined;

        if (toolCall?.functionCalls?.length && window.ultronNative?.pcExec) {
          const responses: Array<Record<string, unknown>> = [];
          for (const fc of toolCall.functionCalls) {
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
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
          }
        }
      } catch (err) {
        this.callbacks.onError(err instanceof Error ? err.message : 'Live message error');
      }
    };

    ws.onerror = () => {
      this.callbacks.onError('WebSocket error — verify API key & Live model.');
      this.callbacks.onState('error', 'Connection error');
    };

    ws.onclose = (ev) => {
      const wasSetup = this.setupDone;
      this.cleanupMedia();
      this.ws = null;
      this.setupDone = false;
      if (ev.code !== 1000 && ev.code !== 1005) {
        this.callbacks.onError(ev.reason || `Live socket closed (${ev.code}). Try another Live model in Settings.`);
        this.callbacks.onState('error', `Closed (${ev.code})`);
      } else {
        this.callbacks.onState('disconnected', wasSetup ? 'Session ended' : 'Disconnected');
      }
    };
  }

  // CRITICAL FIX #2: Resume micCtx + route through SILENT GainNode(0) so onaudioprocess ALWAYS fires with zero echo!
  private attachMicPump() {
    if (!this.micStream || !this.micCtx) return;
    if (this.micCtx.state === 'suspended') {
      this.micCtx.resume().catch(() => {});
    }
    const src = this.micCtx.createMediaStreamSource(this.micStream);
    // 1024-sample buffer (~21ms latency) for near-instant speech pickup & barge-in!
    const node = this.micCtx.createScriptProcessor(1024, 1, 1);
    const sink = this.micCtx.createGain();
    sink.gain.value = 0; // silent sink prevents speaker feedback while keeping graph alive!
    this.micNode = node;
    this.micSink = sink;

    let speechFrames = 0;
    node.onaudioprocess = (ev) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupDone) return;
      if (this.micCtx?.state === 'suspended') {
        this.micCtx.resume().catch(() => {});
      }
      const input = ev.inputBuffer.getChannelData(0);

      let sum = 0;
      for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / input.length);
      const level = Math.min(1, rms * 6.5);
      this.callbacks.onAudioLevel(level, 'mic');

      if (level > 0.14) {
        speechFrames++;
        if (speechFrames >= 2) {
          this.lastUserSpeechAt = performance.now();
          this.awaitingFirstAudio = true;
        }
      } else {
        speechFrames = 0;
      }

      const { b64, bytes } = float32ToPcm16Base64(input, this.micCtx!.sampleRate, 16000);
      this.txBytesWindow += bytes;

      // Send standard Gemini Live realtimeInput audio chunk (PCM 16kHz mono little-endian)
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

    // Report real TX KB/s every second so user sees live proof mic is streaming!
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
    this.callbacks.onMicTx?.(0);
    this.callbacks.onState('disconnected');
  }

  private startScreenStreaming() {
    if (this.screenTimer !== null) return;
    const sendFrame = async () => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !window.ultronNative?.captureScreen) return;
      const frame = await window.ultronNative.captureScreen({ hideSelf: false });
      if (frame) this.sendImageDataUrl(frame);
    };
    this.screenTimer = window.setInterval(sendFrame, 1400);
  }

  private enqueuePcm24(base64: string) {
    if (!this.playCtx) return;
    if (this.playCtx.state === 'suspended') {
      this.playCtx.resume().catch(() => {});
    }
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
