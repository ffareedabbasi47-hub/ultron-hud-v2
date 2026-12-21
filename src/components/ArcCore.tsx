import React, { useEffect, useRef } from 'react';
import type { CoreState, ThemePreset } from '../types/ultron';
import { getThemePalette } from '../lib/themes';

interface ArcCoreProps {
  state: CoreState;
  theme?: ThemePreset;
  size?: number;
  audioLevel?: number; // 0..1
  className?: string;
  interactive?: boolean;
}

function getPalette(theme: ThemePreset) {
  const p = getThemePalette(theme);
  return {
    gold: p.primaryRgb,
    cyan: p.secondaryRgb,
    coral: p.alertRgb,
  };
}

const rgba = (rgb: readonly [number, number, number], a: number) =>
  `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;

function drawHexagon(ctx: CanvasRenderingContext2D, r: number, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = rotation + (Math.PI / 3) * i - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export const ArcCore: React.FC<ArcCoreProps> = ({
  state,
  theme = 'ultron',
  size = 340,
  audioLevel = 0,
  className = '',
  interactive = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  const themeRef = useRef(theme);
  const audioRef = useRef(audioLevel);

  stateRef.current = state;
  themeRef.current = theme;
  audioRef.current = audioLevel;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    let rafId = 0;
    let lastDraw = -Infinity;
    let smoothAudio = 0;
    let startTime = performance.now();

    const render = (now: number) => {
      const interval = stateRef.current === 'idle' ? 32 : 15.5;
      if (document.hidden || document.documentElement.hasAttribute('data-hud-hidden') || now - lastDraw < interval) {
        rafId = requestAnimationFrame(render);
        return;
      }
      lastDraw = now;
      const t = (now - startTime) * 0.001;
      const st = stateRef.current;
      const pal = getPalette(themeRef.current);
      const targetAudio = audioRef.current;
      smoothAudio += (targetAudio - smoothAudio) * 0.16;

      const cx = size / 2;
      const cy = size / 2;
      const baseR = size * 0.34;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(cx, cy);

      // Ambient volumetric halo behind core
      const haloRgb = st === 'watching' ? pal.cyan : st === 'approval' ? pal.coral : pal.gold;
      const haloBoost = st === 'listening' ? 0.24 + smoothAudio * 0.2 : st === 'executing' ? 0.28 : 0.18;
      const halo = ctx.createRadialGradient(0, 0, baseR * 0.08, 0, 0, baseR * 1.48);
      halo.addColorStop(0, rgba(haloRgb, haloBoost));
      halo.addColorStop(0.42, rgba(st === 'executing' ? pal.cyan : haloRgb, haloBoost * 0.35));
      halo.addColorStop(1, 'rgba(7, 9, 13, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.48, 0, Math.PI * 2);
      ctx.fill();

      // Subtle crosshair axis ticks on full size
      if (size >= 140) {
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-baseR * 1.32, 0);
        ctx.lineTo(-baseR * 1.12, 0);
        ctx.moveTo(baseR * 1.12, 0);
        ctx.lineTo(baseR * 1.32, 0);
        ctx.moveTo(0, -baseR * 1.32);
        ctx.lineTo(0, -baseR * 1.12);
        ctx.moveTo(0, baseR * 1.12);
        ctx.lineTo(0, baseR * 1.32);
        ctx.stroke();
      }

      if (st === 'idle') {
        const breathe = 1 + Math.sin(t * 1.5) * 0.025;
        // Faint outer hairline ring
        ctx.strokeStyle = rgba(pal.gold, 0.22);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 1.05 * breathe, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle dashed inner ring
        ctx.save();
        ctx.rotate(t * 0.08);
        ctx.setLineDash([4, 8]);
        ctx.strokeStyle = rgba(pal.gold, 0.36);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.86 * breathe, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Main calm brass-gold ring
        ctx.strokeStyle = rgba(pal.gold, 0.65);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.72 * breathe, 0, Math.PI * 2);
        ctx.stroke();

        // Secondary delicate cyan orbital arc
        ctx.save();
        ctx.rotate(-t * 0.14);
        ctx.strokeStyle = rgba(pal.cyan, 0.42);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.56, 0.3, Math.PI * 1.12);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.56, Math.PI * 1.38, Math.PI * 1.92);
        ctx.stroke();
        ctx.restore();

        // Small glowing seed core
        const seed = ctx.createRadialGradient(0, 0, 1, 0, 0, baseR * 0.26 * breathe);
        seed.addColorStop(0, rgba([255, 245, 220], 0.9));
        seed.addColorStop(0.38, rgba(pal.gold, 0.52));
        seed.addColorStop(1, rgba(pal.gold, 0));
        ctx.fillStyle = seed;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.26 * breathe, 0, Math.PI * 2);
        ctx.fill();
      } else if (st === 'listening') {
        const amp = Math.max(smoothAudio, 0.24 + Math.sin(t * 5.2) * 0.12 + Math.cos(t * 3.1) * 0.08);
        // Harmonic concentric audio wave ripples
        for (let i = 0; i < 6; i++) {
          const rBase = baseR * (0.38 + i * 0.13);
          ctx.beginPath();
          const steps = 72;
          for (let s = 0; s <= steps; s++) {
            const a = (s / steps) * Math.PI * 2;
            const wave =
              Math.sin(a * (4 + (i % 2) * 2) + t * (3.6 + i * 0.4)) *
              baseR *
              0.048 *
              amp *
              (1 - i * 0.09);
            const r = rBase + wave;
            const x = Math.cos(a) * r;
            const y = Math.sin(a) * r;
            if (s === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.strokeStyle = rgba(i % 2 === 0 ? pal.gold : pal.cyan, 0.72 - i * 0.095);
          ctx.lineWidth = i === 0 ? 1.8 : 1.1;
          ctx.stroke();
        }

        // Lateral audio wing harmonics
        if (size >= 140) {
          for (let side = -1; side <= 1; side += 2) {
            ctx.beginPath();
            for (let k = 0; k <= 36; k++) {
              const p = k / 36;
              const x = side * (baseR * 0.4 + p * baseR * 0.92);
              const env = Math.sin(p * Math.PI);
              const y = Math.sin(p * 14 - t * 8) * baseR * 0.18 * amp * env;
              if (k === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = rgba(pal.gold, 0.55);
            ctx.lineWidth = 1.25;
            ctx.stroke();
          }
        }

        // Warm amber listening core
        const coreR = baseR * (0.28 + amp * 0.12);
        const cg = ctx.createRadialGradient(0, 0, 1, 0, 0, coreR);
        cg.addColorStop(0, 'rgba(255,250,235,0.98)');
        cg.addColorStop(0.45, rgba(pal.gold, 0.88));
        cg.addColorStop(1, rgba(pal.gold, 0));
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, coreR, 0, Math.PI * 2);
        ctx.fill();
      } else if (st === 'watching') {
        // Degree tick ring (precision optical iris)
        const tickCount = size >= 140 ? 60 : 32;
        ctx.save();
        ctx.rotate(t * 0.18);
        for (let i = 0; i < tickCount; i++) {
          const a = (i / tickCount) * Math.PI * 2;
          const isMajor = i % 5 === 0;
          const r1 = baseR * (isMajor ? 0.9 : 0.95);
          const r2 = baseR * 1.04;
          ctx.strokeStyle = rgba(pal.cyan, isMajor ? 0.85 : 0.35);
          ctx.lineWidth = isMajor ? 1.5 : 0.9;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
          ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
          ctx.stroke();
        }
        ctx.restore();

        // Counter-rotating aperture blades / segmented arcs
        ctx.save();
        ctx.rotate(-t * 0.42);
        for (let i = 0; i < 3; i++) {
          const a0 = i * ((Math.PI * 2) / 3) + 0.18;
          ctx.strokeStyle = rgba(pal.cyan, 0.78);
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 0, baseR * 0.74, a0, a0 + 1.45);
          ctx.stroke();
        }
        ctx.restore();

        // Inner scanning reticle ring
        ctx.save();
        ctx.rotate(t * 0.65);
        ctx.strokeStyle = rgba(pal.cyan, 0.55);
        ctx.lineWidth = 1.2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Optical scan sweep wedge
        ctx.save();
        ctx.rotate(t * 1.4);
        const sweep = ctx.createRadialGradient(0, 0, baseR * 0.1, 0, 0, baseR * 0.78);
        sweep.addColorStop(0, rgba(pal.cyan, 0.35));
        sweep.addColorStop(1, rgba(pal.cyan, 0.04));
        ctx.fillStyle = sweep;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, baseR * 0.78, -0.35, 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Gold focal center dot
        const iris = ctx.createRadialGradient(0, 0, 1, 0, 0, baseR * 0.25);
        iris.addColorStop(0, 'rgba(255,255,255,0.95)');
        iris.addColorStop(0.35, rgba(pal.cyan, 0.9));
        iris.addColorStop(1, rgba(pal.cyan, 0));
        ctx.fillStyle = iris;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (st === 'executing') {
        // Interlocking 3D-feel tilted orbital ellipses (Stark + Cyan)
        const orbits = [
          { tilt: 0.45, speed: 1.05, rgb: pal.gold, rx: baseR * 1.05, ry: baseR * 0.4 },
          { tilt: -0.62, speed: -1.25, rgb: pal.cyan, rx: baseR * 1.02, ry: baseR * 0.44 },
          { tilt: 1.42, speed: 0.9, rgb: pal.gold, rx: baseR * 0.92, ry: baseR * 0.34 },
        ];
        orbits.forEach((o, idx) => {
          ctx.save();
          ctx.rotate(o.tilt + Math.sin(t * 0.35 + idx) * 0.14);
          ctx.strokeStyle = rgba(o.rgb, 0.7);
          ctx.lineWidth = 1.65;
          ctx.beginPath();
          ctx.ellipse(0, 0, o.rx, o.ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Orbiting luminous packet node
          const pa = t * o.speed * 1.6 + idx * 2.1;
          const px = Math.cos(pa) * o.rx;
          const py = Math.sin(pa) * o.ry;
          const ng = ctx.createRadialGradient(px, py, 0.5, px, py, size >= 140 ? 9 : 5);
          ng.addColorStop(0, 'rgba(255,255,255,0.95)');
          ng.addColorStop(0.4, rgba(o.rgb, 0.85));
          ng.addColorStop(1, rgba(o.rgb, 0));
          ctx.fillStyle = ng;
          ctx.beginPath();
          ctx.arc(px, py, size >= 140 ? 9 : 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });

        // Precision outer ring
        ctx.save();
        ctx.rotate(t * 0.3);
        ctx.strokeStyle = rgba(pal.cyan, 0.32);
        ctx.setLineDash([12, 10]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.78, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Bright golden focal sphere
        const pulse = 1 + Math.sin(t * 6) * 0.08;
        const fg = ctx.createRadialGradient(0, 0, 1, 0, 0, baseR * 0.34 * pulse);
        fg.addColorStop(0, 'rgba(255,255,245,1)');
        fg.addColorStop(0.32, rgba(pal.gold, 0.92));
        fg.addColorStop(0.7, rgba(pal.cyan, 0.35));
        fg.addColorStop(1, rgba(pal.cyan, 0));
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.34 * pulse, 0, Math.PI * 2);
        ctx.fill();
      } else if (st === 'approval') {
        const pulse = 1 + Math.sin(t * 4.4) * 0.05;
        // Outer dashed amber-coral lock hex
        ctx.save();
        drawHexagon(ctx, baseR * 1.02 * pulse, Math.sin(t * 0.6) * 0.04);
        ctx.strokeStyle = rgba(pal.coral, 0.45);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([8, 6]);
        ctx.stroke();
        ctx.restore();

        // Main sharp glowing hex
        ctx.save();
        drawHexagon(ctx, baseR * 0.78 * pulse, 0);
        ctx.strokeStyle = rgba(pal.coral, 0.92);
        ctx.lineWidth = 2.4;
        ctx.fillStyle = rgba(pal.coral, 0.09);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Inner amber lock hex
        ctx.save();
        drawHexagon(ctx, baseR * 0.46, Math.PI / 6);
        ctx.strokeStyle = rgba(pal.gold, 0.88);
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();

        // 6 short precision cardinal ticks
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 2;
          ctx.strokeStyle = rgba(pal.coral, 0.7);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * baseR * 1.1, Math.sin(a) * baseR * 1.1);
          ctx.lineTo(Math.cos(a) * baseR * 1.24, Math.sin(a) * baseR * 1.24);
          ctx.stroke();
        }

        // Core center beacon
        const bg = ctx.createRadialGradient(0, 0, 1, 0, 0, baseR * 0.22 * pulse);
        bg.addColorStop(0, 'rgba(255,235,230,0.96)');
        bg.addColorStop(0.42, rgba(pal.coral, 0.85));
        bg.addColorStop(1, rgba(pal.coral, 0));
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.22 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Overlay subtle orbital hairline sphere rings for large Command Center core
      if (size >= 240 && st !== 'approval') {
        ctx.save();
        ctx.rotate(-0.22 + Math.sin(t * 0.25) * 0.03);
        ctx.strokeStyle = rgba(pal.gold, 0.2);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, baseR * 1.38, baseR * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.rotate(t * 0.06);
        ctx.strokeStyle = rgba(pal.cyan, 0.16);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 1.24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={`${interactive ? 'cursor-pointer' : 'pointer-events-none'} block ${className}`}
      aria-label={`ULTRON core state: ${state}`}
    />
  );
};
