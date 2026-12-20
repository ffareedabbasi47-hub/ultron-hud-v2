import React, { useEffect, useRef } from 'react';
import type { CoreState, ThemePreset } from '../types/ultron';
import { getThemePalette } from '../lib/themes';

interface HumanoidCoreProps {
  state: CoreState;
  theme?: ThemePreset;
  size?: number;
  audioLevel?: number; // 0..1
  speaking?: boolean;
  className?: string;
  interactive?: boolean;
}

interface Pt3 {
  x: number;
  y: number;
  z: number;
  w: number; // brightness weight 0..1
  group: 'head' | 'eye' | 'jaw' | 'shoulder' | 'mesh';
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

/**
 * Generates a refined, noble, symmetrical 3D holographic humanoid bust
 * (cranium, sculpted brow, cheekbones, nose bridge, subtle jaw, neck, shoulders)
 * inspired by Stark Industries J.A.R.V.I.S. / OpenUltron spatial hologram art.
 */
function buildBustPoints(): Pt3[] {
  const pts: Pt3[] = [];

  // Cranium & sculpted face shell using latitude/longitude rings
  const latSteps = 28;
  for (let i = 0; i <= latSteps; i++) {
    const v = i / latSteps; // 0 (crown) -> 1 (chin)
    const phi = v * Math.PI; // 0..PI
    const y = -Math.cos(phi) * 0.92 - 0.14; // top=-1.06, chin=0.78

    // Taper smoothly toward chin and widen slightly at temples/cheekbones
    const templeBoost = v > 0.25 && v < 0.55 ? 0.08 * Math.sin(((v - 0.25) / 0.3) * Math.PI) : 0;
    const jawTaper = v > 0.62 ? 1 - Math.pow((v - 0.62) / 0.38, 1.45) * 0.42 : 1;
    const rxBase = Math.sin(phi) * (0.64 + templeBoost) * jawTaper;
    const rzBase = Math.sin(phi) * (0.72 + templeBoost * 0.5) * jawTaper;

    const lonSteps = Math.max(12, Math.round(34 * Math.sin(phi) + 8));
    for (let j = 0; j < lonSteps; j++) {
      const u = j / lonSteps;
      const theta = u * Math.PI * 2; // 0 points front (+z when sin/cos mapped)
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let x = sinT * rxBase;
      let z = cosT * rzBase;
      let w = 0.38;
      let group: Pt3['group'] = 'head';

      // Front facial sculpting (z > 0)
      if (cosT > 0.25) {
        const front = (cosT - 0.25) / 0.75;
        // Brow ridge
        if (v > 0.33 && v < 0.43) {
          z += 0.055 * front * Math.exp(-Math.pow((v - 0.38) / 0.035, 2));
          w += 0.32 * front;
        }
        // Subtle eye sockets indentation
        if (v > 0.42 && v < 0.52 && Math.abs(x) > 0.14 && Math.abs(x) < 0.36) {
          z -= 0.055 * front;
        }
        // Sculpted nose bridge
        if (v > 0.39 && v < 0.64 && Math.abs(x) < 0.11) {
          const noseShape = Math.cos((x / 0.11) * (Math.PI / 2));
          const noseHeight = Math.sin(((v - 0.39) / 0.25) * Math.PI);
          z += 0.11 * noseShape * Math.pow(noseHeight, 0.7);
          w += 0.35 * noseShape;
        }
        // Cheekbones
        if (v > 0.52 && v < 0.66 && Math.abs(x) > 0.2 && Math.abs(x) < 0.46) {
          z += 0.045 * front;
          w += 0.18 * front;
        }
        // Chin / Jawline
        if (v > 0.72) {
          group = 'jaw';
          w += 0.26 * front;
          z += 0.03 * front;
        }
      } else {
        // Keep back of head sleek and airy (less dense/bright)
        if ((i + j) % 2 === 1) continue;
        w = 0.2;
      }

      // Highlight contour mesh lines horizontally on key anatomy bands
      if (i === 10 || i === 14 || i === 18 || i === 22) {
        group = cosT > 0.3 && i >= 20 ? 'jaw' : 'mesh';
        w = Math.max(w, 0.72);
      }

      pts.push({ x, y, z, w: Math.min(1, w), group });
    }
  }

  // Glowing Optical Eye Rings (Left & Right)
  for (const side of [-1, 1]) {
    const ex = side * 0.23;
    const ey = -0.18;
    const ez = 0.62;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      pts.push({
        x: ex + Math.cos(a) * 0.075,
        y: ey + Math.sin(a) * 0.036,
        z: ez + Math.cos(a) * 0.015,
        w: 1,
        group: 'eye',
      });
    }
    pts.push({ x: ex, y: ey, z: ez + 0.025, w: 1, group: 'eye' });
  }

