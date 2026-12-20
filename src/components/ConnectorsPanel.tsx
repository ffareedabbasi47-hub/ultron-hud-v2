import React, { useEffect, useState } from 'react';
import { Check, Plug, RefreshCw, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { CONNECTOR_CATALOG, type ConnectorMeta, type ConnectorStateItem } from '../lib/connectors';
import { sfx } from '../lib/sfx';

const CATEGORIES = [
  'All',
  'Native Desktop',
  'Google Workspace',
  'Productivity',
  'Developer',
  'Messaging',
  'Live Data',
  'Automation',
] as const;

export const ConnectorsPanel: React.FC = () => {
  const [category, setCategory] = useState<string>('All');
  const [states, setStates] = useState<Record<string, ConnectorStateItem>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [flashMsg, setFlashMsg] = useState<string>('');

  const load = async () => {
    if (!window.ultronNative?.connectorsList) return;
    try {
      const map = await window.ultronNative.connectorsList();
      setStates(map || {});
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const showFlash = (msg: string) => {
    setFlashMsg(msg);
    window.setTimeout(() => setFlashMsg((c) => (c === msg ? '' : c)), 3200);
  };

  const openEditor = (meta: ConnectorMeta) => {
    sfx.tick();
    if (editingId === meta.id) {
      setEditingId(null);
      return;
    }
    const init: Record<string, string> = {};
    meta.fields.forEach((f) => { init[f.key] = ''; });
    setDrafts(init);
    setEditingId(meta.id);
  };

  const handleSaveAndTest = async (meta: ConnectorMeta) => {
    if (!window.ultronNative?.connectorSave || !window.ultronNative?.connectorTest) return;
    setTestingId(meta.id);
    try {
      const hasAny = Object.values(drafts).some((v) => v.trim());
      if (hasAny) {
        await window.ultronNative.connectorSave(meta.id, drafts);
      }
      const res = await window.ultronNative.connectorTest(meta.id);
      await load();
      if (res.ok) {
        sfx.approve();
        setEditingId(null);
        showFlash(`${meta.name}: ${res.message}`);
      } else {
        sfx.killSwitch();
        showFlash(`${meta.name}: ${res.message}`);
      }
    } finally {
      setTestingId(null);
    }
  };

  const handleToggle = async (id: string, enabled: boolean) => {
    sfx.tick();
    await window.ultronNative?.connectorToggle?.(id, enabled);
    await load();
  };

  const handleDisconnect = async (meta: ConnectorMeta) => {
    sfx.tick();
    await window.ultronNative?.connectorDisconnect?.(meta.id);
    if (editingId === meta.id) setEditingId(null);
    await load();
    showFlash(`${meta.name} disconnected.`);
  };

  const items = CONNECTOR_CATALOG.filter((c) => category === 'All' || c.category === category);
  const connectedCount =
    CONNECTOR_CATALOG.filter((c) => c.builtIn).length +
    Object.values(states).filter((s) => s.configured && s.enabled).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border border-white/[0.08] bg-white/[0.025]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[rgba(var(--ultron-accent-rgb),0.16)] border border-[rgba(var(--ultron-accent-rgb),0.38)] text-[rgb(var(--ultron-accent-rgb))]">
            <Plug className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[13px] font-semibold text-[#F4F6F9]">
              Connected Apps Hub <span className="ml-2 text-[11px] font-mono text-emerald-400">{connectedCount} Active</span>
            </div>
            <div className="text-[11px] text-[#8B97A5] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              All tokens are encrypted locally in Windows OS safeStorage vault — zero cloud proxy.
            </div>
          </div>
        </div>
        {flashMsg && (
          <div className="px-3 py-1 rounded-full text-[11px] font-mono bg-white/[0.06] border border-white/[0.12] text-[#E2E8F0]">
            {flashMsg}
          </div>
        )}
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => { sfx.tick(); setCategory(cat); }}
            className={`px-3 py-1 rounded-full text-[11px] font-mono border cursor-pointer transition-colors ${
              category === cat
                ? 'border-[rgba(var(--ultron-accent-rgb),0.6)] bg-[rgba(var(--ultron-accent-rgb),0.18)] text-[#F4F6F9]'
                : 'border-white/[0.08] bg-white/[0.02] text-[#8B97A5] hover:text-[#E2E8F0]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Connector Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {items.map((meta) => {
          const st = states[meta.id];
          const isEditing = editingId === meta.id;
          const isBuiltIn = Boolean(meta.builtIn);
          const isConnected = isBuiltIn || (st?.configured && st?.enabled && st?.lastTestedOk !== false);
          const isError = !isBuiltIn && st?.configured && st?.lastTestedOk === false;

          return (
            <div
              key={meta.id}
              className={`rounded-2xl border p-3.5 transition-colors ${
                isConnected
                  ? 'border-emerald-400/25 bg-emerald-400/[0.03]'
                  : isError
                  ? 'border-rose-400/30 bg-rose-400/[0.04]'
                  : 'border-white/[0.08] bg-white/[0.025]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-semibold text-[#F4F6F9]">{meta.name}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9px] font-mono uppercase tracking-wider ${
                        isBuiltIn
                          ? 'bg-emerald-400/15 text-emerald-300'
                          : isConnected
                          ? 'bg-emerald-400/15 text-emerald-300'
                          : isError
                          ? 'bg-rose-400/15 text-rose-300'
                          : 'bg-white/[0.06] text-[#8B97A5]'
                      }`}
                    >
                      {isBuiltIn ? 'BUILT-IN' : isConnected ? 'CONNECTED' : isError ? 'ERROR' : st?.configured ? 'SAVED' : 'NOT SET'}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[#8B97A5] mt-0.5">{meta.description}</div>
                  {st?.statusMessage && (
                    <div className={`text-[10px] font-mono mt-1 flex items-center gap-1 ${st.lastTestedOk ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {st.lastTestedOk ? <Check className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      <span className="truncate">{st.statusMessage}</span>
                    </div>
                  )}
                </div>

                {!isBuiltIn && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {st?.configured && (
                      <button
                        onClick={() => handleToggle(meta.id, !st.enabled)}
                        className={`px-2 py-1 rounded-full text-[9.5px] font-mono border cursor-pointer ${
                          st.enabled
                            ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-200'
                            : 'border-white/15 bg-white/5 text-[#8B97A5]'
                        }`}
                      >
                        {st.enabled ? 'ON' : 'OFF'}
                      </button>
                    )}
                    <button
                      onClick={() => openEditor(meta)}
                      className="px-2.5 py-1 rounded-full text-[10px] font-mono border border-white/15 bg-white/[0.05] text-[#E2E8F0] hover:bg-white/[0.12] cursor-pointer"
                    >
                      {isEditing ? 'Close' : st?.configured ? 'Edit' : 'Connect'}
                    </button>
                  </div>
                )}
              </div>

              {!isBuiltIn && isEditing && (
                <div className="mt-3 pt-3 border-t border-white/[0.07] space-y-2.5">
                  {meta.setupHint && (
                    <div className="text-[10px] text-[#9FB0C2] font-mono">{meta.setupHint}</div>
                  )}
                  {meta.fields.map((f) => (
                    <div key={f.key}>
                      <label className="block text-[10px] font-mono text-[#8B97A5] mb-1">
                        {f.label}
                        {st?.maskedFields?.[f.key] ? (
                          <span className="ml-2 text-emerald-300">({st.maskedFields[f.key]})</span>
                        ) : null}
                      </label>
                      <input
                        type={f.secret ? 'password' : 'text'}
                        value={drafts[f.key] || ''}
                        onChange={(e) => setDrafts((d) => ({ ...d, [f.key]: e.target.value }))}
                        placeholder={f.placeholder}
                        className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/[0.12] text-[11.5px] text-[#F4F6F9] font-mono focus:outline-none focus:border-[rgba(var(--ultron-accent-rgb),0.6)]"
                      />
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      onClick={() => handleSaveAndTest(meta)}
                      disabled={testingId === meta.id}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[rgb(var(--ultron-accent-rgb))] text-white cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testingId === meta.id ? 'animate-spin' : ''}`} />
                      <span>{testingId === meta.id ? 'Testing…' : 'Save & Test'}</span>
                    </button>
                    {st?.configured && (
                      <button
                        onClick={() => handleDisconnect(meta)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10.5px] font-mono text-rose-300 border border-rose-400/30 hover:bg-rose-400/10 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Disconnect</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
