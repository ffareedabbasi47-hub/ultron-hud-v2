import React, { useEffect, useRef } from 'react';
import { NeuralOrb } from '../lib/openultron/neuralOrb';
import { OrbParams, type OrbState } from '../lib/openultron/orbStates';
import { getThemePalette } from '../lib/themes';
import { ArcCore } from './ArcCore';
import type { CoreState, ThemePreset } from '../types/ultron';

interface OpenUltronOrbProps {
  state: CoreState;
  theme: ThemePreset;
  size?: number;
  micLevel?: number;
  aiLevel?: number;
  speaking?: boolean;
  hasTool?: boolean;
  className?: string;
}

function mapOrbState(state: CoreState, speaking: boolean, hasTool: boolean): OrbState {
  if (speaking) return 'speak';
  if (hasTool) return 'tool';
  if (state === 'listening') return 'listen';
  if (state === 'executing') return 'hard';
  if (state === 'watching') return 'normal';
  if (state === 'approval') return 'error';
  return 'idle';
}

export const OpenUltronOrb: React.FC<OpenUltronOrbProps> = ({
  state,
  theme,
  size = 420,
  micLevel = 0,
  aiLevel = 0,
  speaking = false,
  hasTool = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = React.useState(false);

  const stateRef = useRef({ state, theme, micLevel, aiLevel, speaking, hasTool });
  stateRef.current = { state, theme, micLevel, aiLevel, speaking, hasTool };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    // Balanced crisp 64,000 grains @ DPR<=2 prevents SwiftShader renderer stalls/crashes
    const grains = size >= 320 ? 64000 : 28000;
    const orb = NeuralOrb.create(canvas, grains);
    if (!orb) {
      setFallback(true);
      return;
    }

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setFallback(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    const params = new OrbParams(0.28);
    let raf = 0;
    let lastDraw = -Infinity;
    let last = performance.now();
    let t = 0;
    let lastOrbState: OrbState = 'idle';
    let stateSince = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const interval = stateRef.current.state === 'idle' ? 32 : 15.5;
      if (document.hidden || document.documentElement.hasAttribute('data-hud-hidden') || now - lastDraw < interval) {
        return;
      }
      lastDraw = now;
      if (orb.contextLost) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      t += dt;

      const s = stateRef.current;
      const nextState = mapOrbState(s.state, s.speaking, s.hasTool);
      if (nextState !== lastOrbState) {
        lastOrbState = nextState;
        stateSince = t;
      }

      const pal = getThemePalette(s.theme);
      try {
        orb.render({
          t,
          dt,
          params: params.step(nextState, dt),
          stateAge: t - stateSince,
          amp: s.speaking ? Math.max(0.25, s.aiLevel) : 0,
          listen: s.state === 'listening' ? Math.max(0.18, s.micLevel) : s.micLevel * 0.6,
          sinceWake: nextState === 'wake' ? t - stateSince : Infinity,
          sinceDone: nextState === 'success' ? t - stateSince : Infinity,
          accent: pal.primaryHex,
        });
      } catch {
        cancelAnimationFrame(raf);
        setFallback(true);
      }
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      orb.dispose();
    };
  }, [size]);

  if (fallback) {
    return (
      <ArcCore
        state={state}
        theme={theme}
        size={Math.min(size, 360)}
        audioLevel={Math.max(micLevel, aiLevel)}
        className={className}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={`block pointer-events-none select-none ${className}`}
      aria-label="OpenUltron WebGL2 Neural Orb"
    />
  );
};
