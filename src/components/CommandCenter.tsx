import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  AlertCircle,
  MonitorPlay,
  Cpu,
  HardDrive,
  AppWindow,
  ExternalLink,
  Radio,
  Eye,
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
import { HumanoidCore } from './HumanoidCore';
import { OpenUltronOrb } from './OpenUltronOrb';
import { OpenUltronSphere } from './OpenUltronSphere';
import { SpatialStageBackdrop } from './SpatialStageBackdrop';
import { Waveform } from './Waveform';
import { MagneticButton } from './MagneticButton';
import { sfx } from '../lib/sfx';

interface CommandCenterProps {
  coreState: CoreState;
  avatarMode: AvatarMode;
  onAvatarModeChange: (m: AvatarMode) => void;
  theme: ThemePreset;
  micLevel: number;
  aiLevel: number;
  micTxKbps: number;
  speaking: boolean;
  liveActive: boolean;
  livePaused: boolean;
  liveDetail: string;
  overlayActive: boolean;
  mode: ControlMode;
  messages: ChatMessage[];
  steps: ActionStep[];
  screenPreview: string | null;
  telemetry: SystemTelemetry | null;
  apiConnected: boolean;
  activeModel: string;
  onQuickPrompt: (prompt: string) => void;
  onToggleLive: () => void;
  onTogglePause: () => void;
  onToggleOverlay: () => void;
  onCaptureFrame: () => void;
  onOpenSettings: () => void;
}

