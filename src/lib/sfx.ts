let audioCtx: AudioContext | null = null;
let sfxEnabled = true;

export function setSfxEnabled(enabled: boolean) {
  sfxEnabled = enabled;
}

function getCtx(): AudioContext | null {
  if (!sfxEnabled) return null;
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq: number, endFreq: number, duration: number, gainPeak: number, type: OscillatorType = 'sine', delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sfx = {
  tick: () => tone(920, 680, 0.045, 0.024, 'triangle'),
  switchMode: (isAct: boolean) => {
    if (isAct) {
      tone(420, 640, 0.08, 0.03, 'sine');
      tone(640, 840, 0.09, 0.025, 'triangle', 0.045);
    } else {
      tone(640, 440, 0.08, 0.028, 'sine');
    }
  },
  listenStart: () => {
    tone(520, 780, 0.11, 0.032, 'sine');
    tone(780, 1040, 0.13, 0.02, 'sine', 0.055);
  },
  listenStop: () => {
    tone(660, 390, 0.1, 0.026, 'sine');
  },
  stepDone: () => {
    tone(620, 620, 0.07, 0.022, 'sine');
    tone(930, 930, 0.11, 0.024, 'sine', 0.06);
  },
  approvalAlert: () => {
    tone(480, 480, 0.12, 0.032, 'triangle');
    tone(720, 720, 0.16, 0.028, 'sine', 0.09);
  },
  killSwitch: () => {
    tone(260, 95, 0.2, 0.048, 'sawtooth');
  },
  approve: () => {
    tone(523.25, 523.25, 0.08, 0.028, 'sine');
    tone(659.25, 659.25, 0.08, 0.028, 'sine', 0.06);
    tone(783.99, 783.99, 0.16, 0.032, 'sine', 0.12);
  },
};
