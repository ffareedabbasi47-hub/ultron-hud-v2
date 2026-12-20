import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Circle,
  AlertCircle,
  MonitorPlay,
  Cpu,
  HardDrive,
  AppWindow,
  Crosshair,
  ExternalLink,
} from 'lucide-react';
import type {
  ActionStep,
  AvatarMode,
  ChatMessage,
  ControlMode,
  CoreState,
  SystemTelemetry,
  ThemePreset,
} from '../types/ultron';
import { ArcCore } from './ArcCore';
import { HumanoidCore } from './HumanoidCore';
import { Waveform } from './Waveform';
import { MagneticButton } from './MagneticButton';
import { sfx } from '../lib/sfx';

interface CommandCenterProps {
  coreState: CoreState;
  onCycleState: () => void;
  avatarMode: AvatarMode;
  onAvatarModeChange: (m: AvatarMode) => void;
  theme: ThemePreset;
  audioLevel: number;
  speaking: boolean;
  isListening: boolean;
  mode: ControlMode;
  messages: ChatMessage[];
  steps: ActionStep[];
  screenPreview: string | null;
  telemetry: SystemTelemetry | null;
  apiConnected: boolean;
  activeModel: string;
  onQuickPrompt: (prompt: string) => void;
  onLaunchSkydive: () => void;
  onCaptureFrame: () => void;
  onOpenSettings: () => void;
  liveActive: boolean;
  liveDetail: string;
  onToggleLive: () => void;
}

const STATE_LABEL: Record<CoreState, string> = {
  idle: 'STANDBY',
  listening: 'RECORDING VOICE',
  watching: 'INSPECTING SCREEN',
  executing: 'EXECUTING ON PC',
  approval: 'AWAITING INPUT',
};

