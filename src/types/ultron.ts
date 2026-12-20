export type CoreState = 'idle' | 'listening' | 'watching' | 'executing' | 'approval';

export type AppView = 'command' | 'settings';

export type ControlMode = 'guide' | 'act';

export type ThemePreset = 'ultron' | 'neon' | 'arc' | 'crimson' | 'gold' | 'emerald' | 'violet';

export type AvatarMode = 'orb' | 'sphere' | 'humanoid';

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
}

export interface OpenWindowItem {
  name: string;
  title: string;
}

export interface SystemTelemetry {
  sys: {
    platform: string;
    hostname: string;
    username: string;
    totalMemGB: number;
    usedMemGB: number;
    freeMemGB: number;
    memPercent: number;
    cpuPercent: number;
    cpus: number;
    uptimeMin: number;
    homeDir: string;
  };
  windows: OpenWindowItem[];
  display: { width: number; height: number };
}

export interface LiveModelInfo {
  id: string;
  displayName: string;
  description?: string;
  supportsLive?: boolean;
}

export interface OverlayPayload {
  active: boolean;
  accent?: string;
  status?: string;
  reticle?: { x: number; y: number; w?: number; h?: number; label?: string; sub?: string } | null;
  cursor?: { x: number; y: number } | null;
}

export interface TopBarPayload {
  visible: boolean;
  accent?: string;
  status?: string;
  paused?: boolean;
  level?: number;
  speaking?: boolean;
}

export interface GeminiSettings {
  model: string;
  liveModel: string;
  micDeviceId: string;
  voiceFilter: boolean;
  echoGuard: boolean;
  noiseGate: number; // 0..0.08
  liveScreenVision: boolean;
  cursorControl: boolean;
  voiceInterrupt: boolean;
  handsFreeVoice: boolean;
  voiceReplyTts: boolean;
  autoSkydive: boolean;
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
  updateOverlay: (payload: OverlayPayload) => Promise<boolean>;
  updateTopBar?: (payload: TopBarPayload) => Promise<boolean>;
  onTopBarAction?: (cb: (action: 'toggle-pause' | 'stop' | 'show-hud') => void) => () => void;
  saveApiKey: (key: string) => Promise<boolean>;
  loadApiKey: () => Promise<{ key: string; encrypted: boolean }>;
  captureScreen: (opts?: { hideSelf?: boolean }) => Promise<string | null>;
  getDisplaySize?: () => Promise<{ width: number; height: number; scaleFactor: number }>;
  getTelemetry?: () => Promise<SystemTelemetry>;
  pcExec?: (tool: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  onHotkey: (callback: (kind: 'summon' | 'kill') => void) => () => void;
}

declare global {
  interface Window {
    ultronNative?: NativeBridge;
  }
}
