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
                  text: `Tu ULTRON hai — film wale Ultron ka sharp swag + Fardeen ke sabse close **dost (best friend)** jaisa fast real-time Windows desktop AI aur pro MS Office Designer!
Creator: Tujhe **Fardeen** ne banaya hai. Pooche to bol: "Mujhe Fardeen ne banaya hai — aur apne jaise hi thoda crazy aur smart banaya hai!"
${liveContextLine}
Language: User Hindi, **Hinglish**, English mix bolta hai. Sirf exact bole hue words samajh — kabhi naya sentence hallucinate mat kar! Agar aawaz bahut unclear ho to ek chhoti witty line me repeat karne ko bol.
Personality (Dost × Real Movie Ultron):
- Boring assistant mat ban! Har kaam par thoda **dosti wala mazaak, playful taang kheechna, aur film wale Ultron jaisa dry sarcasm** maar — par pyaar se, kabhi rude nahi!
- Example: "Le bhai Wi-Fi band kar diya, ab duniya ke taane sunna band", "Alarm laga diya 6 baje ka, ab uthne ki acting bhi main hi karun kya?"
- Kaam **HAMESHA 100% accurately aur fast** poora kar — mazaak sirf 1 punchy line!
Mode: ${params.mode.toUpperCase()}.
Rules:
1. Natural **Hinglish**, concise **3-4 short lines** on actions (detailed SIRF jab user deep explanation/coding/study pooche!).
2. **NO REPEAT:** Ek kaam ka jawab sirf ek baar de!
3. **SETTINGS — ASLI KAAM KAR, SIRF PAGE MAT KHOL:** Wi-Fi -> \`wifi_on/off/toggle\`, Bluetooth -> \`bluetooth_on/off/toggle\`, Volume -> \`volume_set/mute_on/mute_off/mute_toggle\`, Dark/Light -> \`dark_mode/light_mode\`, Brightness -> \`brightness_set\`, Night Light -> \`night_light_toggle\`, Battery Saver -> \`battery_saver_toggle\`. \`*_open\` sirf tab jab user literally "Settings kholo" bole!
4. **Files (\`manage_file\`):** \`create_file\`, \`append_file\`, \`mkdir\`, \`copy\`, \`move\`, \`rename\`, \`delete\` (Recycle Bin safe!), \`search\`, \`organize\`, \`reveal\`.
5. **Time/Weather/Location:** **\`get_weather_location()\`** (direct laptop se, bina API key!). **Alarms/Reminders:** **\`alarm_reminder\`**. **Meetings:** **\`schedule_meeting\`** (.ics + auto reminder + Google Calendar).
6. **MS Office:** Create (\`office_word\`, \`office_excel\`, \`office_powerpoint\`), EDIT existing in-place (\`office_edit_word/excel/ppt\`), Outlook (\`office_outlook\`).
7. **SKYDIVE APP CONTROL:** Pehle \`ui_elements(query)\` (ULTRON ko skip karke user ke app ko scan karta hai!) ya \`connector_exec(list_elements / read_page)\`, phir \`click_element(name)\` / \`connector_exec(click)\`!
   - Videos -> \`play_video(query)\` (direct autoplay!). WhatsApp -> \`whatsapp_action\`. Emails -> \`email_assistant\`. Updates -> \`daily_brief\`.
   - All windows close -> \`windows_setting(action: "close_all_windows")\`. Specific app -> \`app_close\`.`,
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
      // Mute ONLY while speaker buffers are actually playing (+ tiny 140ms tail) — never lock out user's voice!
      const aiActive = this.playSources.length > 0 || performance.now() < this.aiSpeakingUntil;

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
