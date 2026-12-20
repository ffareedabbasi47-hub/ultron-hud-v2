import React from 'react';
import { motion } from 'framer-motion';
import { Volume2, Mic } from 'lucide-react';
import { Waveform } from './Waveform';

interface VoiceConfirmBarProps {
  promptText: string;
  heardText?: string;
  speaking: boolean;
  listening: boolean;
  onSimulateSpoken?: (decision: 'confirm' | 'cancel') => void;
}

/**
 * Zero-click Hands-Free Voice Confirmation Strip (Iron Man style).
 * Never forces the user to click Approve/Reject — ULTRON asks out loud and
 * listens for spoken "Confirm / Haan / Yes" or "Cancel / Nahi / Ruko".
 */
export const VoiceConfirmBar: React.FC<VoiceConfirmBarProps> = ({
  promptText,
  heardText,
  speaking,
  listening,
  onSimulateSpoken,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 14, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      className="glass-pill specular-top-accent rounded-full px-4 py-2.5 flex items-center gap-3.5 max-w-[820px] w-full mx-auto"
    >
      <div className="flex items-center gap-2 shrink-0">
        <span
          className="w-8 h-8 rounded-full flex items-center justify-center border border-[rgba(var(--ultron-accent-rgb),0.55)] bg-[rgba(var(--ultron-accent-rgb),0.15)] text-[rgb(var(--ultron-accent-rgb))]"
        >
          {speaking ? <Volume2 className="w-4 h-4 animate-pulse" /> : <Mic className="w-4 h-4" />}
        </span>
        <Waveform bars={10} state={speaking || listening ? 'listening' : 'idle'} audioLevel={speaking ? 0.8 : 0.45} height={20} />
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-[12.5px] font-medium text-[#F4F6F9] truncate">
          <span className="font-mono text-[10px] tracking-[0.16em] text-[rgb(var(--ultron-accent-rgb))] mr-2">
            ULTRON
          </span>
          “{promptText}”
        </p>
        {heardText && (
          <p className="font-mono text-[10px] text-[rgb(var(--ultron-cyan-rgb))] truncate mt-0.5">
            Heard: “{heardText}”
          </p>
        )}
      </div>

      {/* Faint spoken-cue hints (NOT mandatory click buttons — clickable only as fallback when testing without mic) */}
      <div className="hidden sm:flex items-center gap-1.5 shrink-0 font-mono text-[9.5px]">
        <span className="text-[#6B7785] mr-1">SAY</span>
        <button
          type="button"
          onClick={() => onSimulateSpoken?.('confirm')}
          title="Voice phrase: say Confirm / Haan / Yes (click only to simulate without mic)"
          className="px-2.5 py-1 rounded-full border border-[rgba(var(--ultron-accent-rgb),0.32)] bg-[rgba(var(--ultron-accent-rgb),0.08)] text-[rgb(var(--ultron-accent-rgb))] cursor-pointer hover:bg-[rgba(var(--ultron-accent-rgb),0.16)] transition-colors"
        >
          “Confirm”
        </button>
        <button
          type="button"
          onClick={() => onSimulateSpoken?.('cancel')}
          title="Voice phrase: say Cancel / Ruko / No (click only to simulate without mic)"
          className="px-2.5 py-1 rounded-full border border-[rgba(var(--ultron-coral-rgb),0.32)] bg-[rgba(var(--ultron-coral-rgb),0.08)] text-[#FF9494] cursor-pointer hover:bg-[rgba(var(--ultron-coral-rgb),0.16)] transition-colors"
        >
          “Cancel”
        </button>
      </div>
    </motion.div>
  );
};
