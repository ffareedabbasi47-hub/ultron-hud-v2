import React from 'react';
import { motion } from 'framer-motion';
import { Minus, Square, X, Settings, Layers, Cpu, Sparkles, Monitor, Minimize2 } from 'lucide-react';
import type { AppView, CoreState, ThemePreset } from '../types/ultron';
import { ThemePicker } from './ThemePicker';
import { sfx } from '../lib/sfx';

interface TitleBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  coreState: CoreState;
  latencyMs: number;
  apiConnected: boolean;
  theme: ThemePreset;
  onThemeChange: (theme: ThemePreset) => void;
  onEnterMini: () => void;
}

const NAV_ITEMS: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'command', label: 'Core', icon: Sparkles },
  { id: 'overlay', label: 'Skydive', icon: Monitor },
  { id: 'settings', label: 'Gemini', icon: Cpu },
  { id: 'system', label: 'System', icon: Layers },
];

export const TitleBar: React.FC<TitleBarProps> = ({
  activeView,
  onSelectView,
  coreState,
  latencyMs,
  apiConnected,
  theme,
  onThemeChange,
  onEnterMini,
}) => {
  const isNative = Boolean(window.ultronNative?.isDesktop);

  return (
    <header className="app-drag relative z-40 flex items-center justify-between h-[56px] px-4 border-b border-white/[0.075] bg-[#0B0F16]/80 backdrop-blur-2xl">
      {/* Left: Brand */}
      <div className="app-no-drag flex items-center gap-3 min-w-[165px]">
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
                coreState === 'approval'
                  ? 'rgb(var(--ultron-coral-rgb))'
                  : coreState === 'watching'
                  ? 'rgb(var(--ultron-cyan-rgb))'
                  : 'rgb(var(--ultron-accent-rgb))',
              boxShadow:
                coreState === 'approval'
                  ? '0 0 12px rgba(var(--ultron-coral-rgb),0.9)'
                  : '0 0 12px rgba(var(--ultron-accent-rgb),0.8)',
            }}
          />
          <span className="font-[family-name:var(--font-display)] font-semibold tracking-[0.24em] text-[13px] text-[#F4F6F9]">
            ULTRON
          </span>
        </button>

        <span className="hidden xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-white/10 bg-white/[0.03] font-mono text-[9.5px] text-[#8B97A5]">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              apiConnected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]' : 'bg-[rgb(var(--ultron-accent-rgb))]'
            }`}
          />
          {apiConnected ? 'API LIVE' : 'VOICE READY'}
        </span>
      </div>

      {/* Center: Mode Switcher Tabs */}
      <nav className="app-no-drag flex items-center gap-1 p-1 rounded-full bg-white/[0.035] border border-white/[0.09]">
        {NAV_ITEMS.map((item) => {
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
                  className="absolute inset-0 rounded-full border border-[rgba(var(--ultron-accent-rgb),0.48)] bg-[rgba(var(--ultron-accent-rgb),0.15)] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                />
              )}
              <Icon className="relative z-10 w-3.5 h-3.5" />
              <span className="relative z-10 hidden sm:inline">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Multi-Color Theme Picker, Mini Companion, Telemetry & Window Controls */}
      <div className="app-no-drag flex items-center gap-2 min-w-[165px] justify-end">
        <ThemePicker theme={theme} onChange={onThemeChange} />

        <button
          onClick={() => {
            sfx.tick();
            onEnterMini();
          }}
          title="Float as Mini Companion"
          className="p-1.5 rounded-lg text-[#8B97A5] hover:text-[#F4F6F9] hover:bg-white/[0.06] cursor-pointer transition-colors"
          aria-label="Enter floating mini mode"
        >
          <Minimize2 className="w-3.5 h-3.5" />
        </button>

        <span className="hidden lg:inline-flex font-mono text-[10.5px] tabular-nums text-[#7F8B99] items-center gap-1.5 pl-0.5">
          {latencyMs > 0 ? `${latencyMs}ms` : 'IDLE'}
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              apiConnected ? 'bg-[rgba(var(--ultron-cyan-rgb),0.9)]' : 'bg-[#64748B]'
            }`}
          />
        </span>

        <button
          onClick={() => {
            sfx.tick();
            onSelectView('settings');
          }}
          className="p-1.5 rounded-lg text-[#7F8B99] hover:text-[#F4F6F9] hover:bg-white/[0.06] cursor-pointer transition-colors"
          aria-label="Open settings"
        >
          <Settings className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-0.5 pl-1 border-l border-white/10">
          <button
            onClick={() => window.ultronNative?.windowControl('minimize')}
            className={`p-1.5 rounded text-[#7F8B99] hover:text-[#F4F6F9] hover:bg-white/[0.06] ${isNative ? 'cursor-pointer' : 'opacity-40 cursor-default'}`}
            aria-label="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => window.ultronNative?.windowControl('maximize')}
            className={`p-1.5 rounded text-[#7F8B99] hover:text-[#F4F6F9] hover:bg-white/[0.06] ${isNative ? 'cursor-pointer' : 'opacity-40 cursor-default'}`}
            aria-label="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => window.ultronNative?.windowControl('close')}
            className={`p-1.5 rounded text-[#7F8B99] hover:text-white hover:bg-[#F05252]/70 ${isNative ? 'cursor-pointer' : 'opacity-40 cursor-default'}`}
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
