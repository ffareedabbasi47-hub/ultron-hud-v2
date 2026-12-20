import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Eye,
  EyeOff,
  Copy,
  Check,
  Lock,
  Sparkles,
  Monitor,
  Mic,
  Shield,
  MousePointerClick,
  ArrowRight,
  Cpu,
  Keyboard,
  Volume2,
  Pin,
  Speech,
} from 'lucide-react';
import type { GeminiSettings, LiveModelInfo } from '../types/ultron';
import { FALLBACK_MODELS } from '../lib/scenarios';
import { THEME_LIST } from '../lib/themes';
import { maskApiKey } from '../lib/keyVault';
import { MagneticButton } from './MagneticButton';
import { sfx } from '../lib/sfx';

interface GeminiSettingsViewProps {
  apiKey: string;
  keySource: 'os-keychain' | 'local-storage';
  encrypted: boolean;
  apiConnected: boolean;
  latencyMs: number;
  statusMessage: string;
  testing: boolean;
  liveModels: LiveModelInfo[];
  bidiModels: LiveModelInfo[];
  settings: GeminiSettings;
  onSaveKey: (key: string) => void;
  onTestConnection: (key: string) => void;
  onUpdateSettings: (partial: Partial<GeminiSettings>) => void;
  onSaveAndRelaunch: () => void;
}

