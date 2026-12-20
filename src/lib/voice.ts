export type SpokenDecision = 'confirm' | 'cancel' | 'none';

export type VoiceControlAction =
  | { type: 'theme'; theme: 'ultron' | 'neon' | 'arc' | 'crimson' | 'gold' | 'emerald' | 'violet' }
  | { type: 'avatar'; avatar: 'orb' | 'sphere' | 'humanoid' }
  | { type: 'view'; view: 'command' | 'settings' }
  | { type: 'overlay'; active: boolean }
  | { type: 'mini'; mini: boolean }
  | { type: 'mode'; mode: 'guide' | 'act' };

export function parseVoiceControlAction(transcript: string): VoiceControlAction | null {
  const s = transcript.toLowerCase();
  if (/\b(ultron red|red theme)\b/.test(s)) return { type: 'theme', theme: 'ultron' };
  if (/\b(neon|blue)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) return { type: 'theme', theme: 'neon' };
  if (/\b(arc|cyan)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) return { type: 'theme', theme: 'arc' };
  if (/\b(gold|stark|jarvis)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) return { type: 'theme', theme: 'gold' };
  if (/\b(crimson)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) return { type: 'theme', theme: 'crimson' };
  if (/\b(emerald|green)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) return { type: 'theme', theme: 'emerald' };
  if (/\b(violet|purple)\b/.test(s) && /\b(theme|color|colour|mode|switch)\b/.test(s)) return { type: 'theme', theme: 'violet' };
  if (/\b(humanoid|face|sentinel)\b/.test(s) && /\b(mode|show|switch|open)\b/.test(s)) return { type: 'avatar', avatar: 'humanoid' };
  if (/\b(sphere|classic)\b/.test(s) && /\b(mode|show|switch|open)\b/.test(s)) return { type: 'avatar', avatar: 'sphere' };
  if (/\b(orb|core)\b/.test(s) && /\b(mode|show|switch|open)\b/.test(s)) return { type: 'avatar', avatar: 'orb' };
  if (/\b(overlay off|hide overlay|close overlay)\b/.test(s)) return { type: 'overlay', active: false };
  if (/\b(overlay on|show overlay|start overlay)\b/.test(s)) return { type: 'overlay', active: true };
  if (/\b(settings|api key)\b/.test(s)) return { type: 'view', view: 'settings' };
  if (/\b(home|hud|main screen)\b/.test(s)) return { type: 'view', view: 'command' };
  if (/\b(mini mode|shrink|float)\b/.test(s)) return { type: 'mini', mini: true };
  if (/\b(expand|full screen|maximize)\b/.test(s)) return { type: 'mini', mini: false };
  if (/\b(guide mode)\b/.test(s)) return { type: 'mode', mode: 'guide' };
  if (/\b(act mode|auto mode)\b/.test(s)) return { type: 'mode', mode: 'act' };
  return null;
}

export function speakOutLoud(
  text: string,
  options?: { enabled?: boolean; onStart?: () => void; onEnd?: () => void }
) {
  if (options?.enabled === false || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options?.onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.04;
    utter.pitch = 0.88;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => /google uk english male|daniel|alex|microsoft david|microsoft mark/i.test(v.name)) ||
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
