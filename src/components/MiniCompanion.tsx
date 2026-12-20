import React from 'react';
import { motion } from 'framer-motion';
import { Maximize2, Mic, MicOff, OctagonX } from 'lucide-react';
import type { AvatarMode, CoreState, ThemePreset } from '../types/ultron';
import { ArcCore } from './ArcCore';
import { HumanoidCore } from './HumanoidCore';
import { Waveform } from './Waveform';
import { sfx } from '../lib/sfx';

interface MiniCompanionProps {
  coreState: CoreState;
  avatarMode: AvatarMode;
  theme: ThemePreset;
  audioLevel: number;
  speaking: boolean;
  isListening: boolean;
  voiceConfirmPrompt: string | null;
  onToggleListen: () => void;
  onExpand: () => void;
  onKill: () => void;
}

export const MiniCompanion: React.FC<MiniCompanionProps> = ({
  coreState,
  avatarMode,
  theme,
  audioLevel,
  speaking,
  isListening,
  voiceConfirmPrompt,
  onToggleListen,
  onExpand,
  onKill,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="app-drag w-full h-full flex items-center justify-center p-2 bg-transparent"
    >
      <div className="glass-pill specular-top-accent rounded-[28px] px-4 py-3 flex items-center gap-3.5 w-full max-w-[330px] shadow-[0_18px_50px_rgba(0,0,0,0.75)]">
        <button
          type="button"
          onClick={() => {
            sfx.tick();
            onExpand();
          }}
          title="Expand ULTRON HUD"
          className="app-no-drag shrink-0 rounded-full cursor-pointer border border-white/10 bg-black/30 p-0.5 hover:border-[rgba(var(--ultron-accent-rgb),0.55)] transition-colors"
        >
          {avatarMode === 'humanoid' ? (
            <HumanoidCore state={coreState} theme={theme} size={62} audioLevel={audioLevel} speaking={speaking} />
          ) : (
            <ArcCore state={coreState} theme={theme} size={62} audioLevel={audioLevel} />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-[family-name:var(--font-display)] font-semibold tracking-[0.18em] text-[11px] text-[#F4F6F9]">
              ULTRON
            </span>
            <span className="font-mono text-[9px] uppercase text-[rgb(var(--ultron-accent-rgb))]">
              {voiceConfirmPrompt ? 'CONFIRM?' : isListening ? 'LISTENING' : coreState}
            </span>
          </div>
          <div className="my-1.5">
            <Waveform bars={18} state={speaking || isListening ? 'listening' : coreState} audioLevel={audioLevel} height={22} />
          </div>
          <p className="text-[10px] text-[#8B97A5] truncate">
            {voiceConfirmPrompt || 'Say “Hey Ultron” or click orb'}
          </p>
        </div>

        <div className="app-no-drag flex flex-col gap-1.5 shrink-0">
          <button
            onClick={onToggleListen}
            aria-label="Toggle microphone"
            className={`w-7 h-7 rounded-full flex items-center justify-center border cursor-pointer transition-colors ${
              isListening
                ? 'border-[rgba(var(--ultron-accent-rgb),0.8)] bg-[rgba(var(--ultron-accent-rgb),0.22)] text-[rgb(var(--ultron-accent-rgb))]'
                : 'border-white/12 bg-white/[0.05] text-[#CBD5E1] hover:bg-white/[0.1]'
            }`}
          >
            {isListening ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => {
              sfx.tick();
              onExpand();
            }}
            aria-label="Expand window"
            className="w-7 h-7 rounded-full flex items-center justify-center border border-white/12 bg-white/[0.05] text-[#CBD5E1] hover:bg-white/[0.1] cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
          <button
            onClick={onKill}
            aria-label="Stop ULTRON"
            className="w-7 h-7 rounded-full flex items-center justify-center border border-[rgba(var(--ultron-coral-rgb),0.4)] bg-[rgba(var(--ultron-coral-rgb),0.12)] text-[#FF8585] hover:bg-[rgba(var(--ultron-coral-rgb),0.22)] cursor-pointer"
          >
            <OctagonX className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </motion.div>
  );
};
