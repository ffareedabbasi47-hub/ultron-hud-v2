/**
 * Real Microphone Recorder using MediaRecorder -> base64 audio for Gemini Multimodal API.
 * Works 100% natively inside packaged Electron .exe (unlike webkitSpeechRecognition which
 * fails with network errors when Google Speech keys are absent).
 */

export interface AudioRecordingResult {
  base64: string;
  mimeType: string;
  durationMs: number;
}

export class GeminiVoiceRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private rafId = 0;
  private startedAt = 0;

  async start(onLevel?: (level: number) => void): Promise<void> {
    this.chunks = [];
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';

    this.mediaRecorder = mimeType
      ? new MediaRecorder(this.stream, { mimeType })
      : new MediaRecorder(this.stream);

    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.chunks.push(ev.data);
    };

    this.startedAt = performance.now();
    this.mediaRecorder.start(100);

    if (onLevel) {
      try {
        this.audioCtx = new AudioContext();
        const src = this.audioCtx.createMediaStreamSource(this.stream);
        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length / 170;
          onLevel(Math.min(1, avg));
          this.rafId = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // ignore visualizer failure
      }
    }
  }

  stop(): Promise<AudioRecordingResult | null> {
    return new Promise((resolve) => {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      const recorder = this.mediaRecorder;
      const durationMs = Math.round(performance.now() - this.startedAt);
      const cleanup = () => {
        this.stream?.getTracks().forEach((t) => t.stop());
        this.stream = null;
        this.audioCtx?.close().catch(() => {});
        this.audioCtx = null;
        this.mediaRecorder = null;
      };

      if (!recorder || recorder.state === 'inactive') {
        cleanup();
        resolve(null);
        return;
      }

      recorder.onstop = () => {
        const mimeType = (recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(this.chunks, { type: mimeType });
        cleanup();
        if (blob.size < 400) {
          resolve(null);
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
          resolve(base64 ? { base64, mimeType, durationMs } : null);
        };
        reader.readAsDataURL(blob);
      };
      recorder.stop();
    });
  }

  cancel() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    try {
      this.mediaRecorder?.stop();
    } catch {
      // ignore
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.mediaRecorder = null;
    this.chunks = [];
  }
}
