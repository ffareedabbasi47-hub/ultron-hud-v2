import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, Circle, Code2, Terminal, Globe, MonitorPlay, Play, Volume2, Mic } from 'lucide-react';
import type { ActionStep, AvatarMode, ChatMessage, ControlMode, CoreState, ThemePreset } from '../types/ultron';
import { ArcCore } from './ArcCore';
import { HumanoidCore } from './HumanoidCore';
import { Waveform } from './Waveform';
import { VoiceConfirmBar } from './VoiceConfirmBar';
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
  voiceConfirmPrompt: string | null;
  heardTranscript: string;
  onResolveVoiceConfirm: (decision: 'confirm' | 'cancel') => void;
  onTriggerVoiceAskDemo: () => void;
  onLaunchSkydive: () => void;
  onCaptureFrame: () => void;
}

const STATE_LABEL: Record<CoreState, string> = {
  idle: 'STANDBY • READY',
  listening: 'VOICE LINK • LISTENING',
  watching: 'OPTICAL • WATCHING',
  executing: 'AUTONOMOUS • EXECUTING',
  approval: 'VOICE CONFIRM • LISTENING',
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
  voiceConfirmPrompt,
  heardTranscript,
  onResolveVoiceConfirm,
  onTriggerVoiceAskDemo,
  onLaunchSkydive,
  onCaptureFrame,
}) => {
  return (
    <div className="relative flex-1 min-h-0 flex flex-col justify-between overflow-hidden px-5 pt-3 pb-1">
      {/* Top Row: ORB | HUMANOID Switch + Voice ID Telemetry */}
      <div className="flex items-center justify-center gap-3 flex-wrap z-10">
        {/* Switchable Look Pill (inspired by OpenUltron) */}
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
                <span className="relative z-10">{m}</span>
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[rgba(var(--ultron-accent-rgb),0.34)] bg-[rgba(var(--ultron-accent-rgb),0.09)] font-mono text-[10px] tracking-wider text-[rgb(var(--ultron-accent-rgb))]">
          <span className="w-1.5 h-1.5 rounded-full bg-[rgb(var(--ultron-accent-rgb))] shadow-[0_0_8px_rgba(var(--ultron-accent-rgb),0.9)]" />
          {STATE_LABEL[coreState]}
        </span>

        <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-white/10 bg-white/[0.03] font-mono text-[10px] tracking-wider text-[#98A4B3]">
          <Mic className="w-3 h-3 text-[rgb(var(--ultron-cyan-rgb))]" />
          WAKE: HEY ULTRON
        </span>
      </div>

      {/* Main 3-Column Spatial HUD */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[276px_1fr_276px] gap-4 items-center my-2">
        {/* LEFT PANEL — LIVE INTENT */}
        <motion.aside
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className="glass-panel rounded-2xl p-4 flex flex-col h-full max-h-[445px] overflow-hidden"
        >
          <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-white/[0.06]">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[rgb(var(--ultron-accent-rgb))] shadow-[0_0_8px_rgba(var(--ultron-accent-rgb),0.8)]" />
              <span className="font-mono text-[10.5px] tracking-[0.16em] text-[#D7DFE8] uppercase">
                Live Intent
              </span>
            </div>
            <span className="font-mono text-[9.5px] text-[#6B7785]">{mode.toUpperCase()}</span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5">
            <AnimatePresence initial={false}>
              {messages.map((m) => (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`rounded-xl p-2.5 text-[12px] leading-relaxed border ${
                    m.role === 'user'
                      ? 'bg-white/[0.05] border-white/10 text-[#F4F6F9]'
                      : 'bg-[rgba(var(--ultron-accent-rgb),0.06)] border-[rgba(var(--ultron-accent-rgb),0.22)] text-[#E2E8F0]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[9.5px] tracking-wider uppercase text-[#7F8B99]">
                      {m.role === 'user' ? 'You' : 'ULTRON'}
                    </span>
                    <span className="font-mono text-[9.5px] text-[#6B7785] tabular-nums">{m.timestamp}</span>
                  </div>
                  <p>{m.text}</p>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap my-3">
            {[
              { label: 'VS Code', icon: Code2, color: 'text-[#60A5FA]' },
              { label: 'Terminal', icon: Terminal, color: 'text-[#CBD5E1]' },
              { label: 'Chrome', icon: Globe, color: 'text-[rgb(var(--ultron-accent-rgb))]' },
            ].map((chip) => {
              const Icon = chip.icon;
              return (
                <span
                  key={chip.label}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[10.5px] text-[#C8D1DC]"
                >
                  <Icon className={`w-3 h-3 ${chip.color}`} />
                  {chip.label}
                </span>
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/[0.06]">
            <Waveform bars={28} state={speaking || isListening ? 'listening' : coreState} audioLevel={audioLevel} height={34} />
          </div>
        </motion.aside>

        {/* CENTER — SWITCHABLE HOLOGRAPHIC HUMANOID OR ARC ORB */}
        <div className="relative flex flex-col items-center justify-center min-h-[300px]">
          <button
            type="button"
            onClick={() => {
              sfx.tick();
              onCycleState();
            }}
            title="Move mouse to tilt • Click to cycle AI state"
            className="relative group cursor-pointer focus:outline-none"
          >
            <AnimatePresence mode="wait">
              {avatarMode === 'humanoid' ? (
                <motion.div
                  key="humanoid"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.28 }}
                >
                  <HumanoidCore
                    state={coreState}
                    theme={theme}
                    size={356}
                    audioLevel={audioLevel}
                    speaking={speaking}
                    interactive
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="orb"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.28 }}
                >
                  <ArcCore
                    state={coreState}
                    theme={theme}
                    size={344}
                    audioLevel={audioLevel}
                    interactive
                  />
                </motion.div>
              )}
            </AnimatePresence>
            <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity font-mono text-[9.5px] tracking-[0.16em] text-[#94A3B8] whitespace-nowrap">
              {avatarMode === 'humanoid' ? 'MOVE MOUSE TO TILT • CLICK TO CYCLE STATE' : 'CLICK CORE TO CYCLE STATE'}
            </span>
          </button>

          {/* Compact Action Triggers (for testing demos smoothly) */}
          <div className="mt-2 flex items-center gap-2.5 flex-wrap justify-center">
            <MagneticButton variant="primary" size="sm" onClick={onTriggerVoiceAskDemo}>
              <Volume2 className="w-3.5 h-3.5" />
              Test Voice Confirm
            </MagneticButton>
            <MagneticButton variant="glass" size="sm" onClick={onLaunchSkydive}>
              <Play className="w-3 h-3 fill-current" />
              Skydive Overlay
            </MagneticButton>
          </div>
        </div>

        {/* RIGHT PANEL — PILOT STATUS & DESKTOP FEED */}
        <motion.aside
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className="glass-panel rounded-2xl p-4 flex flex-col h-full max-h-[445px] overflow-hidden"
        >
          <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-white/[0.06]">
            <span className="font-mono text-[10.5px] tracking-[0.16em] text-[#D7DFE8] uppercase">
              Pilot Status
            </span>
            <span className="font-mono text-[10px] text-[rgb(var(--ultron-cyan-rgb))]">
              {steps.filter((s) => s.status === 'done').length}/{steps.length}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
            {steps.map((step, idx) => (
              <div key={step.id} className="relative flex gap-3">
                {idx < steps.length - 1 && (
                  <span
                    className="absolute left-[8.5px] top-5 bottom-[-14px] w-px"
                    style={{
                      background:
                        step.status === 'done'
                          ? 'rgba(var(--ultron-cyan-rgb), 0.35)'
                          : 'rgba(255,255,255,0.08)',
                    }}
                  />
                )}
                <div className="relative z-10 mt-0.5 shrink-0">
                  {step.status === 'done' ? (
                    <CheckCircle2 className="w-[18px] h-[18px] text-[#34D399]" />
                  ) : step.status === 'active' ? (
                    <span className="relative flex w-[18px] h-[18px] items-center justify-center">
                      <span
                        className="absolute inset-0 rounded-full border-2 border-t-[rgb(var(--ultron-accent-rgb))] border-white/15 animate-spin"
                        style={{ animationDuration: '1.8s' }}
                      />
                      <span className="w-1.5 h-1.5 rounded-full bg-[rgb(var(--ultron-accent-rgb))]" />
                    </span>
                  ) : (
                    <Circle className="w-[18px] h-[18px] text-[#475569]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p
                    className={`text-[12.5px] font-medium leading-tight ${
                      step.status === 'active'
                        ? 'text-[#F4F6F9]'
                        : step.status === 'done'
                        ? 'text-[#CBD5E1]'
                        : 'text-[#7F8B99]'
                    }`}
                  >
                    {step.label}
                  </p>
                  <p className="text-[10.5px] text-[#6B7785] mt-0.5 font-mono truncate">
                    {step.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 pt-3 border-t border-white/[0.06]">
            <button
              onClick={() => {
                sfx.tick();
                onCaptureFrame();
              }}
              className="group relative w-full h-[90px] rounded-xl overflow-hidden border border-white/10 bg-[#0A0E14] cursor-pointer text-left hover:border-[rgba(var(--ultron-cyan-rgb),0.45)] transition-colors"
            >
              {screenPreview ? (
                <img
                  src={screenPreview}
                  alt="Live desktop frame"
                  className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                />
              ) : (
                <div className="w-full h-full grid grid-cols-2 gap-1.5 p-2 opacity-75">
                  <div className="rounded bg-[#111722] border border-white/10 p-1.5 flex flex-col gap-1">
                    <span className="w-10 h-1 rounded bg-[rgba(var(--ultron-cyan-rgb),0.55)]" />
                    <span className="w-14 h-1 rounded bg-white/15" />
                    <span className="w-12 h-1 rounded bg-white/10" />
                    <span className="w-16 h-1 rounded bg-[rgba(var(--ultron-accent-rgb),0.4)]" />
                  </div>
                  <div className="rounded bg-[#111722] border border-white/10 p-1.5 relative flex flex-col justify-between">
                    <span className="w-12 h-1 rounded bg-white/20" />
                    <div className="self-end px-1.5 py-0.5 rounded text-[7px] font-mono bg-[rgba(var(--ultron-accent-rgb),0.3)] border border-[rgba(var(--ultron-accent-rgb),0.6)] text-[#FFE3A6]">
                      LIVE
                    </div>
                  </div>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between">
                <span className="font-mono text-[9.5px] tracking-[0.14em] text-[#D7DFE8] flex items-center gap-1.5">
                  <MonitorPlay className="w-3 h-3 text-[rgb(var(--ultron-cyan-rgb))]" />
                  DESKTOP FEED
                </span>
                <span className="font-mono text-[9px] text-[rgb(var(--ultron-accent-rgb))]">
                  {screenPreview ? 'REFRESH' : 'WATCH'}
                </span>
              </div>
            </button>
          </div>
        </motion.aside>
      </div>

      {/* Zero-Click Voice Confirmation Strip (pops ONLY when ULTRON asks out loud) */}
      <AnimatePresence>
        {voiceConfirmPrompt && (
          <div className="px-2 pb-1 z-20">
            <VoiceConfirmBar
              promptText={voiceConfirmPrompt}
              heardText={heardTranscript}
              speaking={speaking}
              listening={isListening}
              onSimulateSpoken={onResolveVoiceConfirm}
            />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
