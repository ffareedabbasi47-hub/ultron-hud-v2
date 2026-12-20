// Hands-Free Voice Engine (TTS + Continuous Speech Recognition + Spoken Confirm/Cancel Parser)
// Designed for Tony Stark / Iron Man zero-click, zero-keyboard interaction.

export type SpokenDecision = 'confirm' | 'cancel' | 'none';

export type VoiceControlAction =
  | { type: 'theme'; theme: 'stark' | 'crimson' | 'cobalt' | 'emerald' | 'violet' }
  | { type: 'avatar'; avatar: 'orb' | 'humanoid' }
  | { type: 'view'; view: 'command' | 'overlay' | 'settings' | 'system' }
  | { type: 'mini'; mini: boolean }
  | { type: 'mode'; mode: 'guide' | 'act' };

export function parseVoiceControlAction(transcript: string): VoiceControlAction | null {
  const s = transcript.toLowerCase();
  if (/\b(stark|gold|jarvis)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) {
    return { type: 'theme', theme: 'stark' };
  }
  if (/\b(crimson|red|ultron red)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) {
    return { type: 'theme', theme: 'crimson' };
  }
  if (/\b(cobalt|blue|ice)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) {
    return { type: 'theme', theme: 'cobalt' };
  }
  if (/\b(emerald|green|mint)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) {
    return { type: 'theme', theme: 'emerald' };
  }
  if (/\b(violet|purple|nebula|pink)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) {
    return { type: 'theme', theme: 'violet' };
  }
  if (/\b(humanoid|face|avatar|bust)\b/.test(s) && /\b(mode|show|switch|open)\b/.test(s)) {
    return { type: 'avatar', avatar: 'humanoid' };
  }
  if (/\b(orb|sphere|ring|core)\b/.test(s) && /\b(mode|show|switch|open)\b/.test(s)) {
    return { type: 'avatar', avatar: 'orb' };
  }
  if (/\b(skydive|overlay)\b/.test(s)) return { type: 'view', view: 'overlay' };
  if (/\b(settings|gemini engine|api key)\b/.test(s)) return { type: 'view', view: 'settings' };
  if (/\b(design system|system lab)\b/.test(s)) return { type: 'view', view: 'system' };
  if (/\b(command center|home|main screen)\b/.test(s)) return { type: 'view', view: 'command' };
  if (/\b(mini mode|shrink|float|compact)\b/.test(s)) return { type: 'mini', mini: true };
  if (/\b(expand|full screen|maximize)\b/.test(s)) return { type: 'mini', mini: false };
  if (/\b(guide mode)\b/.test(s)) return { type: 'mode', mode: 'guide' };
  if (/\b(act mode|auto mode)\b/.test(s)) return { type: 'mode', mode: 'act' };
  return null;
}

const CONFIRM_WORDS = [
  'confirm',
  'yes',
  'yeah',
  'yep',
  'haan',
  'ha',
  'han',
  'kar de',
  'karde',
  'go ahead',
  'approve',
  'approved',
  'proceed',
  'do it',
  'send it',
  'theek hai',
  'ok',
  'okay',
  'bhej de',
  'chalu kar',
  'chal',
];

const CANCEL_WORDS = [
  'cancel',
  'no',
  'nope',
  'nahi',
  'nahin',
  'mat kar',
  'mat karo',
  'ruko',
  'ruk',
  'stop',
  'abort',
  'wait',
  'hold on',
  'band kar',
  'rehne de',
];

export function parseSpokenDecision(transcript: string): SpokenDecision {
  const clean = transcript.toLowerCase().trim();
  if (!clean) return 'none';
  if (CANCEL_WORDS.some((w) => clean.includes(w))) return 'cancel';
  if (CONFIRM_WORDS.some((w) => clean.includes(w))) return 'confirm';
  return 'none';
}

export function stripWakeWord(transcript: string): { hasWake: boolean; command: string } {
  const clean = transcript.trim();
  const match = clean.match(/^(?:hey|hi|ok|okay|yo|hello)?\s*ultron[,.\s]*(.*)$/i);
  if (match) {
    return { hasWake: true, command: match[1].trim() };
  }
  return { hasWake: false, command: clean };
}

export function speakOutLoud(
  text: string,
  options?: {
    enabled?: boolean;
    onStart?: () => void;
    onEnd?: () => void;
  }
) {
  if (options?.enabled === false) {
    options?.onEnd?.();
    return;
  }
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options?.onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.03;
    utter.pitch = 0.88;
    utter.volume = 0.92;

    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => /google uk english male|daniel|alex|microsoft david|microsoft mark|arthur/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith('en-GB')) ||
      voices.find((v) => v.lang.startsWith('en'));
    if (preferred) utter.voice = preferred;

    utter.onstart = () => options?.onStart?.();
    utter.onend = () => options?.onEnd?.();
    utter.onerror = () => options?.onEnd?.();
    window.speechSynthesis.speak(utter);
  } catch {
    options?.onEnd?.();
  }
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function createVoiceRecognizer(callbacks: {
  onTranscript: (text: string, isFinal: boolean) => void;
  onStatus?: (active: boolean) => void;
}): { start: () => boolean; stop: () => void; supported: boolean } {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Ctor) {
    return { start: () => false, stop: () => {}, supported: false };
  }

  let rec: SpeechRecLike | null = null;
  let shouldRun = false;

  const start = () => {
    try {
      shouldRun = true;
      rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-IN'; // understands both English and Hinglish naturally
      rec.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';
          if (text) callbacks.onTranscript(text.trim(), res.isFinal);
        }
      };
      rec.onerror = () => {
        // Keep silent; onend will retry gently if active
      };
      rec.onend = () => {
        if (shouldRun) {
          try {
            rec?.start();
          } catch {
            callbacks.onStatus?.(false);
          }
        } else {
          callbacks.onStatus?.(false);
        }
      };
      rec.start();
      callbacks.onStatus?.(true);
      return true;
    } catch {
      callbacks.onStatus?.(false);
      return false;
    }
  };

  const stop = () => {
    shouldRun = false;
    try {
      rec?.stop();
    } catch {
      // ignore
    }
    rec = null;
    callbacks.onStatus?.(false);
  };

  return { start, stop, supported: true };
}
