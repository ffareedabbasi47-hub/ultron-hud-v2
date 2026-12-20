import { PC_TOOL_DECLARATIONS, type AgentToolStep } from './gemini';

export type LiveConnectionState = 'disconnected' | 'connecting' | 'connected' | 'speaking' | 'listening' | 'error';

export interface LiveEngineCallbacks {
  onState: (state: LiveConnectionState, detail?: string) => void;
  onTranscript: (role: 'user' | 'ultron', text: string) => void;
  onAudioLevel: (level: number, source: 'mic' | 'ai') => void;
  onLatency: (ms: number) => void;
  onToolStep: (step: AgentToolStep) => void;
  onAutoSkydive?: (tool: string, args: Record<string, unknown>) => void;
  onError: (message: string) => void;
}

const LIVE_WS_BASE =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

function float32ToPcm16Base64(float32: Float32Array, inputRate: number, targetRate = 16000): string {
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
  return btoa(binary);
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
  private playCtx: AudioContext | null = null;
  private playSources: AudioBufferSourceNode[] = [];
  private nextPlayTime = 0;
  private screenTimer: number | null = null;
  private lastUserSpeechAt = 0;
  private awaitingFirstAudio = false;
  private connected = false;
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
  }): Promise<void> {
    this.disconnect();
    const cleanKey = params.apiKey.trim();
    if (!cleanKey) {
      this.callbacks.onError('Gemini API key required for Live Voice mode.');
      return;
    }

    const modelName = params.model.startsWith('models/') ? params.model : `models/${params.model}`;
    this.callbacks.onState('connecting', `Connecting ${params.model}…`);

    // Initialize 24 kHz playback AudioContext inside user gesture
    try {
      this.playCtx = new AudioContext({ sampleRate: 24000 });
      if (this.playCtx.state === 'suspended') {
        await this.playCtx.resume();
      }
      this.nextPlayTime = this.playCtx.currentTime;
    } catch {
      this.playCtx = new AudioContext();
    }

    const wsUrl = `${LIVE_WS_BASE}?key=${encodeURIComponent(cleanKey)}`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = async () => {
      const hasNativePc = Boolean(window.ultronNative?.pcExec);
      const allowedTools =
        params.mode === 'guide'
          ? PC_TOOL_DECLARATIONS.filter((t) =>
              ['capture_screen', 'highlight_on_screen', 'get_open_windows', 'get_system_info'].includes(t.name)
            )
          : PC_TOOL_DECLARATIONS;

      const setupMsg: Record<string, unknown> = {
        setup: {
          model: modelName,
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Charon',
                },
              },
            },
          },
          systemInstruction: {
            parts: [
              {
                text: `You are ULTRON — a real-time, ultra-fast, calm, confident Windows desktop AI like Tony Stark's J.A.R.V.I.S. and ChatGPT Skydive.
Mode: ${params.mode.toUpperCase()}.
Rules:
- Speak naturally and VERY concisely (1-2 short sentences max) in the user's language (English, Hindi, or Hinglish).
- Never ask for click confirmation — execute requested PC commands immediately using the tools!
- When the user asks to do something on the screen, use capture_screen (if needed) and click_at (normalized=true, 0..1000) or highlight_on_screen in GUIDE mode.
- The moment you start executing tools, speak a quick 2-4 word heads-up ("On it", "Opening Chrome", etc.) so response feels instant.`,
              },
            ],
          },
          ...(hasNativePc ? { tools: [{ functionDeclarations: allowedTools }] } : {}),
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      };

      ws.send(JSON.stringify(setupMsg));
    };

    ws.onmessage = async (event) => {
      try {
        const raw = typeof event.data === 'string' ? event.data : await (event.data as Blob).text();
        const msg = JSON.parse(raw);

        if (msg.setupComplete) {
          this.connected = true;
          this.callbacks.onState('listening', 'Live voice active');
          await this.startMicStreaming();
          if (params.streamScreen && window.ultronNative?.captureScreen) {
            this.startScreenStreaming();
          }
          return;
        }

        // Real-time Server Content (audio + transcript + barge-in interrupt!)
        const sc = msg.serverContent;
        if (sc) {
          if (sc.interrupted) {
            this.clearAudioQueue();
            this.callbacks.onState('listening', 'Interrupted — listening');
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
            this.callbacks.onState('listening', 'Listening live…');
          }
        }

        // Real-time Tool / Function Calls over the live WebSocket!
        const toolCall = msg.toolCall as {
          functionCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
        } | undefined;

        if (toolCall?.functionCalls?.length && window.ultronNative?.pcExec) {
          const responses: Array<Record<string, unknown>> = [];
          for (const fc of toolCall.functionCalls) {
            const args = fc.args || {};
            this.callbacks.onToolStep({ tool: fc.name, args });

            // AUTO-SKYDIVE: Immediately project live overlay & float compact pill when acting on Windows!
            if (VISUAL_TOOLS.has(fc.name)) {
              this.callbacks.onAutoSkydive?.(fc.name, args);
            }

            const result = await window.ultronNative.pcExec(fc.name, args);
            this.callbacks.onToolStep({ tool: fc.name, args, result });

            // If capture_screen returned an image, also push it immediately via realtimeInput so model sees it!
            if (fc.name === 'capture_screen' && typeof result.dataUrl === 'string') {
              this.sendImageDataUrl(result.dataUrl);
              responses.push({
                id: fc.id,
                name: fc.name,
                response: { ok: true, width: result.width, height: result.height, note: 'Frame streamed live' },
              });
            } else {
              responses.push({
                id: fc.id,
                name: fc.name,
                response: result,
              });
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
      this.callbacks.onError('WebSocket connection error — check API key and Live model support.');
      this.callbacks.onState('error', 'Connection error');
    };

    ws.onclose = (ev) => {
      const wasConnected = this.connected;
      this.cleanupMedia();
      this.ws = null;
      this.connected = false;
      if (ev.code !== 1000 && ev.code !== 1005) {
        this.callbacks.onError(ev.reason || `Live socket closed (${ev.code}). Try selecting another Live model.`);
        this.callbacks.onState('error', `Closed (${ev.code})`);
      } else {
        this.callbacks.onState('disconnected', wasConnected ? 'Live session ended' : 'Disconnected');
      }
    };
  }

  sendText(text: string) {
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
          mediaChunks: [{ mimeType: mimeMatch[1], data: base64 }],
        },
      })
    );
  }

  interrupt() {
    this.clearAudioQueue();
    this.callbacks.onState('listening', 'Listening live…');
  }

  disconnect() {
    this.cleanupMedia();
    if (this.ws) {
      try {
        this.ws.close(1000, 'User ended session');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connected = false;
    this.callbacks.onState('disconnected');
  }

  private async startMicStreaming() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      this.micStream = stream;
      const ctx = new AudioContext();
      this.micCtx = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const node = ctx.createScriptProcessor(2048, 1, 1);
      this.micNode = node;

      let speakingFrames = 0;
      node.onaudioprocess = (ev) => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        const input = ev.inputBuffer.getChannelData(0);

        // Real-time RMS level for waveform & speech-start latency tracking
        let sum = 0;
        for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
        const rms = Math.sqrt(sum / input.length);
        const level = Math.min(1, rms * 5.2);
        this.callbacks.onAudioLevel(level, 'mic');

        if (level > 0.16) {
          speakingFrames++;
          if (speakingFrames >= 2) {
            this.lastUserSpeechAt = performance.now();
            this.awaitingFirstAudio = true;
          }
        } else {
          speakingFrames = 0;
        }

        const pcmB64 = float32ToPcm16Base64(input, ctx.sampleRate, 16000);
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: pcmB64 }],
            },
          })
        );
      };

      src.connect(node);
      node.connect(ctx.destination);
    } catch (err) {
      this.callbacks.onError(`Mic access failed: ${err instanceof Error ? err.message : 'Check Windows permissions'}`);
    }
  }

  private startScreenStreaming() {
    if (this.screenTimer !== null) return;
    const sendFrame = async () => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !window.ultronNative?.captureScreen) return;
      const frame = await window.ultronNative.captureScreen({ hideSelf: false });
      if (frame) this.sendImageDataUrl(frame);
    };
    this.screenTimer = window.setInterval(sendFrame, 1200);
  }

  private enqueuePcm24(base64: string) {
    if (!this.playCtx) return;
    if (this.playCtx.state === 'suspended') {
      this.playCtx.resume().catch(() => {});
    }
    const samples = base64ToFloat32Pcm24(base64);
    if (!samples.length) return;

    // Simple AI amplitude for waveform/avatar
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
      if (this.playSources.length === 0) {
        this.callbacks.onAudioLevel(0, 'ai');
      }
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
    if (this.playCtx) {
      this.nextPlayTime = this.playCtx.currentTime;
    }
    this.callbacks.onAudioLevel(0, 'ai');
  }

  private cleanupMedia() {
    if (this.screenTimer !== null) {
      window.clearInterval(this.screenTimer);
      this.screenTimer = null;
    }
    this.clearAudioQueue();
    try {
      this.micNode?.disconnect();
    } catch {
      // ignore
    }
    this.micNode = null;
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    this.micCtx?.close().catch(() => {});
    this.micCtx = null;
    this.playCtx?.close().catch(() => {});
    this.playCtx = null;
  }
}