  // Clean Sculpted Neck & Collarbone / Shoulders silhouette
  for (let r = 0; r < 6; r++) {
    const p = r / 5;
    const y = 0.72 + p * 0.38;
    const rad = 0.28 + p * 0.08;
    const count = 18;
    for (let j = 0; j < count; j++) {
      const a = (j / count) * Math.PI * 2;
      if (Math.cos(a) < -0.2 && j % 2 === 1) continue;
      pts.push({
        x: Math.sin(a) * rad,
        y,
        z: Math.cos(a) * (rad * 0.85),
        w: Math.cos(a) > 0.2 ? 0.52 : 0.22,
        group: 'shoulder',
      });
    }
  }

  // Shoulders sweep
  for (let r = 0; r < 5; r++) {
    const p = r / 4;
    const y = 1.08 + p * 0.22;
    const rx = 0.65 + p * 0.42;
    const rz = 0.34 + p * 0.08;
    const count = 26;
    for (let j = 0; j < count; j++) {
      const a = -Math.PI * 0.88 + (j / (count - 1)) * Math.PI * 1.76;
      pts.push({
        x: Math.sin(a) * rx,
        y: y + Math.pow(Math.abs(Math.sin(a)), 2) * 0.16,
        z: Math.cos(a) * rz * 0.72,
        w: Math.cos(a) > 0 ? 0.56 - p * 0.25 : 0.2,
        group: 'shoulder',
      });
    }
  }

  return pts;
}

const BUST_POINTS = buildBustPoints();

