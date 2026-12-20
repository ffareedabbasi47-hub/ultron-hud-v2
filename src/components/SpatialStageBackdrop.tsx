import React from 'react';
import type { ThemePreset } from '../types/ultron';
import { getThemePalette } from '../lib/themes';

interface SpatialStageBackdropProps {
  theme: ThemePreset;
  active?: boolean;
}

/**
 * Rich, layered cinematic Stark-style spatial chamber backdrop behind ALL 3 OpenUltron models.
 * Replaces harsh dead-black void with subtle theme-tinted atmosphere, polar radar rings,
 * precision compass ticks, fine dot matrix, and delicate HUD corner calibration brackets.
 */
export const SpatialStageBackdrop: React.FC<SpatialStageBackdropProps> = ({ theme, active = false }) => {
  const pal = getThemePalette(theme);
  const p = pal.primaryHex;
  const s = pal.secondaryHex;

  return (
    <div className="pointer-events-none select-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Deep high-contrast obsidian center so 4K particle models POP razor-sharp, with rich styled theme-tinted outer chamber */}
      <div
        className="absolute inset-0 transition-all duration-500"
        style={{
          background: `
            radial-gradient(circle at 50% 48%, rgba(4, 5, 8, 0.96) 0%, rgba(6, 7, 12, 0.88) 36%, rgba(${pal.primaryRgb.join(',')}, 0.14) 68%, rgba(${pal.secondaryRgb.join(',')}, 0.12) 100%),
            linear-gradient(180deg, rgba(12, 16, 26, 0.96) 0%, #05060A 50%, rgba(12, 16, 26, 0.96) 100%)
          `,
        }}
      />

      {/* Precision subtle architectural dot grid */}
      <div
        className="absolute inset-0 opacity-35"
        style={{
          backgroundImage: `radial-gradient(rgba(${pal.secondaryRgb.join(',')}, 0.42) 1px, transparent 1px)`,
          backgroundSize: '32px 32px',
          maskImage: 'radial-gradient(ellipse 75% 75% at 50% 48%, black 20%, transparent 92%)',
          WebkitMaskImage: 'radial-gradient(ellipse 75% 75% at 50% 48%, black 20%, transparent 92%)',
        }}
      />

      {/* Polar HUD Radar & Compass Geometry */}
      <svg
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-55"
      >
        <defs>
          <linearGradient id="stageRingGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p} stopOpacity="0.55" />
            <stop offset="50%" stopColor={s} stopOpacity="0.22" />
            <stop offset="100%" stopColor={p} stopOpacity="0.45" />
          </linearGradient>
        </defs>

        {/* Subtle horizon axis lines */}
        <line x1="60" y1="360" x2="1140" y2="360" stroke={s} strokeWidth="0.6" opacity="0.22" strokeDasharray="6 10" />
        <line x1="600" y1="40" x2="600" y2="680" stroke={p} strokeWidth="0.6" opacity="0.18" strokeDasharray="6 10" />

        {/* Concentric spatial rings */}
        <circle cx="600" cy="360" r="215" fill="none" stroke="url(#stageRingGrad)" strokeWidth="1" opacity={active ? 0.85 : 0.45} />
        <circle
          cx="600"
          cy="360"
          r="275"
          fill="none"
          stroke={s}
          strokeWidth="0.85"
          strokeDasharray="16 22"
          opacity="0.32"
          style={{
            transformOrigin: '600px 360px',
            animation: `stageSpin ${active ? '28s' : '64s'} linear infinite`,
          }}
        />
        <circle
          cx="600"
          cy="360"
          r="335"
          fill="none"
          stroke={p}
          strokeWidth="0.7"
          strokeDasharray="3 11"
          opacity="0.38"
          style={{
            transformOrigin: '600px 360px',
            animation: `stageSpinRev ${active ? '38s' : '82s'} linear infinite`,
          }}
        />

        {/* Delicate arc brackets flanking center stage */}
        <path d="M 355 210 A 295 295 0 0 0 355 510" fill="none" stroke={p} strokeWidth="1.2" opacity="0.35" />
        <path d="M 845 210 A 295 295 0 0 1 845 510" fill="none" stroke={s} strokeWidth="1.2" opacity="0.35" />

        {/* Subtle corner reticle marks */}
        <g stroke={p} strokeWidth="1.2" opacity="0.38">
          <path d="M 28 52 L 28 28 L 52 28" fill="none" />
          <path d="M 1148 28 L 1172 28 L 1172 52" fill="none" />
          <path d="M 28 668 L 28 692 L 52 692" fill="none" />
          <path d="M 1148 692 L 1172 692 L 1172 668" fill="none" />
        </g>
      </svg>

      {/* Subtle diagonal glass light beam */}
      <div
        className="absolute inset-0 opacity-22"
        style={{
          background: `linear-gradient(125deg, transparent 22%, rgba(${pal.secondaryRgb.join(',')}, 0.14) 48%, transparent 70%)`,
        }}
      />

      <style>{`
        @keyframes stageSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes stageSpinRev { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }
      `}</style>
    </div>
  );
};
