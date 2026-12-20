import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Pause, Play, Hand, CheckCircle2, Cloud, Activity, ShieldCheck, Layers } from 'lucide-react';
import { ArcCore } from './ArcCore';
import { HumanoidCore } from './HumanoidCore';
import { Waveform } from './Waveform';
import { VoiceConfirmBar } from './VoiceConfirmBar';
import { MagneticButton } from './MagneticButton';
import type { AvatarMode, ControlMode, CoreState, ThemePreset } from '../types/ultron';
import { getThemePalette } from '../lib/themes';
import { sfx } from '../lib/sfx';

interface SkydiveOverlayProps {
  theme: ThemePreset;
  avatarMode: AvatarMode;
  mode: ControlMode;
  audioLevel: number;
  speaking: boolean;
  isListening: boolean;
  voiceConfirmPrompt: string | null;
  heardTranscript: string;
  onResolveVoiceConfirm: (decision: 'confirm' | 'cancel') => void;
  onTakeOver: () => void;
  onTriggerVoiceAsk: () => void;
}

const DEMO_STEPS = [
  {
    id: 1,
    badge: '01',
    title: 'Inspect build config',
    sub: 'Reading vite.config.ts • Safe',
    target: 'config',
    cursorPos: { x: 26, y: 44 },
  },
  {
    id: 2,
    badge: '02',
    title: 'Click Publish Build',
    sub: 'Verified • Ready to execute',
    target: 'publish',
    cursorPos: { x: 79, y: 58 },
  },
  {
    id: 3,
    badge: '03',
    title: 'Verify live telemetry',
    sub: 'Edge health checks passing',
    target: 'metrics',
    cursorPos: { x: 64, y: 42 },
  },
  {
    id: 4,
    badge: '04',
    title: 'Confirm release email',
    sub: 'Hands-free voice ask ready',
    target: 'publish',
    cursorPos: { x: 79, y: 58 },
  },
];

