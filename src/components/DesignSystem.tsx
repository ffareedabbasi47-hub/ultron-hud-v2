import React from 'react';
import type { AvatarMode, CoreState, ThemePreset } from '../types/ultron';
import { ArcCore } from './ArcCore';
import { HumanoidCore } from './HumanoidCore';
import { MagneticButton } from './MagneticButton';
import { getThemePalette, THEME_LIST } from '../lib/themes';
import { sfx } from '../lib/sfx';

interface DesignSystemProps {
  coreState: CoreState;
  onSelectState: (s: CoreState) => void;
  avatarMode: AvatarMode;
  onAvatarModeChange: (m: AvatarMode) => void;
  theme: ThemePreset;
  onThemeChange: (t: ThemePreset) => void;
}

const STATES: { id: CoreState; title: string; sub: string }[] = [
  { id: 'idle', title: 'IDLE', sub: '01 / STANDBY' },
  { id: 'listening', title: 'LISTENING', sub: '02 / AUDIO IN' },
  { id: 'watching', title: 'WATCHING', sub: '03 / OPTICAL' },
  { id: 'executing', title: 'EXECUTING', sub: '04 / PROCESS' },
  { id: 'approval', title: 'VOICE ASK', sub: '05 / CONFIRM' },
];

export const DesignSystem: React.FC<DesignSystemProps> = ({
  coreState,
  onSelectState,
  avatarMode,
  onAvatarModeChange,
  theme,
  onThemeChange,
}) => {
  const pal = getThemePalette(theme);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
      <div className="max-w-[1180px] mx-auto space-y-5">
        <div className="flex items-end justify-between flex-wrap gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.2em] text-[#7F8B99]">
              ULTRON OS 2.0 / MULTI-COLOR INTERACTION SYSTEM
            </p>
            <h1 className="font-[family-name:var(--font-display)] text-[22px] font-bold tracking-wide text-[#F4F6F9] mt-0.5">
              DESIGN SYSTEM &amp; LIVE STATE LAB
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {(['orb', 'humanoid'] as AvatarMode[]).map((m) => (
              <MagneticButton
                key={m}
                variant={avatarMode === m ? 'primary' : 'glass'}
                size="sm"
                onClick={() => {
                  sfx.tick();
                  onAvatarModeChange(m);
                }}
              >
                {m.toUpperCase()}
              </MagneticButton>
            ))}
          </div>
        </div>

        {/* Tier 1: 5 Live Animated States (switches between Orb & Humanoid!) */}
        <section>
          <p className="font-mono text-[10px] tracking-[0.18em] text-[#7F8B99] mb-3">
            01 // CORE AI STATES — {avatarMode.toUpperCase()} VIEW ({pal.name.toUpperCase()})
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {STATES.map((s) => {
              const active = coreState === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    sfx.tick();
                    onSelectState(s.id);
                  }}
                  className={`glass-panel rounded-2xl p-4 flex flex-col items-center cursor-pointer transition-all duration-200 hover:-translate-y-0.5 ${
                    active
                      ? 'border-[rgba(var(--ultron-accent-rgb),0.65)] shadow-[0_0_28px_rgba(var(--ultron-accent-rgb),0.22)]'
                      : 'border-white/[0.08]'
                  }`}
                >
                  {avatarMode === 'humanoid' ? (
                    <HumanoidCore
                      state={s.id}
                      theme={theme}
                      size={126}
                      audioLevel={s.id === 'listening' ? 0.72 : 0.2}
                      speaking={s.id === 'approval'}
                    />
                  ) : (
                    <ArcCore
                      state={s.id}
                      theme={theme}
                      size={126}
                      audioLevel={s.id === 'listening' ? 0.68 : 0.2}
                    />
                  )}
                  <p className="font-mono text-[12px] font-semibold tracking-[0.14em] text-[#F4F6F9] mt-1">
                    {s.title}
                  </p>
                  <p className="font-mono text-[9.5px] tracking-wider text-[#7F8B99] mt-0.5">{s.sub}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Tier 2: Interactive Multi-Color Theme Swatches + Micro-Interactions */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="glass-panel rounded-2xl p-4">
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#7F8B99] mb-3">
              02A // MULTI-COLOR THEME PRESETS (CLICK TO APPLY)
            </p>
            <div className="grid grid-cols-5 gap-2.5">
              {THEME_LIST.map((t) => {
                const active = t.id === theme;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      sfx.tick();
                      onThemeChange(t.id);
                    }}
                    className={`space-y-2 text-left cursor-pointer group`}
                  >
                    <div
                      className={`h-20 rounded-xl border transition-transform group-hover:scale-[1.03] ${
                        active ? 'border-white/55 shadow-[0_0_20px_rgba(0,0,0,0.6)]' : 'border-white/12'
                      }`}
                      style={{
                        background: `linear-gradient(155deg, ${t.primaryHex} 0%, ${t.secondaryHex} 100%)`,
                      }}
                    />
                    <div>
                      <p className="font-mono text-[9.5px] font-semibold text-[#E2E8F0] leading-tight">
                        {t.shortLabel}
                      </p>
                      <p className="font-mono text-[8.5px] text-[#7F8B99] mt-0.5">{t.primaryHex}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-4 flex flex-col justify-between gap-4">
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#7F8B99]">
              02B // MICRO-INTERACTIONS &amp; VOICE METER
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <MagneticButton variant="glass" size="sm" onClick={() => sfx.tick()}>
                HOVER SHEEN
              </MagneticButton>
              <MagneticButton variant="primary" size="sm" onClick={() => sfx.stepDone()}>
                ACTIVE GLOW
              </MagneticButton>
              <MagneticButton variant="danger" size="sm" onClick={() => sfx.killSwitch()}>
                STOP [ESC]
              </MagneticButton>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-[3px] h-4">
                {Array.from({ length: 42 }).map((_, i) => (
                  <span
                    key={i}
                    className="flex-1 h-full rounded-[1px] transition-colors duration-200"
                    style={{
                      background:
                        i < 22
                          ? `rgba(${pal.secondaryRgb.join(',')}, 0.8)`
                          : i < 33
                          ? `rgba(${pal.primaryRgb.join(',')}, 0.88)`
                          : 'rgba(255,255,255,0.1)',
                    }}
                  />
                ))}
              </div>
              <div className="flex justify-between font-mono text-[9px] text-[#6B7785]">
                <span>-40dB</span>
                <span>VOICE INPUT STREAM</span>
                <span>0dB</span>
              </div>
            </div>
          </div>
        </section>

        {/* Tier 3: Typography + Glass Elevation */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 pb-2">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#7F8B99]">03A // TYPOGRAPHY</p>
            <div className="flex items-baseline gap-4">
              <span className="font-mono text-[9.5px] text-[#6B7785] w-28 shrink-0">DISPLAY • 36PX</span>
              <span className="font-[family-name:var(--font-display)] text-[28px] font-bold tracking-tight text-[#F4F6F9]">
                ULTRON OS 2.0
              </span>
            </div>
            <div className="flex items-baseline gap-4">
              <span className="font-mono text-[9.5px] text-[#6B7785] w-28 shrink-0">BODY • 13PX</span>
              <span className="text-[13px] text-[#CBD5E1]">
                Hands-free holographic desktop intelligence. Zero clicks required.
              </span>
            </div>
            <div className="flex items-baseline gap-4">
              <span className="font-mono text-[9.5px] text-[#6B7785] w-28 shrink-0">TELEMETRY • 10PX</span>
              <span className="font-mono text-[11px] text-[rgb(var(--ultron-cyan-rgb))] tabular-nums">
                {pal.primaryHex} • {pal.secondaryHex} • 60 FPS
              </span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5">
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#7F8B99] mb-4">
              03B // HUD GLASS ELEVATION &amp; RETICLES
            </p>
            <div className="grid grid-cols-3 gap-3 items-center h-[112px]">
              {[
                { label: 'L1 BASE', z: '+0.00 Z', bg: 'bg-white/[0.02]' },
                { label: 'L2 COMPONENT', z: '+4.00 Z', bg: 'bg-white/[0.045]' },
                { label: 'L3 OVERLAY', z: '+8.00 Z', bg: 'bg-white/[0.08]' },
              ].map((layer) => (
                <div
                  key={layer.label}
                  className={`relative h-20 rounded-xl border border-white/14 ${layer.bg} backdrop-blur-md flex flex-col justify-between p-2.5`}
                >
                  <span className="font-mono text-[8.5px] text-[#7F8B99] self-end">{layer.z}</span>
                  <span className="font-mono text-[9.5px] text-[#E2E8F0]">{layer.label}</span>
                  <span className="absolute top-1 left-1 w-2 h-2 border-t border-l border-[rgba(var(--ultron-accent-rgb),0.78)]" />
                  <span className="absolute bottom-1 right-1 w-2 h-2 border-b border-r border-[rgba(var(--ultron-cyan-rgb),0.78)]" />
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