export const CommandCenter: React.FC<CommandCenterProps> = ({
  coreState,
  onCycleState,
  avatarMode,
  onAvatarModeChange,
  theme,
  audioLevel,
  speaking,
  isListening,
  mode,
  messages,
  steps,
  screenPreview,
  telemetry,
  apiConnected,
  activeModel,
  onQuickPrompt,
  onLaunchSkydive,
  onCaptureFrame,
  onOpenSettings,
  liveActive,
  liveDetail,
  onToggleLive,
}) => {
  return (
    <div className="relative flex-1 min-h-0 flex flex-col justify-between overflow-hidden px-5 pt-3 pb-1">
      {/* Full-bleed OpenUltron 90k-particle 3D Sentinel Humanoid Backdrop */}
      {avatarMode === 'humanoid' && (
        <HumanoidCore
          state={coreState}
          theme={theme}
          audioLevel={audioLevel}
          speaking={speaking}
          fullBleed
        />
      )}

      {/* Top Row: Avatar Toggle + REAL State & Model Status */}
      <div className="flex items-center justify-center gap-2.5 flex-wrap z-10">
        <div className="inline-flex items-center p-0.5 rounded-full bg-white/[0.04] border border-white/12">
          {(['orb', 'humanoid'] as AvatarMode[]).map((m) => {
            const active = avatarMode === m;
            return (
              <button
                key={m}
                onClick={() => {
                  sfx.tick();
                  onAvatarModeChange(m);
                }}
                className={`relative px-3.5 py-1 rounded-full font-mono text-[10px] tracking-[0.14em] uppercase cursor-pointer transition-colors ${
                  active ? 'text-[#F4F6F9] font-semibold' : 'text-[#7F8B99] hover:text-[#CBD5E1]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="ultron-avatar-pill"
                    transition={{ type: 'spring', stiffness: 480, damping: 32 }}
                    className="absolute inset-0 rounded-full border border-[rgba(var(--ultron-accent-rgb),0.55)] bg-[rgba(var(--ultron-accent-rgb),0.16)]"
                  />
                )}
                <span className="relative z-10">{m === 'humanoid' ? 'HUMANOID' : 'ARC ORB'}</span>
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[rgba(var(--ultron-accent-rgb),0.34)] bg-[rgba(var(--ultron-accent-rgb),0.09)] font-mono text-[10px] tracking-wider text-[rgb(var(--ultron-accent-rgb))]">
          <span className="w-1.5 h-1.5 rounded-full bg-[rgb(var(--ultron-accent-rgb))]" />
          {STATE_LABEL[coreState]}
        </span>

        <button
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] font-mono text-[10px] text-[#98A4B3] cursor-pointer transition-colors"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${apiConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          {apiConnected ? activeModel : 'SET GEMINI API KEY'}
        </button>
      </div>

      {/* Main 3-Column Spatial HUD */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[288px_1fr_288px] gap-4 items-center my-2">
        {/* LEFT PANEL — REAL SESSION & OPEN WINDOWS */}
        <motion.aside
          initial={{ opacity: 0, x: -14 }}
          animate={{ opacity: 1, x: 0 }}
          className="relative z-10 glass-panel rounded-2xl p-4 flex flex-col h-full max-h-[455px] overflow-hidden"
        >
          <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-white/[0.06]">
            <span className="font-mono text-[10.5px] tracking-[0.16em] text-[#D7DFE8] uppercase">
              Session
            </span>
            <span className="font-mono text-[9.5px] text-[#7F8B99]">{mode.toUpperCase()}</span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5">
            {messages.length === 0 ? (
              <div className="space-y-2 pt-1">
                <p className="text-[11.5px] text-[#7F8B99] leading-relaxed">
                  Ready for live commands. Hold mic or type below — or try a real action:
                </p>
                {[
                  "What's on my screen right now?",
                  'Get system info and CPU usage',
                  'Open Chrome',
                  'List files on my Desktop',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => onQuickPrompt(prompt)}
                    className="w-full text-left px-2.5 py-2 rounded-xl border border-white/[0.07] bg-white/[0.025] hover:border-[rgba(var(--ultron-accent-rgb),0.45)] hover:bg-white/[0.05] text-[11.5px] text-[#CBD5E1] cursor-pointer transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {messages.map((m) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-xl p-2.5 text-[12px] leading-relaxed border ${
                      m.role === 'user'
                        ? 'bg-white/[0.055] border-white/10 text-[#F4F6F9]'
                        : 'bg-[rgba(var(--ultron-accent-rgb),0.06)] border-[rgba(var(--ultron-accent-rgb),0.22)] text-[#E2E8F0]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono text-[9px] tracking-wider uppercase text-[#7F8B99]">
                        {m.role === 'user' ? 'You' : 'ULTRON'}
                      </span>
                      <span className="font-mono text-[9px] text-[#6B7785] tabular-nums">{m.timestamp}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>

          {/* REAL Active Open Windows (no fake VS Code/Chrome chips!) */}
          <div className="pt-2.5 mt-2 border-t border-white/[0.06]">
            <p className="font-mono text-[9px] tracking-[0.14em] text-[#6B7785] uppercase mb-1.5 flex items-center gap-1.5">
              <AppWindow className="w-3 h-3" />
              Active Windows {telemetry?.windows?.length ? `(${telemetry.windows.length})` : ''}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap max-h-[52px] overflow-hidden">
              {telemetry?.windows?.length ? (
                telemetry.windows.slice(0, 6).map((w) => (
                  <span
                    key={`${w.name}-${w.title}`}
                    title={w.title}
                    className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] font-mono text-[9.5px] text-[#CBD5E1] truncate max-w-[120px]"
                  >
                    {w.name}
                  </span>
                ))
              ) : (
                <span className="font-mono text-[9.5px] text-[#5B6775]">
                  {window.ultronNative?.isDesktop ? 'Scanning open apps…' : 'Desktop app required for live window list'}
                </span>
              )}
            </div>
          </div>

          <div className="pt-2 mt-2 border-t border-white/[0.06]">
            <Waveform bars={28} state={speaking || isListening ? 'listening' : coreState} audioLevel={audioLevel} height={30} />
          </div>
        </motion.aside>

        {/* CENTER — CINEMATIC FULL-STAGE HUMANOID OR ARC ORB + REAL TELEMETRY */}
        <div className="relative z-10 flex flex-col items-center justify-end min-h-[300px] h-full pb-2">
          {avatarMode === 'orb' && (
            <div className="flex-1 flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  sfx.tick();
                  onCycleState();
                }}
                title="Click to cycle visual state"
                className="relative group cursor-pointer focus:outline-none"
              >
                <ArcCore state={coreState} theme={theme} size={330} audioLevel={audioLevel} interactive />
              </button>
            </div>
          )}

          {/* REAL Live Hardware Telemetry Strip */}
          <div className="glass-pill rounded-full px-3.5 py-1 flex items-center gap-3 font-mono text-[10px] text-[#CBD5E1] flex-wrap justify-center">
            {telemetry ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <Cpu className="w-3 h-3 text-[rgb(var(--ultron-cyan-rgb))]" />
                  CPU {telemetry.sys.cpuPercent}%
                </span>
                <span className="text-white/15">|</span>
                <span className="inline-flex items-center gap-1.5">
                  <HardDrive className="w-3 h-3 text-[rgb(var(--ultron-accent-rgb))]" />
                  RAM {telemetry.sys.usedMemGB}/{telemetry.sys.totalMemGB} GB
                </span>
                <span className="text-white/15">|</span>
                <span>
                  {telemetry.display.width}×{telemetry.display.height}
                </span>
              </>
            ) : (
              <span>{window.ultronNative?.isDesktop ? 'Reading live hardware…' : 'Open ULTRON.exe for live PC telemetry'}</span>
            )}
          </div>

          <div className="mt-3 flex items-center gap-2.5 flex-wrap justify-center">
            <MagneticButton
              variant={liveActive ? 'danger' : 'primary'}
              size="sm"
              onClick={onToggleLive}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  liveActive ? 'bg-white animate-pulse' : 'bg-[#090B0E]'
                }`}
              />
              {liveActive ? `END LIVE • ${liveDetail || 'ACTIVE'}` : 'GO LIVE VOICE'}
            </MagneticButton>
            <MagneticButton variant="glass" size="sm" onClick={onLaunchSkydive}>
              <Crosshair className="w-3.5 h-3.5" />
              Skydive Console
            </MagneticButton>
            {!apiConnected && (
              <MagneticButton variant="glass" size="sm" onClick={onOpenSettings}>
                <ExternalLink className="w-3 h-3" />
                Connect Gemini Key
              </MagneticButton>
            )}
          </div>
        </div>

        {/* RIGHT PANEL — REAL TOOL EXECUTION LOG & LIVE SCREEN FEED */}
        <motion.aside
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          className="relative z-10 glass-panel rounded-2xl p-4 flex flex-col h-full max-h-[455px] overflow-hidden"
        >
          <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-white/[0.06]">
            <span className="font-mono text-[10.5px] tracking-[0.16em] text-[#D7DFE8] uppercase">
              Execution Log
            </span>
            <span className="font-mono text-[10px] text-[rgb(var(--ultron-cyan-rgb))]">
              {steps.filter((s) => s.status === 'done').length}/{steps.length}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
            {steps.length === 0 ? (
              <p className="text-[11.5px] text-[#6B7785] pt-1 leading-relaxed">
                Every real action Gemini executes on your Windows PC (`open_app`, `run_command`, `click_at`, `capture_screen`, etc.) will appear here live.
              </p>
            ) : (
              steps.map((step, idx) => (
                <div key={step.id} className="relative flex gap-2.5">
                  {idx < steps.length - 1 && (
                    <span className="absolute left-[8.5px] top-5 bottom-[-10px] w-px bg-white/10" />
                  )}
                  <div className="relative z-10 mt-0.5 shrink-0">
                    {step.status === 'done' ? (
                      <CheckCircle2 className="w-[17px] h-[17px] text-emerald-400" />
                    ) : step.status === 'blocked' ? (
                      <AlertCircle className="w-[17px] h-[17px] text-rose-400" />
                    ) : step.status === 'active' ? (
                      <span className="relative flex w-[17px] h-[17px] items-center justify-center">
                        <span
                          className="absolute inset-0 rounded-full border-2 border-t-[rgb(var(--ultron-accent-rgb))] border-white/15 animate-spin"
                          style={{ animationDuration: '1.6s' }}
                        />
                        <span className="w-1.5 h-1.5 rounded-full bg-[rgb(var(--ultron-accent-rgb))]" />
                      </span>
                    ) : (
                      <Circle className="w-[17px] h-[17px] text-[#475569]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-[#E2E8F0] leading-tight truncate">{step.label}</p>
                    <p className="text-[10px] text-[#7F8B99] mt-0.5 font-mono break-words">{step.detail}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* REAL Live Desktop Feed (no fake CSS windows!) */}
          <div className="mt-3 pt-3 border-t border-white/[0.06]">
            <button
              onClick={() => {
                sfx.tick();
                onCaptureFrame();
              }}
              className="group relative w-full h-[100px] rounded-xl overflow-hidden border border-white/10 bg-[#05070B] cursor-pointer hover:border-[rgba(var(--ultron-cyan-rgb),0.48)] transition-colors flex items-center justify-center"
            >
              {screenPreview ? (
                <img
                  src={screenPreview}
                  alt="Real desktop feed"
                  className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                />
              ) : (
                <div className="text-center px-3">
                  <MonitorPlay className="w-5 h-5 mx-auto text-[#64748B] mb-1" />
                  <p className="font-mono text-[9.5px] text-[#7F8B99]">Click to capture live screen</p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between">
                <span className="font-mono text-[9px] tracking-[0.14em] text-[#E2E8F0]">
                  REAL SCREEN FEED
                </span>
                <span className="font-mono text-[9px] text-[rgb(var(--ultron-accent-rgb))]">
                  {screenPreview ? 'REFRESH' : 'CAPTURE'}
                </span>
              </div>
            </button>
          </div>
        </motion.aside>
      </div>
    </div>
  );
};
