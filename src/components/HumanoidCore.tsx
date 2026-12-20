import React, { useEffect, useRef } from 'react';
import type { CoreState, ThemePreset } from '../types/ultron';

interface HumanoidCoreProps {
  state: CoreState;
  theme?: ThemePreset;
  size?: number;
  audioLevel?: number;
  speaking?: boolean;
  className?: string;
  interactive?: boolean;
  fullBleed?: boolean;
}

/**
 * OpenUltron's REAL 90,000-particle 3D Sentinel Holographic Humanoid
 * (Apache 2.0, codeWithNitish01/OpenUltron • Lee Perry-Smith head scan CC-BY-3.0).
 * Runs 100% OFFLINE via bundled Three.js r170 + local ./sentinel/LeePerrySmith.glb.
 */
const THEME_FILTER: Record<ThemePreset, string> = {
  crimson: 'none', // Native OpenUltron crimson + gold
  stark: 'hue-rotate(38deg) saturate(0.95) brightness(1.06)', // Warm Stark tungsten gold + amber
  cobalt: 'hue-rotate(205deg) saturate(1.12) brightness(1.04)', // Arc Reactor cobalt blue
  emerald: 'hue-rotate(142deg) saturate(1.02) brightness(1.02)', // Quantum emerald
  violet: 'hue-rotate(278deg) saturate(1.08) brightness(1.05)', // Nebula violet
};

function mapToSentinelState(state: CoreState, speaking: boolean): 'idle' | 'listening' | 'thinking' | 'speaking' {
  if (speaking) return 'speaking';
  if (state === 'listening') return 'listening';
  if (state === 'executing' || state === 'watching' || state === 'approval') return 'thinking';
  return 'idle';
}

export const HumanoidCore: React.FC<HumanoidCoreProps> = ({
  state,
  theme = 'crimson',
  size = 360,
  speaking = false,
  className = '',
  fullBleed = false,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const sentinelState = mapToSentinelState(state, speaking);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({ state: sentinelState }, '*');
    } catch {
      // ignore if iframe not yet ready
    }
  }, [sentinelState]);

  const handleLoad = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({ state: sentinelState }, '*');
    } catch {
      // ignore
    }
  };

  return (
    <div
      style={
        fullBleed
          ? {
              filter: THEME_FILTER[theme],
              transition: 'filter 420ms ease',
            }
          : {
              width: size,
              height: size,
              borderRadius: size < 100 ? '9999px' : '24px',
              filter: THEME_FILTER[theme],
              transition: 'filter 420ms ease',
            }
      }
      className={
        fullBleed
          ? `pointer-events-none select-none absolute inset-0 overflow-hidden bg-[#030102] ${className}`
          : `pointer-events-none select-none relative overflow-hidden bg-[#030102] border border-white/10 ${className}`
      }
      aria-label={`ULTRON OpenUltron 3D Humanoid state: ${sentinelState}`}
    >
      <iframe
        ref={iframeRef}
        src="./sentinel/index.html"
        title="ULTRON 3D Holographic Humanoid"
        onLoad={handleLoad}
        className="w-full h-full border-0 block pointer-events-none"
        tabIndex={-1}
        loading="eager"
      />
      {fullBleed && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 68% 72% at 50% 48%, transparent 32%, rgba(7,9,13,0.52) 78%, rgba(7,9,13,0.92) 100%)',
          }}
        />
      )}
    </div>
  );
};
