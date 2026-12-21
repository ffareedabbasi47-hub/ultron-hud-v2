// Gain follows the ambient floor, but no speech gate discards quiet syllables.
export class MicLeveler {
  private floor = 0.00012;
  private gain = 1;
  private held = 0;

  process(samples: Float32Array, boost: boolean, playing: boolean, interrupt: boolean) {
    let sum = 0, peak = 0;
    for (const value of samples) {
      sum += value * value;
      peak = Math.max(peak, Math.abs(value));
    }
    const rms = Math.sqrt(sum / Math.max(1, samples.length));
    const muted = playing && !interrupt;
    const threshold = Math.max(boost ? 0.00018 : 0.0012, this.floor * 2.4);
    const speaking = !muted && rms > threshold;
    if (!playing) {
      const speed = rms < this.floor ? 0.12 : speaking ? 0.001 : 0.03;
      this.floor += (Math.min(0.012, rms) - this.floor) * speed;
    }
    if (speaking) this.held = 8;
    else this.held = Math.max(0, this.held - 1);
    const ceiling = !boost ? 3.5 : playing ? 3 : 16;
    const target = this.held ? Math.max(1, Math.min(ceiling, 0.075 / Math.max(0.0001, rms))) : 1;
    this.gain += (target - this.gain) * (target > this.gain ? 0.45 : 0.25);
    this.gain = Math.min(this.gain, ceiling, 0.92 / Math.max(peak, 0.001));
    return { gain: this.gain, speaking, muted };
  }
}

export function detection(fast: boolean) {
  return {
    disabled: false,
    startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
    endOfSpeechSensitivity: fast ? 'END_SENSITIVITY_HIGH' : 'END_SENSITIVITY_LOW',
    prefixPaddingMs: 280,
    silenceDurationMs: fast ? 150 : 420,
  };
}

// Chromium runs this function on the audio thread. No renderer state or imports.
export const captureProcessor = `
class UltronMic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(256);
    this.offset = 0;
  }
  process(inputs) {
    const mono = inputs[0]?.[0];
    if (!mono) return true;
    for (let i = 0; i < mono.length; i++) {
      this.frame[this.offset++] = mono[i];
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('ultron-mic', UltronMic);
`;
