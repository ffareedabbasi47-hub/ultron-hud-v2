import React, { useState } from 'react';
import type { CoreState, ThemePreset } from '../types/ultron';
import { getThemePalette } from '../lib/themes';

interface HumanoidCoreProps {
  state: CoreState;
  theme?: ThemePreset;
  size?: number;
  audioLevel?: number;
  speaking?: boolean;
  className?: string;
  interactive?: boolean;
}

/**
 * Sharp, symmetrical Stark-grade Holographic Neural Visor / Face Mask.
 * Built with clean geometric bezier armor/contour plates, glowing optical lenses,
 * reactive voice aperture ribbon, orbital hairline rings, and smooth 3D mouse-tilt.
 * (No cheap dotted sphere/egg.)
 */
export const HumanoidCore: React.FC<HumanoidCoreProps> = ({
  state,
  theme = 'stark',
  size = 340,
  audioLevel = 0,
  speaking = false,
  className = '',
  interactive = false,
}) => {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, px: 0, py: 0 });
  const pal = getThemePalette(theme);

  const primary = state === 'approval' ? pal.alertHex : state === 'watching' ? pal.secondaryHex : pal.primaryHex;
  const secondary = state === 'watching' ? pal.primaryHex : pal.secondaryHex;
  const voiceAmp = speaking ? Math.max(0.55, audioLevel) : state === 'listening' ? Math.max(0.32, audioLevel) : audioLevel * 0.6;
  const isMini = size < 100;

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setTilt({ rx: -ny * 10, ry: nx * 13, px: nx * 5, py: ny * 3 });
  };

  return (
    <div
      style={{ width: size, height: size, perspective: 900 }}
      onMouseMove={handleMove}
      onMouseLeave={() => setTilt({ rx: 0, ry: 0, px: 0, py: 0 })}
      className={`relative flex items-center justify-center ${interactive ? 'cursor-pointer' : 'pointer-events-none'} ${className}`}
      aria-label={`ULTRON neural mask state: ${state}`}
    >
      {/* Volumetric radial backplate */}
      <div
        className="absolute inset-0 rounded-full transition-colors duration-300"
        style={{
          background: `radial-gradient(circle at 50% 46%, ${primary}28 0%, ${secondary}12 36%, transparent 70%)`,
          filter: isMini ? 'none' : 'blur(6px)',
        }}
      />

      {/* 3D Tilt Wrapper */}
      <div
        className="w-full h-full flex items-center justify-center transition-transform duration-150 ease-out"
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transformStyle: 'preserve-3d',
        }}
      >
        <svg viewBox="0 0 320 320" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={`maskStroke-${theme}-${size}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primary} stopOpacity="0.95" />
              <stop offset="55%" stopColor={secondary} stopOpacity="0.82" />
              <stop offset="100%" stopColor={primary} stopOpacity="0.35" />
            </linearGradient>
            <linearGradient id={`maskFill-${theme}-${size}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primary} stopOpacity="0.16" />
              <stop offset="52%" stopColor={secondary} stopOpacity="0.06" />
              <stop offset="100%" stopColor="#07090D" stopOpacity="0.22" />
            </linearGradient>
            <filter id={`maskGlow-${size}`} x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer Precision Telemetry Ring */}
          {!isMini && (
            <g opacity="0.6">
              <circle cx="160" cy="156" r="134" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <circle
                cx="160"
                cy="156"
                r="126"
                fill="none"
                stroke={secondary}
                strokeWidth="1.2"
                strokeDasharray="18 14 4 14"
                opacity="0.48"
                style={{
                  transformOrigin: '160px 156px',
                  animation: `maskSpin ${state === 'executing' ? '7s' : '22s'} linear infinite`,
                }}
              />
              <circle
                cx="160"
                cy="156"
                r="116"
                fill="none"
                stroke={primary}
                strokeWidth="0.9"
                strokeDasharray="48 110"
                opacity="0.65"
                style={{
                  transformOrigin: '160px 156px',
                  animation: `maskSpinRev ${state === 'executing' ? '5s' : '16s'} linear infinite`,
                }}
              />
            </g>
          )}

          {/* Sculpted Geometric Cranium & Faceplate */}
          <g filter={isMini ? undefined : `url(#maskGlow-${size})`}>
            {/* Outer Helmet / Face Silhouette */}
            <path
              d="M160 44 L208 62 L230 112 L222 178 L198 222 L176 242 L144 242 L122 222 L98 178 L90 112 L112 62 Z"
              fill={`url(#maskFill-${theme}-${size})`}
              stroke={`url(#maskStroke-${theme}-${size})`}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />

            {/* Crown Center Crest */}
            <path
              d="M160 44 L173 86 L160 112 L147 86 Z"
              fill={`${primary}1E`}
              stroke={primary}
              strokeWidth="1.3"
            />

            {/* Side Temple Armor Planes */}
            <path d="M112 62 L134 94 L126 130 L94 114" fill="none" stroke={secondary} strokeWidth="1" opacity="0.58" />
            <path d="M208 62 L186 94 L194 130 L226 114" fill="none" stroke={secondary} strokeWidth="1" opacity="0.58" />

            {/* Sculpted Brow Ridge */}
            <path
              d="M104 128 L138 136 L160 130 L182 136 L216 128"
              fill="none"
              stroke={primary}
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* Cheekbone Contour Lines */}
            <path d="M102 162 L136 184 L152 214" fill="none" stroke={primary} strokeWidth="1.25" opacity="0.68" />
            <path d="M218 162 L184 184 L168 214" fill="none" stroke={primary} strokeWidth="1.25" opacity="0.68" />

            {/* Nose Bridge Ridge */}
            <path d="M154 132 L150 180 L160 188 L170 180 L166 132" fill={`${secondary}0C`} stroke={secondary} strokeWidth="1.2" />

            {/* Lower Jawline Plate */}
            <path
              d="M114 198 L142 222 L178 222 L206 198"
              fill="none"
              stroke={primary}
              strokeWidth="1.6"
              opacity="0.82"
            />
            <path d="M144 242 L150 258 L170 258 L176 242" fill={`${primary}12`} stroke={primary} strokeWidth="1.1" opacity="0.7" />

            {/* Optical Visor Eye Apertures (track mouse cursor!) */}
            <g>
              <polygon
                points="114,142 146,149 144,158 118,153"
                fill={`${secondary}33`}
                stroke={secondary}
                strokeWidth="1.6"
              />
              <polygon
                points="206,142 174,149 176,158 202,153"
                fill={`${secondary}33`}
                stroke={secondary}
                strokeWidth="1.6"
              />
              {/* Glowing Iris Cores */}
              <circle
                cx={131 + tilt.px * 0.4}
                cy={150 + tilt.py * 0.35}
                r={state === 'watching' ? 4.4 : 3.2}
                fill="#FFFFFF"
                style={{ filter: `drop-shadow(0 0 8px ${secondary})` }}
              />
              <circle
                cx={189 + tilt.px * 0.4}
                cy={150 + tilt.py * 0.35}
                r={state === 'watching' ? 4.4 : 3.2}
                fill="#FFFFFF"
                style={{ filter: `drop-shadow(0 0 8px ${secondary})` }}
              />
            </g>

            {/* Voice Aperture Ribbon (reacts dynamically to audio/TTS!) */}
            <g transform="translate(160, 206)">
              {Array.from({ length: 11 }).map((_, idx) => {
                const offset = (idx - 5) * 6;
                const env = Math.cos(((idx - 5) / 5.5) * Math.PI * 0.5);
                const h = Math.max(2, 3 + env * (12 * voiceAmp + (state === 'idle' ? 2 : 5)));
                return (
                  <rect
                    key={idx}
                    x={offset - 1.5}
                    y={-h / 2}
                    width="3"
                    height={h}
                    rx="1.5"
                    fill={Math.abs(idx - 5) < 2 ? '#FFFFFF' : primary}
                    opacity={0.45 + env * 0.55}
                    className="transition-all duration-100"
                  />
                );
              })}
            </g>

            {/* Collar / Neck Conduit Arcs */}
            {!isMini && (
              <g opacity="0.65">
                <path d="M98 258 Q160 278 222 258" fill="none" stroke={secondary} strokeWidth="1.2" />
                <path d="M114 270 Q160 286 206 270" fill="none" stroke={primary} strokeWidth="1" strokeDasharray="8 6" />
                <path d="M126 244 L108 266" stroke={primary} strokeWidth="1.1" />
                <path d="M194 244 L212 266" stroke={primary} strokeWidth="1.1" />
              </g>
            )}
          </g>

          {/* Horizontal Optical Scan Beam during WATCHING / EXECUTING */}
          {(state === 'watching' || state === 'executing') && !isMini && (
            <line
              x1="92"
              x2="228"
              y1="96"
              y2="96"
              stroke={secondary}
              strokeWidth="1.6"
              opacity="0.75"
              style={{ animation: 'maskScan 2.4s ease-in-out infinite alternate' }}
            />
          )}
        </svg>
      </div>

      <style>{`
        @keyframes maskSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes maskSpinRev { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }
        @keyframes maskScan { from { transform: translateY(0px); opacity: 0.25; } to { transform: translateY(138px); opacity: 0.85; } }
      `}</style>
    </div>
  );
};
