import React from 'react';
import { motion } from 'framer-motion';
import { Mic, MicOff, Send, OctagonX } from 'lucide-react';
import type { ControlMode } from '../types/ultron';
import { MagneticButton } from './MagneticButton';
import { sfx } from '../lib/sfx';

interface CommandDockProps {
  mode: ControlMode;
  onModeChange: (mode: ControlMode) => void;
  isListening: boolean;
  onToggleListen: () => void;
  input: string;
  onInputChange: (v: string) => void;
  onSubmit: () => void;
  onKillSwitch: () => void;
  busy?: boolean;
}

export const CommandDock: React.FC<CommandDockProps> = ({
  mode,
  onModeChange,
  isListening,
  onToggleListen,
  input,
  onInputChange,
  onSubmit,
  onKillSwitch,
  busy = false,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div className="relative z-20 flex justify-center px-4 pb-4 pt-2">
      <div className="glass-pill w-full max-w-[760px] rounded-2xl px-3 py-2 flex items-center gap-3">
        {/* Segmented GUIDE / ACT toggle */}
        <div className="flex items-center p-0.5 rounded-xl bg-black/35 border border-white/[0.08] shrink-0">
          {(['guide', 'act'] as ControlMode[]).map((m) => {
            const active = mode === m;
            return (
              <button
                key={m}
                onClick={() => {
                  if (!active) sfx.switchMode(m === 'act');
                  onModeChange(m);
                }}
                className={`relative px-3 py-1.5 rounded-[9px] font-mono text-[10.5px] font-semibold tracking-wider uppercase cursor-pointer transition-colors ${
                  active
                    ? m === 'act'
                      ? 'text-[#0B0D11]'
                      : 'text-[#061217]'
                    : 'text-[#7F8B99] hover:text-[#CBD5E1]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="ultron-mode-thumb"
                    transition={{ type: 'spring', stiffness: 520, damping: 34 }}
                    className="absolute inset-0 rounded-[9px]"
                    style={{
                      background:
                        m === 'act'
                          ? 'rgb(var(--ultron-accent-rgb))'
                          : 'rgb(var(--ultron-cyan-rgb))',
                      boxShadow:
                        m === 'act'
                          ? '0 0 18px rgba(var(--ultron-accent-rgb), 0.45)'
                          : '0 0 18px rgba(var(--ultron-cyan-rgb), 0.45)',
                    }}
                  />
                )}
                <span className="relative z-10">{m}</span>
              </button>
            );
          })}
        </div>

        <span className="h-6 w-px bg-white/10 shrink-0" />

        {/* Voice Mic Orb */}
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={onToggleListen}
          aria-label={isListening ? 'Stop listening' : 'Start voice listening'}
          className={`relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer border transition-all duration-200 ${
            isListening
              ? 'border-[rgba(var(--ultron-accent-rgb),0.9)] bg-[rgba(var(--ultron-accent-rgb),0.24)] text-[#FFE3A6] shadow-[0_0_24px_rgba(var(--ultron-accent-rgb),0.55)]'
              : 'border-[rgba(var(--ultron-accent-rgb),0.38)] bg-[rgba(var(--ultron-accent-rgb),0.09)] text-[rgb(var(--ultron-accent-rgb))] hover:bg-[rgba(var(--ultron-accent-rgb),0.18)]'
          }`}
        >
          {isListening && (
            <motion.span
              animate={{ scale: [1, 1.55], opacity: [0.55, 0] }}
              transition={{ duration: 1.3, repeat: Infinity, ease: 'easeOut' }}
              className="absolute inset-0 rounded-full border border-[rgba(var(--ultron-accent-rgb),0.65)]"
            />
          )}
          {isListening ? <Mic className="w-4 h-4 relative z-10" /> : <MicOff className="w-4 h-4 relative z-10 opacity-85" />}
        </motion.button>

        {/* Input Field */}
        <input
          type="text"
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={busy ? 'Executing on PC…' : isListening ? 'Listening… click mic to send audio' : 'Type command or click mic to speak…'}
          className="flex-1 min-w-0 bg-transparent text-[13px] text-[#F4F6F9] placeholder:text-[#6B7785] focus:outline-none px-1"
        />

        {input.trim() && (
          <MagneticButton variant="glass" size="sm" onClick={onSubmit} aria-label="Send command">
            <Send className="w-3.5 h-3.5" />
          </MagneticButton>
        )}

        {/* Global Kill Switch */}
        <MagneticButton variant="danger" size="md" onClick={onKillSwitch} className="shrink-0 font-mono text-[11px] tracking-wider">
          <OctagonX className="w-3.5 h-3.5" />
          <span>STOP [ESC]</span>
        </MagneticButton>
      </div>
    </div>
  );
};
