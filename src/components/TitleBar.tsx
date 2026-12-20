import React from 'react';
import { motion } from 'framer-motion';
import { Minus, Square, X, Settings, Sparkles, Minimize2, Eye, EyeOff } from 'lucide-react';
import type { AppView, CoreState, ThemePreset } from '../types/ultron';
import { ThemePicker } from './ThemePicker';
import { sfx } from '../lib/sfx';

interface TitleBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  coreState: CoreState;
  latencyMs: number;
  apiConnected: boolean;
  overlayActive: boolean;
  onToggleOverlay: () => void;
  theme: ThemePreset;
  onThemeChange: (theme: ThemePreset) => void;
  onEnterMini: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  activeView,
  onSelectView,
  coreState,
  latencyMs,
  apiConnected,
  overlayActive,
  onToggleOverlay,
  theme,
  onThemeChange,
  onEnterMini,
}) => {
  const isNative = Boolean(window.ultronNative?.isDesktop);

  return (
    <header className="app-drag relative z-40 flex items-center justify-between h-[52px] px-4 border-b border-white/[0.07] bg-[#080B10]/80 backdrop-blur-2xl">
      {/* Left: Brand */}
      <div className="app-no-drag flex items-center gap-3 min-w-[155px]">
        <button
          onClick={() => {
            sfx.tick();
            onSelectView('command');
          }}
          className="flex items-center gap-2.5 cursor-pointer group"
        >
          <span
            className="w-2.5 h-2.5 rounded-full transition-transform group-hover:scale-125"
            style={{
              background:
                coreState === 'listening'
                  ? 'rgb(var(--ultron-cyan-rgb))'
                  : 'rgb(var(--ultron-accent-rgb))',
              boxShadow:
                coreState === 'listening'
                  ? '0 0 14px rgba(var(--ultron-cyan-rgb),0.9)'
                  : '0 0 12px rgba(var(--ultron-accent-rgb),0.85)',
            }}
          />
          <span className="font-[family-name:var(--font-display)] font-semibold tracking-[0.24em] text-[13px] text-[#F4F6F9]">
            ULTRON
          </span>
        </button>

        <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-[9.5px] text-[#8B97A5]">
          <span className={`w-1.5 h-1.5 rounded-full ${apiConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          {latencyMs > 0 && latencyMs < 15000 ? `${latencyMs}ms` : apiConnected ? 'ONLINE' : 'SETUP'}
        </span>
      </div>

      {/* Center: Clean 2-tab nav + Real Laptop Overlay Toggle (NO fake separate Skydive tab!) */}
      <nav className="app-no-drag flex items-center gap-1 p-1 rounded-full bg-white/[0.035] border border-white/[0.09]">
        {(
          [
            { id: 'command', label: 'HUD', icon: Sparkles },
            { id: 'settings', label: 'Settings', icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                sfx.tick();
                onSelectView(item.id);
              }}
              className={`relative px-3.5 py-1 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                active ? 'text-[#F4F6F9]' : 'text-[#7F8B99] hover:text-[#CBD5E1]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="ultron-nav-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className="absolute inset-0 rounded-full border border-[rgba(var(--ultron-accent-rgb),0.5)] bg-[rgba(var(--ultron-accent-rgb),0.16)]"
                />
              )}
              <Icon className="relative z-10 w-3.5 h-3.5" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}

        <span className="w-px h-4 bg-white/10 mx-0.5" />

        <button
          onClick={onToggleOverlay}
          disabled={!isNative}
          title={isNative ? 'Toggle real transparent Skydive overlay on your laptop screen' : 'Available in installed ULTRON.exe'}
          className={`px-3 py-1 rounded-full text-[11px] font-mono flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40 ${
            overlayActive
              ? 'bg-[rgba(var(--ultron-accent-rgb),0.22)] border border-[rgba(var(--ultron-accent-rgb),0.6)] text-[rgb(var(--ultron-accent-rgb))]'
              : 'text-[#8B97A5] hover:text-[#F4F6F9] border border-transparent'
          }`}
        >
          {overlayActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{overlayActive ? 'OVERLAY ON' : 'OVERLAY'}</span>
        </button>
      </nav>

      {/* Right: Theme Picker + Mini Mode + Window Controls */}
      <div className="app-no-drag flex items-center gap-1.5 min-w-[155px] justify-end">
        <ThemePicker theme={theme} onChange={onThemeChange} />

        <button
          onClick={() => {
            sfx.tick();
            onEnterMini();
          }}
          title="Float as compact Mini Companion"
          className="p-1.5 rounded-lg text-[#8B97A5] hover:text-[#F4F6F9] hover:bg-white/[0.06] cursor-pointer transition-colors"
          aria-label="Float mini mode"
        >
          <Minimize2 className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center gap-0.5 pl-1 border-l border-white/10">
          <button
            onClick={() => window.ultronNative?.windowControl('minimize')}
            className={`p-1.5 rounded text-[#7F8B99] hover:text-[#F4F6F9] hover:bg-white/[0.06] ${isNative ? 'cursor-pointer' : 'opacity-40'}`}
            aria-label="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => window.ultronNative?.windowControl('maximize')}
            className={`p-1.5 rounded text-[#7F8B99] hover:text-[#F4F6F9] hover:bg-white/[0.06] ${isNative ? 'cursor-pointer' : 'opacity-40'}`}
            aria-label="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => window.ultronNative?.windowControl('close')}
            className={`p-1.5 rounded text-[#7F8B99] hover:text-white hover:bg-[#F05252]/70 ${isNative ? 'cursor-pointer' : 'opacity-40'}`}
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
