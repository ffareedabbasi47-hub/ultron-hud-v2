export type CoreState = 'idle' | 'listening' | 'watching' | 'executing' | 'approval';

export type AppView = 'command' | 'overlay' | 'settings' | 'system';

export type ControlMode = 'guide' | 'act';

export type ThemePreset = 'stark' | 'crimson' | 'cobalt' | 'emerald' | 'violet';

export type AvatarMode = 'orb' | 'humanoid';

export interface ActionStep {
  id: string;
  label: string;
  detail: string;
  status: 'done' | 'active' | 'pending' | 'blocked';
  timestamp?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'ultron';
  text: string;
  timestamp: string;
  mode?: ControlMode;
  steps?: string[];
}

export interface GeminiSettings {
  model: string;
  liveScreenVision: boolean;
  cursorControl: boolean;
  voiceInterrupt: boolean;
  handsFreeVoice: boolean;
  voiceReplyTts: boolean;
  soundEffects: boolean;
  theme: ThemePreset;
  avatarMode: AvatarMode;
  alwaysOnTop: boolean;
}

export interface NativeBridge {
  isDesktop: boolean;
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<boolean>;
  setMiniMode: (mini: boolean) => Promise<boolean>;
  setAlwaysOnTop: (onTop: boolean) => Promise<boolean>;
  saveApiKey: (key: string) => Promise<boolean>;
  loadApiKey: () => Promise<{ key: string; encrypted: boolean }>;
  captureScreen: () => Promise<string | null>;
  getDisplaySize?: () => Promise<{ width: number; height: number; scaleFactor: number }>;
  pcExec?: (tool: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  onHotkey: (callback: (kind: 'summon' | 'kill') => void) => () => void;
}

declare global {
  interface Window {
    ultronNative?: NativeBridge;
  }
}