const SIDEBAR_SECTIONS = [
  { id: 'engine', label: 'Gemini Engine', icon: Sparkles },
  { id: 'appearance', label: 'Themes & Avatar', icon: Shield },
  { id: 'voice', label: 'Voice Pilot', icon: Mic },
  { id: 'vision', label: 'Vision & Screen', icon: Monitor },
  { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
];

const ToggleSwitch: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({
  checked,
  onChange,
  label,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => {
      sfx.tick();
      onChange(!checked);
    }}
    className={`relative w-11 h-6 rounded-full p-0.5 cursor-pointer transition-colors duration-200 shrink-0 ${
      checked
        ? 'bg-[rgb(var(--ultron-accent-rgb))] shadow-[0_0_16px_rgba(var(--ultron-accent-rgb),0.45)]'
        : 'bg-white/12'
    }`}
  >
    <motion.span
      layout
      transition={{ type: 'spring', stiffness: 520, damping: 32 }}
      className={`block w-5 h-5 rounded-full bg-white shadow-sm ${checked ? 'ml-auto' : ''}`}
    />
  </button>
);

export const GeminiSettingsView: React.FC<GeminiSettingsViewProps> = ({
  apiKey,
  keySource,
  encrypted,
  apiConnected,
  latencyMs,
  statusMessage,
  testing,
  liveModels,
  bidiModels,
  settings,
  onSaveKey,
  onTestConnection,
  onUpdateSettings,
  onSaveAndRelaunch,
}) => {
  const [section, setSection] = useState('engine');
  const [draftKey, setDraftKey] = useState(apiKey);
  const [reveal, setReveal] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!draftKey) return;
    navigator.clipboard?.writeText(draftKey).catch(() => {});
    setCopied(true);
    sfx.tick();
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[215px_1fr] overflow-hidden">
      {/* Left Sidebar */}
      <aside className="hidden md:flex flex-col justify-between p-4 border-r border-white/[0.07] bg-black/25">
        <div className="space-y-1">
          <p className="px-3 pb-2 font-mono text-[9.5px] tracking-[0.18em] text-[#6B7785] uppercase">
            Local Runtime v2.0
          </p>
          {SIDEBAR_SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  sfx.tick();
                  setSection(item.id);
                }}
                className={`relative w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[12.5px] font-medium cursor-pointer transition-colors ${
                  active
                    ? 'text-[#F4F6F9] bg-[rgba(var(--ultron-accent-rgb),0.12)] border border-[rgba(var(--ultron-accent-rgb),0.32)]'
                    : 'text-[#8B97A5] border border-transparent hover:text-[#E2E8F0] hover:bg-white/[0.04]'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[rgb(var(--ultron-accent-rgb))]" />
                )}
                <Icon className={`w-4 h-4 ${active ? 'text-[rgb(var(--ultron-accent-rgb))]' : ''}`} />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="glass-card-subtle rounded-xl p-3 font-mono text-[10px] text-[#7F8B99] space-y-1">
          <p className="text-[#CBD5E1] tracking-wider">SYSTEM METRICS</p>
          <p>MODE: DIRECT PC → API</p>
          <p>VAULT: {keySource === 'os-keychain' ? 'OS KEYCHAIN' : 'LOCAL STORAGE'}</p>
        </div>
      </aside>

      {/* Main Settings Content */}
      <div className="flex flex-col min-h-0 overflow-y-auto p-6">
        <div className="max-w-[850px] w-full mx-auto flex flex-col gap-4 flex-1">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#7F8B99] uppercase">
              Settings / Engine / Multi-Color Theme
            </p>
            <h1 className="font-[family-name:var(--font-display)] text-[22px] font-semibold tracking-tight text-[#F4F6F9] mt-1">
              GEMINI ENGINE &amp; LOCAL CONTROL
            </h1>
          </div>

          {/* Runtime Health Hero Bar */}
          <div className="glass-panel rounded-2xl px-4 py-3.5 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <span
                className={`w-3 h-3 rounded-full ${
                  apiConnected
                    ? 'bg-[rgb(var(--ultron-cyan-rgb))] shadow-[0_0_12px_rgba(var(--ultron-cyan-rgb),0.9)]'
                    : 'bg-[rgb(var(--ultron-accent-rgb))] shadow-[0_0_10px_rgba(var(--ultron-accent-rgb),0.7)]'
                }`}
              />
              <div>
                <p className="font-mono text-[11px] font-semibold tracking-[0.12em] text-[#F4F6F9]">
                  {apiConnected ? 'LOCAL RUNTIME ACTIVE • DIRECT LINK' : 'LOCAL RUNTIME READY • VOICE-FIRST'}
                </p>
                <p className="text-[11px] text-[#7F8B99] mt-0.5">{statusMessage}</p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="hidden sm:flex items-center gap-2">
                <svg width="70" height="22" viewBox="0 0 70 22" fill="none">
                  <path
                    d="M2 18 L14 14 L24 16 L36 7 L48 11 L58 6 L68 9"
                    stroke="rgb(var(--ultron-cyan-rgb))"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="font-mono text-[10.5px] text-[#94A3B8] tabular-nums">
                  {latencyMs} ms
                </span>
              </div>
              <MagneticButton
                variant="glass"
                size="sm"
                disabled={testing}
                onClick={() => {
                  onSaveKey(draftKey);
                  onTestConnection(draftKey);
                }}
                className="font-mono tracking-wider"
              >
                {testing ? 'TESTING…' : 'TEST CONNECTION'}
              </MagneticButton>
            </div>
          </div>

          {/* Multi-Color Theme Selector Card */}
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="font-mono text-[10px] tracking-[0.16em] text-[#8E9BA8] uppercase">
                Multi-Color Theme Engine (5 Stark-Grade Presets)
              </span>
              <span className="font-mono text-[9.5px] text-[rgb(var(--ultron-accent-rgb))]">
                Say “Emerald theme” / “Crimson mode”
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {THEME_LIST.map((t) => {
                const active = settings.theme === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      sfx.tick();
                      onUpdateSettings({ theme: t.id });
                    }}
                    className={`rounded-xl p-2.5 border text-left cursor-pointer transition-all duration-200 hover:-translate-y-0.5 ${
                      active
                        ? 'bg-white/[0.08] border-white/28 shadow-[0_0_22px_rgba(0,0,0,0.45)]'
                        : 'bg-white/[0.025] border-white/[0.08] hover:border-white/18'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span
                        className="w-5 h-5 rounded-full border border-white/20 shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${t.primaryHex}, ${t.secondaryHex})`,
                          boxShadow: active ? `0 0 12px ${t.primaryHex}` : 'none',
                        }}
                      />
                      <span className="text-[11.5px] font-semibold text-[#F4F6F9] truncate">{t.shortLabel}</span>
                    </div>
                    <p className="text-[9.5px] text-[#7F8B99] leading-tight line-clamp-2">{t.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* API Key + Model Selector */}
          <div className="glass-panel rounded-2xl p-5 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4">
            <div>
              <label
                htmlFor="gemini-key-input"
                className="block font-mono text-[10px] tracking-[0.14em] text-[#8E9BA8] uppercase mb-2"
              >
                Gemini API Key
              </label>
              <div className="flex items-center gap-2 rounded-xl bg-black/40 border border-white/12 px-3 py-2 focus-within:border-[rgba(var(--ultron-accent-rgb),0.55)] transition-colors">
                <input
                  id="gemini-key-input"
                  type={reveal ? 'text' : 'password'}
                  value={reveal ? draftKey : draftKey ? maskApiKey(draftKey) : ''}
                  onChange={(e) => {
                    if (!reveal && draftKey && e.target.value.includes('•')) return;
                    setDraftKey(e.target.value);
                  }}
                  onFocus={() => setReveal(true)}
                  placeholder="Paste AIza... key here"
                  className="flex-1 min-w-0 bg-transparent font-mono text-[12px] text-[#F4F6F9] placeholder:text-[#5B6775] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    sfx.tick();
                    setReveal((r) => !r);
                  }}
                  className="p-1 text-[#7F8B99] hover:text-[#F4F6F9] cursor-pointer"
                  aria-label="Toggle key visibility"
                >
                  {reveal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="p-1 text-[#7F8B99] hover:text-[#F4F6F9] cursor-pointer"
                  aria-label="Copy key"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="flex items-center gap-1.5 text-[10.5px] text-[#7F8B99] mt-2">
                <Lock className="w-3 h-3 text-[rgb(var(--ultron-accent-rgb))]" />
                {encrypted ? 'Stored locally • OS Keychain encrypted' : 'Stored locally on this PC only • Zero proxy'}
              </p>
            </div>

            <div>
              <label
                htmlFor="gemini-model-select"
                className="block font-mono text-[10px] tracking-[0.14em] text-[#8E9BA8] uppercase mb-2"
              >
                Model Selector
              </label>
              <div className="relative">
                <select
                  id="gemini-model-select"
                  value={settings.model}
                  onChange={(e) => {
                    sfx.tick();
                    onUpdateSettings({ model: e.target.value });
                  }}
                  className="w-full appearance-none rounded-xl bg-black/40 border border-white/12 px-3 py-2.5 text-[12.5px] text-[#F4F6F9] focus:outline-none focus:border-[rgba(var(--ultron-accent-rgb),0.55)] cursor-pointer"
                >
                  {(liveModels.length ? liveModels : FALLBACK_MODELS).map((m) => (
                    <option key={m.id} value={m.id} className="bg-[#0D1117] text-[#F4F6F9]">
                      {m.displayName} ({m.id})
                    </option>
                  ))}
                </select>
                <Cpu className="pointer-events-none w-4 h-4 text-[rgb(var(--ultron-cyan-rgb))] absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
              <p className="text-[10.5px] text-[#7F8B99] mt-2">
                {bidiModels.length
                  ? `Live Voice: ${settings.liveModel || bidiModels[0].id} (${bidiModels.length} real-time WS)`
                  : liveModels.length
                  ? `${liveModels.length} text/vision models loaded (auto-fallback active).`
                  : 'Click Test Connection to fetch all live models on your API key.'}
              </p>
            </div>
          </div>

          {/* Capability Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              { key: 'autoSkydive' as const, title: 'Auto-Skydive Mode', desc: 'Auto overlay + mini pill on tasks', icon: Monitor },
              { key: 'liveScreenVision' as const, title: 'Live Screen Stream', desc: 'Stream desktop to Live Voice', icon: Monitor },
              { key: 'voiceInterrupt' as const, title: 'Voice Barge-In', desc: 'Interrupt mid-sentence', icon: Mic },
              { key: 'cursorControl' as const, title: 'Full PC Execution', desc: 'Direct zero-click tools', icon: MousePointerClick },
              { key: 'soundEffects' as const, title: 'Micro-SFX Pack', desc: 'Subtle J.A.R.V.I.S. chimes', icon: Volume2 },
              { key: 'alwaysOnTop' as const, title: 'Always On Top', desc: 'Pin above desktop apps', icon: Pin },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.key}
                  className="glass-card-subtle rounded-xl p-3.5 flex items-center justify-between gap-2.5 hover:border-white/15 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0">
                      <Icon className="w-3.5 h-3.5 text-[rgb(var(--ultron-accent-rgb))]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium text-[#F4F6F9] truncate">{card.title}</p>
                      <p className="text-[10px] text-[#7F8B99] truncate">{card.desc}</p>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={Boolean(settings[card.key])}
                    onChange={(v) => onUpdateSettings({ [card.key]: v } as Partial<GeminiSettings>)}
                    label={card.title}
                  />
                </div>
              );
            })}
          </div>

          {/* Shortcuts Quick Reference */}
          <div className="glass-card-subtle rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2.5 font-mono text-[10px]">
            {[
              { k: '“Hey Ultron”', v: 'Wake / command' },
              { k: 'Alt + Space', v: 'Summon window' },
              { k: 'Ctrl+Shift+G', v: 'GUIDE / ACT' },
              { k: 'Esc / “Stop”', v: 'Kill switch' },
            ].map((s) => (
              <div key={s.k} className="rounded-lg bg-black/25 border border-white/[0.06] px-2.5 py-2 flex items-center justify-between gap-2">
                <span className="text-[rgb(var(--ultron-accent-rgb))]">{s.k}</span>
                <span className="text-[#8B97A5] truncate">{s.v}</span>
              </div>
            ))}
          </div>

          {/* Footer Strip */}
          <div className="mt-auto pt-3 border-t border-white/[0.07] flex items-center justify-between gap-4 flex-wrap">
            <span className="flex items-center gap-2 text-[11.5px] text-[#8B97A5]">
              <Lock className="w-3.5 h-3.5 text-[#7F8B99]" />
              Privacy: Zero cloud proxy • Direct PC → Gemini API
            </span>
            <MagneticButton
              variant="primary"
              size="md"
              onClick={() => {
                onSaveKey(draftKey);
                onSaveAndRelaunch();
              }}
            >
              Save &amp; Relaunch Core
              <ArrowRight className="w-4 h-4" />
            </MagneticButton>
          </div>
        </div>
      </div>
    </div>
  );
};