export const SkydiveOverlay: React.FC<SkydiveOverlayProps> = ({
  theme,
  avatarMode,
  mode,
  audioLevel,
  speaking,
  isListening,
  voiceConfirmPrompt,
  heardTranscript,
  onResolveVoiceConfirm,
  onTakeOver,
  onTriggerVoiceAsk,
}) => {
  const [stepIdx, setStepIdx] = useState(1);
  const [paused, setPaused] = useState(false);
  const [clickPulse, setClickPulse] = useState(false);
  const step = DEMO_STEPS[stepIdx];
  const pal = getThemePalette(theme);
  const coreState: CoreState = paused
    ? 'idle'
    : voiceConfirmPrompt
    ? 'approval'
    : stepIdx === 0
    ? 'watching'
    : 'executing';

  useEffect(() => {
    if (paused || voiceConfirmPrompt) return;
    const timer = window.setInterval(() => {
      setClickPulse(true);
      sfx.stepDone();
      window.setTimeout(() => setClickPulse(false), 380);
      setStepIdx((prev) => (prev + 1) % DEMO_STEPS.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [paused, voiceConfirmPrompt]);

  return (
    <div className="relative flex-1 min-h-0 m-3 rounded-2xl overflow-hidden overlay-edge-halo border border-white/10 bg-[#0A0E14]">
      {/* Top-Center Dynamic Companion Pill */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30">
        <motion.div
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="glass-pill rounded-full pl-2 pr-2 py-1.5 flex items-center gap-3"
        >
          {avatarMode === 'humanoid' ? (
            <HumanoidCore state={coreState} theme={theme} size={36} audioLevel={audioLevel} speaking={speaking} />
          ) : (
            <ArcCore state={coreState} theme={theme} size={36} audioLevel={audioLevel} />
          )}
          <div className="hidden sm:block">
            <Waveform bars={14} state={paused ? 'idle' : 'listening'} audioLevel={audioLevel} height={22} />
          </div>
          <span className="h-5 w-px bg-white/10" />
          <div className="flex items-center gap-1.5 pr-1">
            <span className="font-medium text-[12px] text-[#F4F6F9] whitespace-nowrap">
              {paused ? 'Paused' : voiceConfirmPrompt ? 'Listening' : mode === 'act' ? 'Acting' : 'Guiding'}
            </span>
            <span className="font-mono text-[11px] text-[#7F8B99] tabular-nums">
              • Step {stepIdx + 1}/4
            </span>
          </div>
          <MagneticButton
            variant="glass"
            size="sm"
            onClick={() => {
              sfx.tick();
              setPaused((p) => !p);
            }}
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            {paused ? 'RESUME' : 'PAUSE'}
          </MagneticButton>
          <MagneticButton
            variant="primary"
            size="sm"
            onClick={() => {
              sfx.killSwitch();
              onTakeOver();
            }}
          >
            <Hand className="w-3 h-3" />
            TAKE OVER
          </MagneticButton>
        </motion.div>
      </div>

      {/* Simulated Real Desktop Workspace */}
      <div className="absolute inset-0 grid grid-cols-1 md:grid-cols-2 gap-5 p-6 pt-20 pb-20">
        {/* Left: Code Editor Window */}
        <div
          className={`relative rounded-xl border bg-[#0E131B]/95 overflow-hidden shadow-2xl transition-all duration-300 ${
            step.target === 'config' ? 'border-[rgba(var(--ultron-cyan-rgb),0.55)]' : 'border-white/10'
          }`}
        >
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.06] bg-white/[0.02]">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#28C840]/80" />
            </div>
            <span className="font-mono text-[10.5px] text-[#7F8B99]">ultron/vite.config.ts</span>
            <span className="w-8" />
          </div>

          <div className="p-4 font-mono text-[11.5px] leading-[1.85] text-[#98A4B3] overflow-hidden">
            {[
              { n: 1, t: "import { defineConfig } from 'vite';", c: 'text-[#81A1C1]' },
              { n: 2, t: "import react from '@vitejs/plugin-react';", c: 'text-[#81A1C1]' },
              { n: 3, t: '', c: '' },
              { n: 4, t: 'export default defineConfig({', c: 'text-[#E5E9F0]' },
              { n: 5, t: '  plugins: [react()],', c: 'text-[#A3BE8C]' },
              {
                n: 6,
                t: "  base: './', // local Electron bundle",
                c: 'text-[rgb(var(--ultron-accent-rgb))]',
                hl: step.target === 'config',
              },
              { n: 7, t: '  build: {', c: 'text-[#E5E9F0]' },
              { n: 8, t: "    outDir: 'dist',", c: 'text-[#A3BE8C]' },
              { n: 9, t: '    emptyOutDir: true,', c: 'text-[#A3BE8C]' },
              { n: 10, t: '  },', c: 'text-[#E5E9F0]' },
              { n: 11, t: '});', c: 'text-[#E5E9F0]' },
            ].map((line) => (
              <div
                key={line.n}
                className={`flex gap-4 px-2 rounded transition-colors ${
                  line.hl
                    ? 'bg-[rgba(var(--ultron-accent-rgb),0.12)] border border-[rgba(var(--ultron-accent-rgb),0.35)]'
                    : ''
                }`}
              >
                <span className="w-4 text-right text-[#475569] tabular-nums">{line.n}</span>
                <span className={line.c}>{line.t}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Cloud Deployment Browser Window */}
        <div className="relative rounded-xl border border-white/10 bg-[#0E131B]/95 overflow-hidden shadow-2xl flex flex-col">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.06] bg-white/[0.02]">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#28C840]/80" />
            </div>
            <span className="font-mono text-[10.5px] text-[#7F8B99] px-3 py-0.5 rounded bg-black/30 border border-white/[0.06]">
              local.ultron/deployments
            </span>
            <span className="w-8" />
          </div>

          <div className="flex-1 flex min-h-0">
            <div className="hidden sm:flex w-36 flex-col gap-1 p-3 border-r border-white/[0.06] bg-black/15 text-[11px] text-[#7F8B99]">
              <span className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-white/[0.06] text-[#F4F6F9]">
                <Cloud className="w-3.5 h-3.5 text-[rgb(var(--ultron-cyan-rgb))]" />
                Build Metrics
              </span>
              <span className="flex items-center gap-2 px-2 py-1.5">
                <Activity className="w-3.5 h-3.5" />
                Latency
              </span>
              <span className="flex items-center gap-2 px-2 py-1.5">
                <Layers className="w-3.5 h-3.5" />
                Artifacts
              </span>
              <span className="flex items-center gap-2 px-2 py-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                Voice Safe
              </span>
            </div>

            <div className="flex-1 p-5 flex flex-col justify-between relative">
              <div>
                <h3 className="font-[family-name:var(--font-display)] text-[18px] font-semibold text-[#F4F6F9]">
                  Cloud Deployments
                </h3>
                <p className="text-[11.5px] text-[#7F8B99] mt-0.5">
                  Release v2.4 passed checks • Direct voice pilot ready
                </p>

                <div
                  className={`mt-4 h-24 rounded-xl border p-3 flex items-end gap-1.5 transition-colors ${
                    step.target === 'metrics'
                      ? 'border-[rgba(var(--ultron-cyan-rgb),0.55)] bg-[rgba(var(--ultron-cyan-rgb),0.05)]'
                      : 'border-white/[0.08] bg-white/[0.02]'
                  }`}
                >
                  {[35, 42, 38, 56, 48, 65, 62, 74, 68, 86, 80, 92].map((h, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-t transition-colors duration-300"
                      style={{
                        height: `${h}%`,
                        background:
                          i > 8
                            ? `rgba(${pal.primaryRgb.join(',')}, 0.78)`
                            : `rgba(${pal.secondaryRgb.join(',')}, 0.36)`,
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="relative self-end mt-4">
                <AnimatePresence>
                  {(step.target === 'publish' || step.target === 'metrics') && (
                    <motion.div
                      initial={{ opacity: 0, scale: 1.12 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      className="pointer-events-none absolute -inset-2.5 animate-reticle"
                    >
                      <span className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-[rgb(var(--ultron-accent-rgb))]" />
                      <span className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-[rgb(var(--ultron-accent-rgb))]" />
                      <span className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-[rgb(var(--ultron-accent-rgb))]" />
                      <span className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-[rgb(var(--ultron-accent-rgb))]" />
                    </motion.div>
                  )}
                </AnimatePresence>

                <MagneticButton variant="primary" size="md" onClick={onTriggerVoiceAsk}>
                  Publish Build
                </MagneticButton>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic Theme-Colored Curved Leader Line */}
      <svg className="pointer-events-none absolute inset-0 w-full h-full z-20" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="ultronLeaderGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={pal.primaryHex} stopOpacity="0.9" />
            <stop offset="100%" stopColor={pal.secondaryHex} stopOpacity="0.7" />
          </linearGradient>
        </defs>
        <path
          d={step.target === 'config' ? 'M 38 40 Q 48 40 53 45' : 'M 71 50 Q 82 50 82 65'}
          fill="none"
          stroke="url(#ultronLeaderGrad)"
          strokeWidth="0.22"
          strokeDasharray="1.2 0.8"
          opacity="0.9"
        />
      </svg>

      {/* Callout Tooltip Card */}
      <motion.div
        key={step.id}
        initial={{ opacity: 0, y: 10, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="glass-pill absolute z-20 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 border border-[rgba(var(--ultron-accent-rgb),0.45)] cursor-pointer"
        style={{
          left: step.target === 'config' ? '49%' : '54%',
          top: step.target === 'config' ? '40%' : '45%',
        }}
        onClick={() => {
          sfx.tick();
          setStepIdx((prev) => (prev + 1) % DEMO_STEPS.length);
        }}
      >
        <span className="font-mono text-[12px] font-semibold text-[rgb(var(--ultron-accent-rgb))] mt-0.5">
          {step.badge}
        </span>
        <div>
          <p className="text-[13px] font-semibold text-[#F4F6F9] leading-tight">{step.title}</p>
          <p className="text-[10.5px] text-[#8E9BA8] flex items-center gap-1 mt-0.5">
            <CheckCircle2 className="w-3 h-3 text-[rgb(var(--ultron-accent-rgb))]" />
            {step.sub}
          </p>
        </div>
      </motion.div>

      {/* Theme-Aware AI Ghost Cursor */}
      <motion.div
        animate={{ left: `${step.cursorPos.x}%`, top: `${step.cursorPos.y}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 22 }}
        className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
      >
        {clickPulse && (
          <motion.span
            initial={{ scale: 0.4, opacity: 0.9 }}
            animate={{ scale: 2.4, opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="absolute inset-0 -m-3 rounded-full border"
            style={{ borderColor: pal.primaryHex }}
          />
        )}
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          style={{ filter: `drop-shadow(0 0 12px ${pal.secondaryHex})` }}
        >
          <path
            d="M4 3 L20 11 L13 13 L10 20 Z"
            fill={`rgba(${pal.secondaryRgb.join(',')}, 0.25)`}
            stroke={pal.primaryHex}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      </motion.div>

      {/* Bottom: Zero-Click Voice Confirm Strip OR Step Switcher + Context Badge */}
      <div className="absolute bottom-3 inset-x-4 z-30 flex items-center justify-between gap-3">
        {voiceConfirmPrompt ? (
          <VoiceConfirmBar
            promptText={voiceConfirmPrompt}
            heardText={heardTranscript}
            speaking={speaking}
            listening={isListening}
            onSimulateSpoken={onResolveVoiceConfirm}
          />
        ) : (
          <>
            <div className="flex items-center gap-1.5">
              {DEMO_STEPS.map((s, i) => (
                <button
                  key={s.id}
                  onClick={() => {
                    sfx.tick();
                    setStepIdx(i);
                  }}
                  className={`px-2.5 py-1 rounded-full font-mono text-[10px] border cursor-pointer transition-colors ${
                    i === stepIdx
                      ? 'border-[rgba(var(--ultron-accent-rgb),0.55)] bg-[rgba(var(--ultron-accent-rgb),0.18)] text-[#F4F6F9]'
                      : 'border-white/10 bg-black/50 text-[#7F8B99] hover:text-[#CBD5E1]'
                  }`}
                >
                  {s.badge}
                </button>
              ))}
            </div>

            <div className="glass-pill rounded-xl px-3 py-1.5 text-right">
              <p className="font-mono text-[9.5px] tracking-[0.12em] text-[#D7DFE8]">
                WATCHING: Browser + Editor • {pal.name.toUpperCase()}
              </p>
              <p className="font-mono text-[9px] text-[#7F8B99]">
                Click “Publish Build” to trigger Voice Confirm • ESC to interrupt
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
