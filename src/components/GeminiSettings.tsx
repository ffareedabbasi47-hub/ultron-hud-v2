import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Eye,
  EyeOff,
  Copy,
  Check,
  Lock,
  Mic,
  Monitor,
  MousePointerClick,
  ArrowRight,
  Cpu,
  Volume2,
  Pin,
  RefreshCw,
  Plug,
  Sparkles,
} from 'lucide-react';
import { ConnectorsPanel } from './ConnectorsPanel';
import type { GeminiSettings, LiveModelInfo } from '../types/ultron';
import { FALLBACK_MODELS } from '../lib/scenarios';
import { THEME_LIST } from '../lib/themes';
import { maskApiKey } from '../lib/keyVault';
import { listMicrophones, type MicDeviceInfo } from '../lib/liveEngine';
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
  const [draftKey, setDraftKey] = useState(apiKey);
  const [reveal, setReveal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mics, setMics] = useState<MicDeviceInfo[]>([]);
  const [tab, setTab] = useState<'core' | 'connectors'>('core');

  const refreshMics = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      // still try enumerate
    }
    setMics(await listMicrophones());
  };

  useEffect(() => {
    listMicrophones().then(setMics);
  }, []);

  const handleCopy = () => {
    if (!draftKey) return;
    navigator.clipboard?.writeText(draftKey).catch(() => {});
    setCopied(true);
    sfx.tick();
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
      <div className="max-w-[880px] mx-auto flex flex-col gap-4">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#7F8B99] uppercase">
              Local Engine • Zero Proxy
            </p>
            <h1 className="font-[family-name:var(--font-display)] text-[22px] font-semibold text-[#F4F6F9] mt-0.5">
              ULTRON Settings
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                sfx.tick();
                const res = await window.ultronNative?.checkForUpdates?.() as { message?: string } | null;
                if (res?.message) window.alert(res.message);
              }}
              className="px-3 py-1.5 rounded-full text-[11px] font-mono border border-white/15 bg-white/[0.05] text-[#CBD5E1] hover:bg-white/[0.12] flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Check Updates</span>
            </button>
            <MagneticButton
              variant="primary"
              size="sm"
              onClick={() => {
                onSaveKey(draftKey);
                onSaveAndRelaunch();
              }}
            >
              Save &amp; Back to HUD
              <ArrowRight className="w-3.5 h-3.5" />
            </MagneticButton>
          </div>
        </div>

        {/* Settings Sub-Navigation */}
        <div className="flex items-center gap-1.5 p-1 rounded-full bg-white/[0.03] border border-white/[0.08] w-fit">
          {[
            { id: 'core' as const, label: 'Core, Voice & Themes', icon: Sparkles },
            { id: 'connectors' as const, label: 'Connectors', icon: Plug },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => { sfx.tick(); setTab(t.id); }}
                className={`px-3.5 py-1.5 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[rgba(var(--ultron-accent-rgb),0.2)] border border-[rgba(var(--ultron-accent-rgb),0.55)] text-[#F4F6F9]'
                    : 'border border-transparent text-[#8B97A5] hover:text-[#F4F6F9]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'connectors' ? (
          <ConnectorsPanel />
        ) : (
        <>

        <div className="glass-panel rounded-2xl px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 shrink-0 text-[rgb(var(--ultron-accent-rgb))]" />
            <div>
              <p className="text-sm font-semibold text-white">Gaalibaaz</p>
              <p className="text-xs text-slate-300">Auto-mix gaaliyaan, desi taane, jokes &amp; fictional crush jokes in chat and live voice.</p>
              <p className="text-xs text-slate-400">Current style · {{mixed: 'Full mix', off: 'Plain', roast: 'Roast only', gaali: 'Gaali only'}[settings.banterTone]}</p>
            </div>
          </div>
          <ToggleSwitch label="Gaalibaaz" checked={settings.banterTone === 'mixed'}
            onChange={on => onUpdateSettings({banterTone: on ? 'mixed' : 'off'})} />
        </div>

        <div className="glass-panel rounded-2xl px-4 py-3 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-white">Gemini voice · Charon</p>
            <p className="text-xs text-slate-300">Send chat replies and reminder text to Gemini for online read-aloud. Live calls use the same voice.</p>
          </div>
          <ToggleSwitch label="Online read-aloud" checked={settings.voiceReplyTts}
            onChange={voiceReplyTts => onUpdateSettings({ voiceReplyTts })} />
        </div>

        <div className="glass-panel rounded-2xl px-4 py-3 grid gap-4 md:grid-cols-2">
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-sm text-white">Soft voice boost</p>
              <p className="text-xs text-slate-300">Boost quiet speech. Turn off in noisy rooms for noise suppression.</p></div>
            <ToggleSwitch label="Soft voice boost" checked={settings.softVoice} onChange={softVoice => onUpdateSettings({softVoice})} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-sm text-white">Fast replies</p>
              <p className="text-xs text-slate-300">Shorter pause before replying. Turn off for longer pauses. Applies next call.</p></div>
            <ToggleSwitch label="Fast replies (pause 0.95s on / 1.5s off)" checked={settings.fastReply} onChange={fastReply => onUpdateSettings({fastReply})} />
          </div>
        </div>

        {/* Status Bar */}
        <div className="glass-panel rounded-2xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                apiConnected ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]' : 'bg-amber-400'
              }`}
            />
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold text-[#F4F6F9] truncate">{statusMessage}</p>
              <p className="font-mono text-[9.5px] text-[#7F8B99]">
                VAULT: {encrypted ? 'OS KEYCHAIN ENCRYPTED' : keySource.toUpperCase()}
                {latencyMs > 0 ? ` • ${latencyMs}ms` : ''}
              </p>
            </div>
          </div>
          <MagneticButton
            variant="glass"
            size="sm"
            disabled={testing}
            onClick={() => {
              onSaveKey(draftKey);
              onTestConnection(draftKey);
            }}
            className="font-mono"
          >
            {testing ? 'TESTING…' : 'TEST & FETCH MODELS'}
          </MagneticButton>
        </div>

        {/* API Key + Live Models + Mic Device */}
        <div className="glass-panel rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label htmlFor="gemini-key-input" className="block font-mono text-[10px] tracking-[0.14em] text-[#8E9BA8] uppercase mb-1.5">
              Gemini API Key
            </label>
            <div className="flex items-center gap-2 rounded-xl bg-black/45 border border-white/12 px-3 py-2 focus-within:border-[rgba(var(--ultron-accent-rgb),0.55)]">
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
              <button onClick={() => setReveal((r) => !r)} className="p-1 text-[#7F8B99] hover:text-[#F4F6F9] cursor-pointer" aria-label="Toggle reveal">
                {reveal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <button onClick={handleCopy} className="p-1 text-[#7F8B99] hover:text-[#F4F6F9] cursor-pointer" aria-label="Copy key">
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <p className="flex items-center gap-1.5 text-[10px] text-[#7F8B99] mt-1.5">
              <Lock className="w-3 h-3 text-[rgb(var(--ultron-accent-rgb))]" />
              Stored only on this PC. Connects directly to Google Generative Language API.
            </p>
          </div>

          <div>
            <label htmlFor="live-model-select" className="block font-mono text-[10px] tracking-[0.14em] text-[#8E9BA8] uppercase mb-1.5">
              Live Voice Model (WebSocket)
            </label>
            <div className="relative">
              <select
                id="live-model-select"
                value={settings.liveModel}
                onChange={(e) => onUpdateSettings({ liveModel: e.target.value })}
                className="w-full appearance-none rounded-xl bg-black/45 border border-white/12 px-3 py-2.5 text-[12px] text-[#F4F6F9] focus:outline-none focus:border-[rgba(var(--ultron-accent-rgb),0.55)] cursor-pointer"
              >
                {(bidiModels.length ? bidiModels : [{ id: settings.liveModel || 'gemini-live-1', displayName: settings.liveModel || 'gemini-live-1' }]).map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#0D1117]">
                    {m.displayName} ({m.id})
                  </option>
                ))}
              </select>
              <Mic className="pointer-events-none w-3.5 h-3.5 text-[rgb(var(--ultron-cyan-rgb))] absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div>
            <label htmlFor="text-model-select" className="block font-mono text-[10px] tracking-[0.14em] text-[#8E9BA8] uppercase mb-1.5">
              Reasoning / Fallback Model
            </label>
            <div className="relative">
              <select
                id="text-model-select"
                value={settings.model}
                onChange={(e) => onUpdateSettings({ model: e.target.value })}
                className="w-full appearance-none rounded-xl bg-black/45 border border-white/12 px-3 py-2.5 text-[12px] text-[#F4F6F9] focus:outline-none focus:border-[rgba(var(--ultron-accent-rgb),0.55)] cursor-pointer"
              >
                {(liveModels.length ? liveModels : FALLBACK_MODELS).map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#0D1117]">
                    {m.displayName} ({m.id})
                  </option>
                ))}
              </select>
              <Cpu className="pointer-events-none w-3.5 h-3.5 text-[rgb(var(--ultron-accent-rgb))] absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* Microphone Device Picker (critical fix so Windows always uses the right mic!) */}
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="mic-select" className="font-mono text-[10px] tracking-[0.14em] text-[#8E9BA8] uppercase">
                Microphone Input Device
              </label>
              <button
                type="button"
                onClick={refreshMics}
                className="inline-flex items-center gap-1 font-mono text-[9.5px] text-[rgb(var(--ultron-cyan-rgb))] hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Detect Mics
              </button>
            </div>
            <select
              id="mic-select"
              value={settings.micDeviceId}
              onChange={(e) => onUpdateSettings({ micDeviceId: e.target.value })}
              className="w-full rounded-xl bg-black/45 border border-white/12 px-3 py-2.5 text-[12px] text-[#F4F6F9] focus:outline-none focus:border-[rgba(var(--ultron-accent-rgb),0.55)] cursor-pointer"
            >
              <option value="" className="bg-[#0D1117]">Windows Default Microphone</option>
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId} className="bg-[#0D1117]">
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 3 OpenUltron Models Selector */}
        <div className="glass-panel rounded-2xl p-4">
          <p className="font-mono text-[10px] tracking-[0.16em] text-[#8E9BA8] uppercase mb-2.5">
            OpenUltron Core Model (All 3 Included Offline)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              { id: 'orb' as const, name: 'Neural Orb (v3 WebGL2)', desc: '100k-grain dust cloud + 230 firing neurons + tool rings' },
              { id: 'sphere' as const, name: 'Classic Sphere', desc: 'Lightweight glowing neural filaments + sparks' },
              { id: 'humanoid' as const, name: '3D Humanoid (Sentinel)', desc: '90k-particle holographic bust + bloom + lightning' },
            ].map((m) => {
              const active = settings.avatarMode === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => {
                    sfx.tick();
                    onUpdateSettings({ avatarMode: m.id });
                  }}
                  className={`rounded-xl p-3 border text-left cursor-pointer transition-all ${
                    active
                      ? 'bg-[rgba(var(--ultron-accent-rgb),0.14)] border-[rgba(var(--ultron-accent-rgb),0.6)]'
                      : 'bg-white/[0.025] border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  <p className="text-[12.5px] font-semibold text-[#F4F6F9]">{m.name}</p>
                  <p className="text-[10px] text-[#8B97A5] mt-1 leading-snug">{m.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 7 Official OpenUltron Themes */}
        <div className="glass-panel rounded-2xl p-4">
          <p className="font-mono text-[10px] tracking-[0.16em] text-[#8E9BA8] uppercase mb-2.5">
            OpenUltron Themes (All 7 Live Accents)
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {THEME_LIST.map((t) => {
              const active = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    sfx.tick();
                    onUpdateSettings({ theme: t.id });
                  }}
                  className={`rounded-xl p-2.5 border text-left cursor-pointer transition-all ${
                    active ? 'bg-white/[0.08] border-white/30' : 'bg-white/[0.025] border-white/[0.08] hover:border-white/18'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${t.primaryHex}, ${t.secondaryHex})`,
                        boxShadow: active ? `0 0 12px ${t.primaryHex}` : 'none',
                      }}
                    />
                    <span className="text-[11px] font-semibold text-[#F4F6F9]">{t.shortLabel}</span>
                  </div>
                  <p className="text-[9px] text-[#7F8B99] leading-tight">{t.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Core Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pb-2">
          {[
            { key: 'autoSkydive' as const, title: 'Auto-Skydive Overlay', desc: 'Project overlay on laptop tasks', icon: Monitor },
            { key: 'petEnabled' as const, title: 'Floating ULTRON Pet', desc: 'Draggable mini-model + live status below', icon: Sparkles },
            { key: 'liveScreenVision' as const, title: 'Stream Screen Live', desc: 'Send frames to Live Voice', icon: Monitor },
            { key: 'cursorControl' as const, title: 'Direct PC Execution', desc: 'No click confirmation popups', icon: MousePointerClick },
            { key: 'voiceInterrupt' as const, title: 'Voice Barge-In', desc: 'Interrupt mid-sentence', icon: Mic },
            { key: 'soundEffects' as const, title: 'Micro-SFX Pack', desc: 'Subtle tactile chimes', icon: Volume2 },
            { key: 'alwaysOnTop' as const, title: 'Always On Top', desc: 'Pin above other windows', icon: Pin },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.key} className="glass-card-subtle rounded-xl p-3.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5 text-[rgb(var(--ultron-accent-rgb))]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-[#F4F6F9] truncate">{card.title}</p>
                    <p className="text-[9.5px] text-[#7F8B99] truncate">{card.desc}</p>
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
        </>
        )}
      </div>
    </div>
  );
};
