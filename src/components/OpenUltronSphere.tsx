import React, { useEffect, useRef } from 'react';
import { drawSphere, fire, makeMesh } from '../lib/openultron/neuralSphere';
import { getThemePalette } from '../lib/themes';
import type { CoreState, ThemePreset } from '../types/ultron';

interface OpenUltronSphereProps {
  state: CoreState;
  theme: ThemePreset;
  size?: number;
  level?: number;
  className?: string;
}

/**
 * OpenUltron's Classic 3D glowing filament Neural Sphere (neuralSphere.ts, Apache 2.0).
 * Ultra-lightweight Canvas2D rendering (~1,600 curved strands + travelling sparks).
 */
export const OpenUltronSphere: React.FC<OpenUltronSphereProps> = ({
  state,
  theme,
  size = 520,
  level = 0,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ state, theme, level });
  propsRef.current = { state, theme, level };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    g.scale(dpr, dpr);

    const mesh = makeMesh(640, 200, 3, 92);
    let raf = 0;
    let lastDraw = -Infinity;
    let lastFire = 0;

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const interval = propsRef.current.state === 'idle' ? 32 : 15.5;
      if (document.hidden || document.documentElement.hasAttribute('data-hud-hidden') || t - lastDraw < interval) {
        return;
      }
      lastDraw = t;
      const { state: st, theme: th, level: lv } = propsRef.current;
      const pal = getThemePalette(th);
      const activeLv =
        st === 'executing' ? Math.max(0.45, lv) : st === 'listening' ? Math.max(0.28, lv) : lv * 0.6;

      if (t - lastFire > (st === 'executing' ? 420 : st === 'listening' ? 950 : 2100)) {
        lastFire = t;
        fire(mesh, st === 'executing' ? 10 : 4, st === 'executing' ? 6 : 4);
      }

      g.clearRect(0, 0, size, size);
      drawSphere(g, mesh, size / 2, size * 0.34, t, activeLv, pal.primaryHex);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={`block pointer-events-none select-none ${className}`}
      aria-label="OpenUltron Classic Neural Sphere"
    />
  );
};
