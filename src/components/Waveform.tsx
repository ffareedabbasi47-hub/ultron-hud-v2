import React from 'react';
import type { CoreState } from '../types/ultron';

interface WaveformProps {
  bars?: number;
  state: CoreState;
  audioLevel?: number;
  height?: number;
  className?: string;
}

export const Waveform: React.FC<WaveformProps> = ({
  bars = 28,
  state,
  audioLevel = 0,
  height = 38,
  className = '',
}) => {
  const isActive = state === 'listening' || state === 'executing';
  const amp = state === 'listening' ? Math.max(0.42, audioLevel) : isActive ? 0.55 : 0.18;

  return (
    <div
      className={`flex items-center justify-center gap-[3px] ${className}`}
      style={{ height }}
      aria-hidden="true"
    >
      {Array.from({ length: bars }).map((_, idx) => {
        const dist = Math.abs(idx - (bars - 1) / 2) / ((bars - 1) / 2);
        const envelope = Math.max(0.18, Math.cos(dist * Math.PI * 0.5));
        const pct = Math.min(100, Math.max(14, (22 + 78 * amp * envelope * (0.65 + 0.35 * Math.sin(idx * 1.4)))));
        const isCyan = idx > bars * 0.62;
        return (
          <span
            key={idx}
            className="w-[2.5px] rounded-full transition-all duration-150"
            style={{
              height: `${pct}%`,
              background: isCyan
                ? 'rgba(var(--ultron-cyan-rgb), 0.78)'
                : 'rgba(var(--ultron-accent-rgb), 0.85)',
              opacity: 0.4 + envelope * 0.6,
              animation: isActive
                ? `wavePulse ${0.65 + (idx % 5) * 0.14}s ease-in-out ${idx * 0.03}s infinite alternate`
                : 'none',
            }}
          />
        );
      })}
      <style>{`
        @keyframes wavePulse {
          0% { transform: scaleY(0.45); opacity: 0.5; }
          100% { transform: scaleY(1); opacity: 0.95; }
        }
      `}</style>
    </div>
  );
};