export const CommandCenter: React.FC<CommandCenterProps> = ({
  coreState,
  avatarMode,
  onAvatarModeChange,
  theme,
  micLevel,
  aiLevel,
  micTxKbps,
  speaking,
  liveActive,
  livePaused,
  liveDetail,
  overlayActive,
  mode,
  messages,
  steps,
  screenPreview,
  telemetry,
  apiConnected,
  activeModel,
  onQuickPrompt,
  onToggleLive,
  onTogglePause,
  onToggleOverlay,
  onCaptureFrame,
  onOpenSettings,
}) => {
  const hasActiveTool = steps.some((s) => s.status === 'active');

  return (
    <div className="relative flex-1 min-h-0 flex flex-col justify-between overflow-hidden px-4 pt-3 pb-1">
      {/* Rich Cinematic Spatial Chamber Backdrop (ZERO ugly dead-black void!) */}
      <SpatialStageBackdrop theme={theme} active={liveActive || speaking} />

      {/* FULL-BLEED AUTHENTIC OPENULTRON: 3D HUMANOID, WEBGL2 NEURAL ORB, OR CLASSIC SPHERE */}
      {avatarMode === 'humanoid' ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ mixBlendMode: 'screen' }}>
          <HumanoidCore
            state={coreState}
            theme={theme}
            audioLevel={Math.max(micLevel, aiLevel)}
            speaking={speaking}
            fullBleed
          />
        </div>
      ) : avatarMode === 'sphere' ? (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{ mixBlendMode: 'screen' }}
        >
          <OpenUltronSphere
            state={coreState}
            theme={theme}
            size={560}
            level={Math.max(micLevel, aiLevel)}
          />
        </div>
      ) : (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{ mixBlendMode: 'screen' }}
        >
          <OpenUltronOrb
            state={coreState}
            theme={theme}
            size={600}
            micLevel={micLevel}
            aiLevel={aiLevel}
            speaking={speaking}
            hasTool={hasActiveTool}
          />
        </div>
      )}

      {/* Top Floating Switcher Pill: ORB | HUMANOID + REAL Mic TX Proof */}
      <div className="relative z-10 flex items-center justify-center gap-2.5 flex-wrap">
        <div className="glass-pill inline-flex items-center p-0.5 rounded-full">
          {(['orb', 'sphere', 'humanoid'] as AvatarMode[]).map((m) => {
            const active = avatarMode === m;
            return (
              <button
                key={m}
                onClick={() => {
                  sfx.tick();
                  onAvatarModeChange(m);
                }}
                className={`relative px-3 py-1 rounded-full font-mono text-[10px] tracking-[0.12em] uppercase cursor-pointer transition-colors ${
                  active ? 'text-[#F4F6F9] font-semibold' : 'text-[#7F8B99] hover:text-[#CBD5E1]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="ultron-avatar-pill"
                    transition={{ type: 'spring', stiffness: 480, damping: 32 }}
                    className="absolute inset-0 rounded-full border border-[rgba(var(--ultron-accent-rgb),0.55)] bg-[rgba(var(--ultron-accent-rgb),0.18)]"
                  />
                )}
                <span className="relative z-10">
                  {m === 'humanoid' ? 'HUMANOID' : m === 'sphere' ? 'SPHERE' : 'NEURAL ORB'}
                </span>
              </button>
            );
          })}
        </div>

        {/* REAL live mic TX telemetry proof so user KNOWS it is hearing them */}
        {liveActive && (
          <span
            className={`glass-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-mono text-[10px] ${
              micTxKbps > 0 ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            <Radio className="w-3 h-3 animate-pulse" />
            {micTxKbps > 0 ? `MIC TX ${micTxKbps.toFixed(1)} KB/s` : 'WAITING MIC…'}
          </span>
        )}

        <button
          onClick={onOpenSettings}
          className="glass-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-mono text-[10px] text-[#CBD5E1] cursor-pointer hover:border-[rgba(var(--ultron-accent-rgb),0.5)] transition-colors"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${apiConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          {apiConnected ? activeModel : 'CONNECT KEY'}
        </button>
      </div>

      {/* Slim Translucent Floating Side Rails */}
      <div className="relative z-10 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[268px_1fr_268px] gap-4 items-center my-2 pointer-events-none">
        {/* LEFT — LIVE TRANSCRIPT */}
        <aside className="pointer-events-auto glass-panel rounded-2xl p-3.5 flex flex-col h-full max-h-[440px] overflow-hidden opacity-92 hover:opacity-100 transition-opacity">
          <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-white/[0.07]">
            <span className="font-mono text-[10px] tracking-[0.16em] text-[#D7DFE8] uppercase">Live Feed</span>
            <span className="font-mono text-[9.5px] text-[rgb(var(--ultron-accent-rgb))]">{mode.toUpperCase()}</span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2">
            {messages.length === 0 ? (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] text-[#8B97A5] mb-2">Click <b className="text-[#F4F6F9]">GO LIVE VOICE</b> and speak, or tap:</p>
                {[
                  'Open Chrome',
                  'Desktop par Word doc banao',
                  'Excel me monthly expense sheet banao',
                  'AI kaise kaam karta hai detail me batao',
                ].map((q) => (
                  <button
                    key={q}
                    onClick={() => onQuickPrompt(q)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg border border-white/[0.07] bg-white/[0.03] hover:border-[rgba(var(--ultron-accent-rgb),0.48)] hover:bg-white/[0.06] text-[11px] text-[#CBD5E1] cursor-pointer transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {messages.slice(-16).map((m) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-xl px-2.5 py-2 text-[11.5px] leading-relaxed border ${
                      m.role === 'user'
                        ? 'bg-white/[0.06] border-white/10 text-[#F4F6F9]'
                        : 'bg-[rgba(var(--ultron-accent-rgb),0.08)] border-[rgba(var(--ultron-accent-rgb),0.24)] text-[#E2E8F0]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5 font-mono text-[8.5px] text-[#7F8B99]">
                      <span>{m.role === 'user' ? 'YOU' : 'ULTRON'}</span>
                      <span className="tabular-nums">{m.timestamp}</span>
                    </div>
                    <p className="break-words whitespace-pre-wrap">{m.text}</p>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>

          <div className="pt-2 mt-2 border-t border-white/[0.06]">
            <Waveform
              bars={26}
              state={speaking ? 'executing' : liveActive ? 'listening' : coreState}
              audioLevel={speaking ? aiLevel : micLevel}
              height={26}
            />
          </div>
        </aside>

        {/* CENTER — CLEAR VIEW OF HUMANOID/ORB + COMPACT LIVE CONTROLS */}
        <div className="pointer-events-auto flex flex-col items-center justify-end h-full pb-2 gap-2.5">
          {telemetry && (
            <div className="glass-pill rounded-full px-3.5 py-1 flex items-center gap-3 font-mono text-[9.5px] text-[#CBD5E1]">
              <span className="inline-flex items-center gap-1">
                <Cpu className="w-3 h-3 text-[rgb(var(--ultron-cyan-rgb))]" />
                {telemetry.sys.cpuPercent}%
              </span>
              <span className="text-white/15">|</span>
              <span className="inline-flex items-center gap-1">
                <HardDrive className="w-3 h-3 text-[rgb(var(--ultron-accent-rgb))]" />
                {telemetry.sys.usedMemGB}/{telemetry.sys.totalMemGB}G
              </span>
              <span className="text-white/15">|</span>
              <span>
                {telemetry.display.width}×{telemetry.display.height}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap justify-center">
            <MagneticButton
              variant={liveActive ? 'danger' : 'primary'}
              size="md"
              onClick={onToggleLive}
            >
              <span className={`w-2 h-2 rounded-full ${liveActive ? 'bg-white animate-pulse' : 'bg-[#090B0E]'}`} />
              {liveActive ? `STOP LIVE • ${liveDetail || 'ON'}` : 'GO LIVE VOICE'}
            </MagneticButton>

            {liveActive && (
              <MagneticButton variant={livePaused ? 'primary' : 'glass'} size="md" onClick={onTogglePause}>
                {livePaused ? 'RESUME MIC' : 'PAUSE MIC'}
              </MagneticButton>
            )}

            {window.ultronNative?.isDesktop && (
              <MagneticButton
                variant={overlayActive ? 'primary' : 'glass'}
                size="md"
                onClick={onToggleOverlay}
              >
                <Eye className="w-3.5 h-3.5" />
                {overlayActive ? 'Overlay Active' : 'Start Overlay'}
              </MagneticButton>
            )}

            {!apiConnected && (
              <MagneticButton variant="glass" size="md" onClick={onOpenSettings}>
                <ExternalLink className="w-3.5 h-3.5" />
                Add API Key
              </MagneticButton>
            )}
          </div>
        </div>

        {/* RIGHT — LIVE PC ACTIONS & REAL OPEN WINDOWS */}
        <aside className="pointer-events-auto glass-panel rounded-2xl p-3.5 flex flex-col h-full max-h-[440px] overflow-hidden opacity-92 hover:opacity-100 transition-opacity">
          <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-white/[0.07]">
            <span className="font-mono text-[10px] tracking-[0.16em] text-[#D7DFE8] uppercase">PC Actions</span>
            <span className="font-mono text-[9.5px] text-[rgb(var(--ultron-cyan-rgb))]">
              {steps.filter((s) => s.status === 'done').length}/{steps.length}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
            {steps.length === 0 ? (
              <p className="text-[11px] text-[#7F8B99] pt-1 leading-relaxed">
                Real laptop commands appear here as ULTRON executes directly over your Windows desktop overlay.
              </p>
            ) : (
              steps.slice(-10).map((s) => (
                <div key={s.id} className="rounded-lg p-2 bg-white/[0.03] border border-white/[0.07] flex gap-2 items-start">
                  {s.status === 'done' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  ) : s.status === 'blocked' ? (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-400 mt-0.5 shrink-0" />
                  ) : (
                    <span className="w-3.5 h-3.5 mt-0.5 rounded-full border-2 border-t-[rgb(var(--ultron-accent-rgb))] border-white/20 animate-spin shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-mono text-[10.5px] text-[#F4F6F9] truncate">{s.label}</p>
                    <p className="font-mono text-[9px] text-[#7F8B99] break-words">{s.detail}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Real Open Windows */}
          <div className="pt-2 mt-2 border-t border-white/[0.06]">
            <p className="font-mono text-[9px] tracking-[0.14em] text-[#6B7785] uppercase mb-1 flex items-center gap-1">
              <AppWindow className="w-3 h-3" /> Open Apps
            </p>
            <div className="flex flex-wrap gap-1 max-h-[42px] overflow-hidden">
              {telemetry?.windows?.length ? (
                telemetry.windows.slice(0, 5).map((w) => (
                  <span
                    key={`${w.name}-${w.title}`}
                    title={w.title}
                    className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] font-mono text-[9px] text-[#CBD5E1] truncate max-w-[100px]"
                  >
                    {w.name}
                  </span>
                ))
              ) : (
                <span className="font-mono text-[9px] text-[#5B6775]">—</span>
              )}
            </div>
          </div>

          {/* Live Desktop Snapshot */}
          <button
            onClick={() => {
              sfx.tick();
              onCaptureFrame();
            }}
            className="mt-2.5 group relative w-full h-[78px] rounded-xl overflow-hidden border border-white/10 bg-[#05070B] cursor-pointer hover:border-[rgba(var(--ultron-cyan-rgb),0.5)] transition-colors flex items-center justify-center shrink-0"
          >
            {screenPreview ? (
              <img src={screenPreview} alt="Desktop snapshot" className="w-full h-full object-cover opacity-85 group-hover:opacity-100" />
            ) : (
              <MonitorPlay className="w-4 h-4 text-[#64748B]" />
            )}
            <span className="absolute bottom-1 right-2 font-mono text-[8.5px] text-[rgb(var(--ultron-accent-rgb))] bg-black/70 px-1.5 py-0.5 rounded">
              {screenPreview ? 'REFRESH' : 'CAPTURE'}
            </span>
          </button>
        </aside>
      </div>
    </div>
  );
};
