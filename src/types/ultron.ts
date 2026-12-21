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
  paused?: boolean;
  petVisible?: boolean;
  level?: number;
  speaking?: boolean;
}

export interface PetPayload {
  visible?: boolean;
  mode?: 'idle' | 'listening' | 'thinking' | 'working' | 'speaking' | 'paused' | 'done' | 'error';
  status?: string;
  accent?: string;
  avatarMode?: AvatarMode;
  level?: number;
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
  softVoice: boolean;
  fastReply: boolean;
  handsFreeVoice: boolean;
  voiceReplyTts: boolean;
  autoSkydive: boolean;
  banterTone: import('../lib/roast').Tone;
  petEnabled: boolean;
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
  onTopBarAction?: (cb: (action: 'toggle-pause' | 'toggle-pet' | 'stop' | 'show-hud') => void) => () => void;
  updatePet?: (payload: PetPayload) => Promise<boolean>;
  onPetAction?: (cb: (action: 'toggle-pause' | 'hide-pet' | 'stop' | 'show-hud') => void) => () => void;
  connectorsList?: () => Promise<Record<string, { id: string; enabled: boolean; configured: boolean; signedIn?: boolean; statusMessage?: string; lastTestedOk?: boolean; maskedFields?: Record<string, string> }>>;
  connectorSave?: (id: string, fields: Record<string, string>) => Promise<boolean>;
  connectorToggle?: (id: string, enabled: boolean) => Promise<boolean>;
  connectorDisconnect?: (id: string) => Promise<boolean>;
  connectorTest?: (id: string) => Promise<{ ok: boolean; message: string }>;
  connectorSignIn?: (payload: { id: string; url: string; name: string }) => Promise<boolean>;
  connectorOpen?: (payload: { url: string; name: string }) => Promise<boolean>;
  checkForUpdates?: () => Promise<Record<string, unknown> | null>;
  installUpdate?: () => Promise<{ ok: boolean; error?: string }>;
  getVersion?: () => Promise<string>;
  onUpdateStatus?: (cb: (state: {
    status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'up-to-date' | 'error';
    currentVersion: string;
    latestVersion: string;
    releaseUrl?: string;
    percent: number;
    receivedMB: number;
    totalMB: number;
    message: string;
  }) => void) => () => void;
  saveApiKey: (key: string) => Promise<boolean>;
  loadApiKey: () => Promise<{ key: string; encrypted: boolean }>;
  captureScreen: (opts?: { hideSelf?: boolean }) => Promise<string | null>;
  getDisplaySize?: () => Promise<{ width: number; height: number; scaleFactor: number }>;
  getTelemetry?: () => Promise<SystemTelemetry>;
  getLiveContext?: (opts?: { forceRefresh?: boolean }) => Promise<{
    ok: boolean;
    clock: { time: string; date: string; timezone: string; dayOfWeek: string };
    location: { city: string; region: string; country: string; timezone: string; source: string };
    weather: { tempC: number; feelsLikeC: number; condition: string; humidityPct: number; windKmh: number; todayMaxC: number | null; todayMinC: number | null; rainChancePct: number | null } | null;
    summary: string;
  }>;
  onReminderAlert?: (cb: (alert: { id: string; type: string; label: string; title: string; body: string; triggerAt: number }) => void) => () => void;
  pcExec?: (tool: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  onHotkey: (callback: (kind: 'summon' | 'kill') => void) => () => void;
}

declare global {
  interface Window {
    ultronNative?: NativeBridge;
  }
}