export const HumanoidCore: React.FC<HumanoidCoreProps> = ({
  state,
  theme = 'stark',
  size = 360,
  audioLevel = 0,
  speaking = false,
  className = '',
  interactive = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  const themeRef = useRef(theme);
  const audioRef = useRef(audioLevel);
  const speakingRef = useRef(speaking);
  const tiltRef = useRef({ tx: 0, ty: 0, x: 0, y: 0 });

  stateRef.current = state;
  themeRef.current = theme;
  audioRef.current = audioLevel;
  speakingRef.current = speaking;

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
    let smoothAudio = 0;
    const startTime = performance.now();

    const render = (now: number) => {
      const t = (now - startTime) * 0.001;
      const st = stateRef.current;
      const pal = getPalette(themeRef.current);
      const isSpeaking = speakingRef.current;
      const targetAudio = isSpeaking
        ? Math.max(audioRef.current, 0.36 + Math.abs(Math.sin(t * 9.5)) * 0.42)
        : st === 'listening'
        ? Math.max(audioRef.current, 0.2 + Math.abs(Math.sin(t * 4.4)) * 0.28)
        : audioRef.current;
      smoothAudio += (targetAudio - smoothAudio) * 0.18;

      tiltRef.current.x += (tiltRef.current.tx - tiltRef.current.x) * 0.08;
      tiltRef.current.y += (tiltRef.current.ty - tiltRef.current.y) * 0.08;

      const cx = size / 2;
      const cy = size * 0.48;
      const scale = size * 0.33;

      ctx.clearRect(0, 0, size, size);

      // Ambient holographic radial aura
      const auraRgb = st === 'approval' ? pal.coral : st === 'watching' ? pal.cyan : pal.gold;
      const aura = ctx.createRadialGradient(cx, cy - size * 0.04, scale * 0.1, cx, cy, scale * 1.48);
      aura.addColorStop(0, rgba(auraRgb, 0.22 + smoothAudio * 0.16));
      aura.addColorStop(0.48, rgba(pal.cyan, 0.08));
      aura.addColorStop(1, 'rgba(7, 9, 13, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, scale * 1.48, 0, Math.PI * 2);
      ctx.fill();

      // Background subtle Stark orbital rings around the bust
      ctx.save();
      ctx.translate(cx, cy - scale * 0.08);
      ctx.strokeStyle = rgba(st === 'watching' ? pal.cyan : pal.gold, 0.18);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, scale * 1.18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.rotate(t * (st === 'executing' ? 0.45 : 0.12));
      ctx.setLineDash([6, 12]);
      ctx.strokeStyle = rgba(pal.cyan, 0.28);
      ctx.beginPath();
      ctx.arc(0, 0, scale * 1.06, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Horizontal collar speaking wave halo
      if (isSpeaking || st === 'listening' || st === 'approval') {
        const waveR = scale * (0.9 + smoothAudio * 0.18);
        ctx.strokeStyle = rgba(st === 'approval' ? pal.coral : pal.gold, 0.45 + smoothAudio * 0.35);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, scale * 0.88, waveR, waveR * 0.18, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Subtle autonomous gaze rotation + mouse parallax
      const yaw =
        Math.sin(t * (st === 'watching' ? 0.85 : 0.38)) * (st === 'watching' ? 0.24 : 0.11) +
        tiltRef.current.x * 0.28;
      const pitch =
        Math.sin(t * 0.5) * 0.04 + tiltRef.current.y * 0.18 + (st === 'idle' ? 0.03 : 0);

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      // Optical scan plane height during WATCHING
      const scanY = Math.sin(t * 2.2) * 0.95;

      // Project points
      const projected = BUST_POINTS.map((p) => {
        let px = p.x;
        let py = p.y;
        let pz = p.z;

        // Subtle jaw resonance when speaking or listening
        if (p.group === 'jaw') {
          py += smoothAudio * 0.065;
          pz += smoothAudio * 0.03;
        }
        // Gentle breathing on shoulders
        if (p.group === 'shoulder') {
          py += Math.sin(t * 1.45) * 0.018;
        }

        // Rotate Y (yaw)
        const x1 = px * cosY + pz * sinY;
        const z1 = -px * sinY + pz * cosY;
        // Rotate X (pitch)
        const y2 = py * cosP - z1 * sinP;
        const z2 = py * sinP + z1 * cosP;

        const fov = 3.2;
        const depth = fov / (fov - z2);
        return {
          sx: cx + x1 * scale * depth,
          sy: cy + y2 * scale * depth,
          z: z2,
          depth,
          py,
          w: p.w,
          group: p.group,
        };
      });

      projected.sort((a, b) => a.z - b.z);

      for (let i = 0; i < projected.length; i++) {
        const pt = projected[i];
        const depthFade = Math.max(0.18, Math.min(1, (pt.z + 0.95) / 1.7));
        let alpha = pt.w * depthFade * 0.92;
        let rgb: readonly [number, number, number] = pal.gold;
        let dotR = (pt.group === 'eye' ? 2.1 : pt.group === 'mesh' ? 1.55 : 1.25) * pt.depth * (size / 340);

        if (pt.group === 'eye') {
          rgb = st === 'approval' ? pal.coral : pal.cyan;
          alpha = Math.min(1, 0.85 + smoothAudio * 0.15);
          if (st === 'watching') {
            dotR *= 1.18;
          }
        } else if (pt.group === 'mesh') {
          rgb = st === 'watching' ? pal.cyan : pal.gold;
          alpha = Math.min(1, alpha * 0.85);
        } else if (pt.group === 'shoulder') {
          rgb = pal.cyan;
          alpha *= 0.62;
        } else if (pt.group === 'jaw' && (isSpeaking || smoothAudio > 0.25)) {
          rgb = st === 'approval' ? pal.coral : pal.gold;
          alpha = Math.min(1, alpha + smoothAudio * 0.35);
          dotR *= 1.12;
        } else if (st === 'approval') {
          rgb = i % 3 === 0 ? pal.coral : pal.gold;
        } else if (st === 'watching') {
          const scanHit = Math.exp(-Math.pow((pt.py - scanY) / 0.12, 2));
          if (scanHit > 0.25) {
            rgb = pal.cyan;
            alpha = Math.min(1, alpha + scanHit * 0.55);
            dotR *= 1 + scanHit * 0.45;
          } else {
            rgb = i % 4 === 0 ? pal.cyan : pal.gold;
          }
        } else if (st === 'executing') {
          rgb = i % 3 === 0 ? pal.cyan : pal.gold;
        }

        ctx.fillStyle = rgba(rgb, alpha);
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, Math.max(0.75, dotR), 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft glowing eye core flares
      for (const side of [-1, 1]) {
        const ex = side * 0.23;
        const ey = -0.18;
        const ez = 0.63;
        const x1 = ex * cosY + ez * sinY;
        const z1 = -ex * sinY + ez * cosY;
        const y2 = ey * cosP - z1 * sinP;
        const z2 = ey * sinP + z1 * cosP;
        const depth = 3.2 / (3.2 - z2);
        const sx = cx + x1 * scale * depth;
        const sy = cy + y2 * scale * depth;
        const eyeRgb = st === 'approval' ? pal.coral : pal.cyan;
        const fg = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, 14 * (size / 340));
        fg.addColorStop(0, rgba([255, 255, 255], 0.95));
        fg.addColorStop(0.32, rgba(eyeRgb, 0.72));
        fg.addColorStop(1, rgba(eyeRgb, 0));
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(sx, sy, 14 * (size / 340), 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    tiltRef.current.tx = nx;
    tiltRef.current.ty = ny;
  };

  const handleLeave = () => {
    tiltRef.current.tx = 0;
    tiltRef.current.ty = 0;
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`${interactive ? 'cursor-pointer' : 'pointer-events-none'} block ${className}`}
      aria-label={`ULTRON holographic humanoid state: ${state}`}
    />
  );
};
