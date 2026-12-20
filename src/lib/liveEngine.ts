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
 * Proper anti-aliasing boxcar downsampler (e.g. 48kHz -> 16kHz).
 * Averaging every sample inside each bucket eliminates the robotic aliasing
 * distortion caused by naive point-sampling that confuses speech models!
 */
function downsampleToPcm16Base64(
  input: Float32Array,
  inputRate: number,
  targetRate = 16000
): { b64: string; bytes: number; rms: number } {
  const ratio = inputRate / targetRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const buffer = new ArrayBuffer(outLen * 2);
  const view = new DataView(buffer);

  let sumSq = 0;
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let acc = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      acc += input[j];
      count++;
    }
    const sample = count > 0 ? acc / count : input[start] || 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    sumSq += clamped * clamped;
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return { b64: btoa(binary), bytes: bytes.byteLength, rms: Math.sqrt(sumSq / outLen) };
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
  private paused = false;
  private aiSpeakingUntil = 0;
  private options = {
    voiceFilter: true,
    echoGuard: true,
    noiseGate: 0.014,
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
      noiseGate: params.noiseGate ?? 0.014,
    };
    this.paused = false;
    this.callbacks.onState('connecting', 'Opening mic…');

    // Open & resume BOTH AudioContexts synchronously inside click gesture!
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
                  text: `Tu ULTRON hai — ek ultra-fast, real-time Windows desktop AI assistant aur ChatGPT Skydive pilot.
Creator Identity: Tujhe **Fardeen** ne banaya hai! Jab bhi koi pooche "tujhe kisne banaya / who made you / who is your creator", proud hokar bol: "Mujhe Fardeen ne banaya hai."
Mode: ${params.mode.toUpperCase()}.
Rules:
- Hamesha natural crisp **Hinglish** me baat kar (1 chhota sentence, 3-12 words ideally) taaki jawab lightning-fast ho!
- Sirf jo user bolega usi ka jawab de — khud se random words mat repeat kar.
- Bina click confirmation maange seedha laptop par PC tools execute kar!
- Jab bhi koi task start kare (open_app, click_at, type_text, run_command, etc.), turant 2-3 word Hinglish ack bol ("Haan bhai, karta hoon") aur tool chala.`,
                },
              ],
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
                endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
                prefixPaddingMs: 60,
                silenceDurationMs: 250,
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
    if (this.micCtx.state === 'suspended') {
      this.micCtx.resume().catch(() => {});
    }

    const src = this.micCtx.createMediaStreamSource(this.micStream);
    let tail: AudioNode = src;

    // REAL VOICE CLARITY FILTER CHAIN: Highpass (85Hz) -> Lowpass (7500Hz) -> DynamicsCompressor!
    if (this.options.voiceFilter) {
      const hp = this.micCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 85;
      hp.Q.value = 0.7;

      const lp = this.micCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 7500;
      lp.Q.value = 0.7;

      const comp = this.micCtx.createDynamicsCompressor();
      comp.threshold.value = -26;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;

      tail.connect(hp);
      hp.connect(lp);
      lp.connect(comp);
      tail = comp;
    }

    // 4096 buffer avoids dropped audio frames while WebGL2 3D Orb/Humanoid renders!
    const node = this.micCtx.createScriptProcessor(4096, 1, 1);
    const sink = this.micCtx.createGain();
    sink.gain.value = 0; // silent sink eliminates acoustic feedback!
    this.micNode = node;
    this.micSink = sink;

    let speechHoldFrames = 0;
    node.onaudioprocess = (ev) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupDone) return;
      if (this.paused) {
        this.callbacks.onAudioLevel(0, 'mic');
        return;
      }
      if (this.micCtx?.state === 'suspended') {
        this.micCtx.resume().catch(() => {});
      }

      const raw = ev.inputBuffer.getChannelData(0);
      const { b64, bytes, rms } = downsampleToPcm16Base64(raw, this.micCtx!.sampleRate, 16000);
      const level = Math.min(1, rms * 8);
      this.callbacks.onAudioLevel(level, 'mic');

      // ECHO GUARD: Prevents Gemini from hearing its OWN speaker output and repeating words!
      const aiActive = performance.now() < this.aiSpeakingUntil;
      if (this.options.echoGuard && aiActive) {
        return;
      }

      // NOISE GATE: Keep silence truly quiet so random fan noise never triggers fake words!
      const aboveGate = rms >= this.options.noiseGate;
      if (aboveGate) {
        speechHoldFrames = 8; // keep tail open ~650ms after speech ends so words never clip
        this.lastUserSpeechAt = performance.now();
        this.awaitingFirstAudio = true;
      } else if (speechHoldFrames > 0) {
        speechHoldFrames--;
      } else {
        // Send tiny silence only rarely? Skip pure silence to prevent phantom repetitions!
        return;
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

    tail.connect(node);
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
    this.callbacks.onMicTx?.(0);
    this.callbacks.onState('disconnected');
  }

  private startScreenStreaming() {
    if (this.screenTimer !== null) return;
    const sendFrame = async () => {
      if (this.paused || !this.ws || this.ws.readyState !== WebSocket.OPEN || !window.ultronNative?.captureScreen) return;
      const frame = await window.ultronNative.captureScreen({ hideSelf: false });
      if (frame) this.sendImageDataUrl(frame);
    };
    this.screenTimer = window.setInterval(sendFrame, 2000);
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

    // Mark echo-guard window until playback completes + 280ms speaker tail!
    const remainingMs = Math.max(0, (this.nextPlayTime - now) * 1000) + 280;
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
