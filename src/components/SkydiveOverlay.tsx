import React, { useState } from 'react';
import { Crosshair, Eye, EyeOff, RefreshCw, Play, MousePointerClick, Terminal } from 'lucide-react';
import type { ActionStep, ControlMode, SystemTelemetry, ThemePreset } from '../types/ultron';
import { getThemePalette } from '../lib/themes';
import { MagneticButton } from './MagneticButton';
import { sfx } from '../lib/sfx';

interface SkydiveOverlayProps {
  theme: ThemePreset;
  mode: ControlMode;
  onModeChange: (m: ControlMode) => void;
  screenPreview: string | null;
  telemetry: SystemTelemetry | null;
  overlayActive: boolean;
  onToggleDesktopOverlay: () => void;
  onCaptureScreen: () => void;
  onRunCommand: (prompt: string) => void;
  steps: ActionStep[];
  busy: boolean;
}

export const SkydiveOverlay: React.FC<SkydiveOverlayProps> = ({
  theme,
  mode,
  onModeChange,
  screenPreview,
  telemetry,
  overlayActive,
  onToggleDesktopOverlay,
  onCaptureScreen,
  onRunCommand,
  steps,
  busy,
}) => {
  const pal = getThemePalette(theme);
  const [taskInput, setTaskInput] = useState('');
  const [pinned, setPinned] = useState<{ nx: number; ny: number; px: number; py: number } | null>(null);
  const isNative = Boolean(window.ultronNative?.isDesktop);

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
    const ny = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));
    const dw = telemetry?.display.width || 1920;
    const dh = telemetry?.display.height || 1080;
    const px = Math.round((nx / 1000) * dw);
    const py = Math.round((ny / 1000) * dh);
    setPinned({ nx, ny, px, py });
    sfx.tick();

    // Draw REAL Stark reticle directly on user's Windows desktop overlay!
    window.ultronNative?.updateOverlay?.({
      active: true,
      accent: pal.primaryHex,
      status: `TARGET LOCKED (${px}, ${py})`,
      reticle: { x: px - 64, y: py - 32, w: 128, h: 64, label: 'Locked Target', sub: `px: ${px}, ${py}` },
      cursor: { x: px, y: py },
    });
  };

  const handleRealClickAtPinned = async () => {
    if (!pinned || !window.ultronNative?.pcExec) return;
    sfx.approve();
    await window.ultronNative.pcExec('click_at', {
      x: pinned.px,
      y: pinned.py,
      normalized: false,
      label: 'Skydive Click',
    });
  };

  const submitTask = () => {
    const text = taskInput.trim();
    if (!text || busy) return;
    setTaskInput('');
    onRunCommand(text);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden">
      {/* Top Real Control Bar */}
      <div className="glass-panel rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <span
            className="w-2.5 h-2.5 rounded-full"
            style={{
              background: overlayActive ? pal.primaryHex : '#64748B',
              boxShadow: overlayActive ? `0 0 12px ${pal.primaryHex}` : 'none',
            }}
          />
          <div>
            <p className="font-mono text-[11px] font-semibold tracking-[0.14em] text-[#F4F6F9]">
              REAL SKYDIVE DESKTOP CONSOLE
            </p>
            <p className="text-[10.5px] text-[#7F8B99]">
              {isNative
                ? `Connected to Windows (${telemetry?.display.width || '?'}×${telemetry?.display.height || '?'}) • Click-through overlay ready`
                : 'Browser preview mode — open the installed ULTRON .exe for real Windows overlay & clicking'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <MagneticButton
            variant={mode === 'guide' ? 'primary' : 'glass'}
            size="sm"
            onClick={() => onModeChange('guide')}
          >
            GUIDE
          </MagneticButton>
          <MagneticButton
            variant={mode === 'act' ? 'primary' : 'glass'}
            size="sm"
            onClick={() => onModeChange('act')}
          >
            ACT
          </MagneticButton>
          <MagneticButton variant="glass" size="sm" onClick={onCaptureScreen}>
            <RefreshCw className="w-3.5 h-3.5" />
            Capture Real Screen
          </MagneticButton>
          <MagneticButton
            variant={overlayActive ? 'danger' : 'primary'}
            size="sm"
            onClick={onToggleDesktopOverlay}
            disabled={!isNative}
          >
            {overlayActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {overlayActive ? 'Hide Overlay' : 'Live Overlay ON'}
          </MagneticButton>
        </div>
      </div>

      {/* Main Split: Real Screen Inspector + Real Tool Execution Feed */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 overflow-hidden">
        {/* REAL Captured Desktop Canvas (zero fake VS Code mockup!) */}
        <div className="glass-panel rounded-2xl p-3 flex flex-col min-h-0 overflow-hidden">
          <div className="flex items-center justify-between px-1 pb-2">
            <span className="font-mono text-[10px] tracking-[0.14em] text-[#94A3B8] flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5 text-[rgb(var(--ultron-accent-rgb))]" />
              {screenPreview
                ? 'REAL DESKTOP FEED — CLICK ANYWHERE TO PROJECT RETICLE ON WINDOWS'
                : 'NO SCREEN CAPTURED YET'}
            </span>
            {pinned && (
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-[rgb(var(--ultron-cyan-rgb))]">
                  {pinned.px}, {pinned.py} ({pinned.nx},{pinned.ny}/1000)
                </span>
                {isNative && (
                  <MagneticButton variant="primary" size="sm" onClick={handleRealClickAtPinned}>
                    <MousePointerClick className="w-3 h-3" />
                    Click There
                  </MagneticButton>
                )}
              </div>
            )}
          </div>

          <div
            onClick={screenPreview ? handleImageClick : onCaptureScreen}
            className={`relative flex-1 min-h-[240px] rounded-xl overflow-hidden border border-white/10 bg-[#05070B] flex items-center justify-center ${
              screenPreview ? 'cursor-crosshair' : 'cursor-pointer'
            }`}
          >
            {screenPreview ? (
              <>
                <img
                  src={screenPreview}
                  alt="Actual captured desktop"
                  className="w-full h-full object-contain select-none pointer-events-none"
                />
                {pinned && (
                  <div
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-12 h-9 rounded border-2 animate-reticle"
                    style={{
                      left: `${pinned.nx / 10}%`,
                      top: `${pinned.ny / 10}%`,
                      borderColor: pal.primaryHex,
                      boxShadow: `0 0 18px ${pal.primaryHex}`,
                    }}
                  />
                )}
              </>
            ) : (
              <div className="text-center max-w-sm px-6 space-y-3">
                <Crosshair className="w-10 h-10 mx-auto text-[rgb(var(--ultron-accent-rgb))] opacity-80" />
                <p className="text-[14px] font-medium text-[#F4F6F9]">
                  Capture your real Windows desktop
                </p>
                <p className="text-[12px] text-[#7F8B99] leading-relaxed">
                  No fake simulation here — click to grab your actual monitor feed so ULTRON can see your apps, project real click-through reticles, or click targets directly.
                </p>
                <MagneticButton variant="primary" size="sm" onClick={onCaptureScreen}>
                  <RefreshCw className="w-3.5 h-3.5" />
                  Capture Screen Now
                </MagneticButton>
              </div>
            )}
          </div>
        </div>

        {/* Right: Real Agent Task & Live Tool Log */}
        <aside className="glass-panel rounded-2xl p-4 flex flex-col min-h-0 overflow-hidden">
          <p className="font-mono text-[10.5px] tracking-[0.16em] text-[#CBD5E1] uppercase pb-2.5 border-b border-white/[0.07] flex items-center gap-2">
            <Terminal className="w-3.5 h-3.5 text-[rgb(var(--ultron-cyan-rgb))]" />
            Real Agent Log
          </p>

          <div className="flex-1 min-h-0 overflow-y-auto py-3 space-y-2">
            {steps.length === 0 ? (
              <div className="text-[11.5px] text-[#6B7785] space-y-2 pt-2">
                <p>No commands executed yet. Try real tasks:</p>
                {[
                  'Look at my screen and explain what is open',
                  'Highlight the taskbar Start button',
                  'Open Notepad and type hello from Ultron',
                ].map((ex) => (
                  <button
                    key={ex}
                    onClick={() => onRunCommand(ex)}
                    className="w-full text-left px-2.5 py-2 rounded-lg border border-white/[0.08] bg-white/[0.025] hover:border-[rgba(var(--ultron-accent-rgb),0.4)] hover:text-[#E2E8F0] transition-colors cursor-pointer"
                  >
                    “{ex}”
                  </button>
                ))}
              </div>
            ) : (
              steps.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl p-2.5 border border-white/[0.08] bg-white/[0.03] space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-medium text-[#F4F6F9] truncate">{s.label}</span>
                    <span
                      className={`font-mono text-[9px] uppercase ${
                        s.status === 'done'
                          ? 'text-emerald-400'
                          : s.status === 'active'
                          ? 'text-[rgb(var(--ultron-accent-rgb))]'
                          : s.status === 'blocked'
                          ? 'text-rose-400'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-[#7F8B99] break-words">{s.detail}</p>
                </div>
              ))
            )}
          </div>

          <div className="pt-2.5 border-t border-white/[0.07] flex gap-2">
            <input
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitTask()}
              placeholder={mode === 'guide' ? 'What should I highlight?' : 'What should I do on PC?'}
              className="flex-1 min-w-0 rounded-xl bg-black/40 border border-white/12 px-3 py-2 text-[12px] text-[#F4F6F9] placeholder:text-[#5B6775] focus:outline-none focus:border-[rgba(var(--ultron-accent-rgb),0.55)]"
            />
            <MagneticButton variant="primary" size="sm" onClick={submitTask} disabled={busy || !taskInput.trim()}>
              <Play className="w-3.5 h-3.5" />
            </MagneticButton>
          </div>
        </aside>
      </div>
    </div>
  );
};
