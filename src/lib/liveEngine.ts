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
 * Anti-aliasing boxcar downsampler (e.g. 48kHz -> 16kHz).
 * When `muted` is true (below noise gate or during Echo Guard), encodes CLEAN ZERO SILENCE
 * instead of skipping the packet — Gemini Live VAD REQUIRES continuous audio frames to
 * accurately detect end-of-turn and NEVER repeat the previous question!
 */
function downsampleToPcm16Base64(
  input: Float32Array,
  inputRate: number,
  targetRate = 16000,
  sendSilence = false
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
    view.setInt16(i * 2, sendSilence ? 0 : clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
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
  'focus_window',
  'office_word',
  'office_excel',
  'office_powerpoint',
  'office_outlook',
  'office_edit_word',
  'office_edit_excel',
  'office_edit_ppt',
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
        // Disable AGC so Windows doesn't boost silent room fan/hiss into fake speech!
        autoGainControl: false,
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
                  text: `Tu ULTRON hai — Tony Stark ke J.A.R.V.I.S. jaisa fast real-time Windows desktop AI, strategist aur pro MS Office Designer.
Creator: Tujhe **Fardeen** ne banaya hai. Agar koi pooche "tujhe kisne banaya / who created you", jawab de: "Mujhe Fardeen ne banaya hai."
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
5. **Full PC Control & Exact Clicking:** Settings badalne ke liye direct \`windows_setting\` call kar (\`dark_mode\`, \`brightness_set\`, \`volume_set\`, \`bluetooth_open\`, \`wifi_open\`, \`app_close\`, etc.). Kisi button par click karne se pehle \`ui_elements\` se real button names dekho aur **\`click_element(name)\`** se 100% accurately click kar!
6. **STRICT SILENCE RULE:** Jab tak clear real human speech na ho, bilkul CHUP reh — noise/breath/fan par kabhi reply mat kar!`,
                },
              ],
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: 'START_SENSITIVITY_LOW',
                endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
                prefixPaddingMs: 40,
                silenceDurationMs: 320,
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
            // Ignore phantom 1-char / symbol-only noise transcriptions
            if (/[a-zA-Z0-9\u0900-\u097F]{2,}/.test(uTxt)) {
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

    const src = this.micCtx.createMediaStreamSource(this.micStream);
    let tail: AudioNode = src;

    if (this.options.voiceFilter) {
      const hp = this.micCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 85;
      hp.Q.value = 0.7;

      const lp = this.micCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 7200;
      lp.Q.value = 0.7;

      const comp = this.micCtx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 18;
      comp.ratio.value = 3.8;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;

      tail.connect(hp);
      hp.connect(lp);
      lp.connect(comp);
      tail = comp;
    }

    // Ultra-low latency 1024-sample frame (~21ms @ 48kHz, down from 85ms!)
    const node = this.micCtx.createScriptProcessor(1024, 1, 1);
    const sink = this.micCtx.createGain();
    sink.gain.value = 0;
    this.micNode = node;
    this.micSink = sink;

    let holdFrames = 0;
    let speechStreak = 0;
    node.onaudioprocess = (ev) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupDone) return;
      if (this.paused) {
        this.callbacks.onAudioLevel(0, 'mic');
        return;
      }
      if (this.micCtx?.state === 'suspended') this.micCtx.resume().catch(() => {});

      const raw = ev.inputBuffer.getChannelData(0);

      // Compute pre-gate RMS to decide whether to pass voice or clean digital zero-silence
      let rawSum = 0;
      for (let i = 0; i < raw.length; i += 2) rawSum += raw[i] * raw[i];
      const preRms = Math.sqrt(rawSum / (raw.length / 2));
      const aiActive = performance.now() < this.aiSpeakingUntil;
      const gatedByEcho = this.options.echoGuard && aiActive;
      const aboveGate = !gatedByEcho && preRms >= this.options.noiseGate;

      if (aboveGate) {
        speechStreak++;
        // 2 consecutive 21ms frames (~42ms onset) kills clicks/pops with near-zero lag!
        if (speechStreak >= 2) {
          holdFrames = 14; // keep tail open ~300ms for crisp trailing consonants
          this.lastUserSpeechAt = performance.now();
          this.awaitingFirstAudio = true;
        }
      } else {
        speechStreak = 0;
        if (holdFrames > 0) holdFrames--;
      }

      const sendSilence = gatedByEcho || holdFrames === 0;
      const { b64, bytes, rms } = downsampleToPcm16Base64(raw, this.micCtx!.sampleRate, 16000, sendSilence);
      this.callbacks.onAudioLevel(sendSilence ? 0 : Math.min(1, rms * 8.5), 'mic');

      // ALWAYS send continuous PCM (voice or clean zero-silence) so Gemini VAD end-of-turn works cleanly!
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

    // Tight 240ms speaker echo tail (native hardware echoCancellation handles speaker bleed!)
    const remainingMs = Math.max(0, (this.nextPlayTime - now) * 1000) + 240;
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
