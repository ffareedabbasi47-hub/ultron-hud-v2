import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type {
  ActionStep,
  AppView,
  AvatarMode,
  ChatMessage,
  ControlMode,
  CoreState,
  GeminiSettings,
  LiveModelInfo,
  SystemTelemetry,
  ThemePreset,
} from './types/ultron';
import { TitleBar } from './components/TitleBar';
import { CommandDock } from './components/CommandDock';
import { CommandCenter } from './components/CommandCenter';
import { SkydiveOverlay } from './components/SkydiveOverlay';
import { GeminiSettingsView } from './components/GeminiSettings';
import { DesignSystem } from './components/DesignSystem';
import { MiniCompanion } from './components/MiniCompanion';
import { fetchLiveGeminiModels, runAutonomousUltron, testGeminiConnection } from './lib/gemini';
import { GeminiLiveEngine } from './lib/liveEngine';
import { GeminiVoiceRecorder } from './lib/audioRecorder';
import { loadGeminiKey, saveGeminiKey } from './lib/keyVault';
import { getThemePalette } from './lib/themes';
import { setSfxEnabled, sfx } from './lib/sfx';
import { parseVoiceControlAction, speakOutLoud, stopSpeaking } from './lib/voice';

const STATE_CYCLE: CoreState[] = ['idle', 'listening', 'watching', 'executing', 'approval'];

function nowStamp() {
  return new Date().toTimeString().slice(0, 8);
}

const DEFAULT_SETTINGS: GeminiSettings = {
  model: 'gemini-3.8-flash',
  liveModel: 'gemini-live-1',
  liveScreenVision: true,
  cursorControl: true,
  voiceInterrupt: true,
  handsFreeVoice: true,
  voiceReplyTts: true,
  autoSkydive: true,
  soundEffects: true,
  theme: 'crimson',
  avatarMode: 'humanoid',
  alwaysOnTop: false,
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('command');
  const [miniMode, setMiniMode] = useState(false);
  const [coreState, setCoreState] = useState<CoreState>('idle');
  const [mode, setMode] = useState<ControlMode>('act');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [overlayActive, setOverlayActive] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [steps, setSteps] = useState<ActionStep[]>([]);
  const [screenPreview, setScreenPreview] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [liveModels, setLiveModels] = useState<LiveModelInfo[]>([]);
  const [bidiModels, setBidiModels] = useState<LiveModelInfo[]>([]);

  const [settings, setSettings] = useState<GeminiSettings>(() => {
    try {
      const saved = window.localStorage.getItem('ultron.settings.v6');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [apiKey, setApiKey] = useState('');
  const [keySource, setKeySource] = useState<'os-keychain' | 'local-storage'>('local-storage');
  const [encrypted, setEncrypted] = useState(false);
  const [apiConnected, setApiConnected] = useState(false);
  const [latencyMs, setLatencyMs] = useState(0);
  const [statusMessage, setStatusMessage] = useState('Paste your Gemini API key to activate Live Voice & PC control.');
  const [testing, setTesting] = useState(false);

  // Real-time Gemini Live WebSocket state
  const [liveActive, setLiveActive] = useState(false);
  const [liveDetail, setLiveDetail] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  const liveEngineRef = useRef<GeminiLiveEngine | null>(null);
  const recorderRef = useRef<GeminiVoiceRecorder | null>(null);
  const abortAgentRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Load persisted key & auto-fetch REAL live + bidi models
  useEffect(() => {
    loadGeminiKey().then(async (res) => {
      setApiKey(res.key);
      setKeySource(res.source);
      setEncrypted(res.encrypted);
      if (res.key) {
        try {
          const { models, liveModels: wsModels } = await fetchLiveGeminiModels(res.key);
          setLiveModels(models);
          setBidiModels(wsModels);
          setSettings((prev) => ({
            ...prev,
            model: models.some((m) => m.id === prev.model) ? prev.model : models[0]?.id || prev.model,
            liveModel: wsModels.some((m) => m.id === prev.liveModel)
              ? prev.liveModel
              : wsModels[0]?.id || prev.liveModel,
          }));
          if (models.length || wsModels.length) {
            setApiConnected(true);
            setStatusMessage(
              wsModels.length
                ? `Live Voice ready (${wsModels[0].id}) • ${models.length} text models`
                : `${models.length} active Gemini models loaded`
            );
          }
        } catch (err) {
          setStatusMessage(err instanceof Error ? err.message : 'Key loaded. Click Test Connection.');
        }
      }
    });
    return () => {
      liveEngineRef.current?.disconnect();
    };
  }, []);

  // Poll real Windows hardware telemetry & active windows every 4s
  useEffect(() => {
    if (!window.ultronNative?.getTelemetry) return;
    let mounted = true;
    const poll = async () => {
      try {
        const data = await window.ultronNative!.getTelemetry!();
        if (mounted && data) setTelemetry(data);
      } catch {
        // ignore transient error
      }
    };
    poll();
    const id = window.setInterval(poll, 4000);
    return () => {
      mounted = false;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    setSfxEnabled(settings.soundEffects);
    window.ultronNative?.setAlwaysOnTop?.(settings.alwaysOnTop);
    try {
      window.localStorage.setItem('ultron.settings.v6', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const setMini = useCallback((nextMini: boolean) => {
    setMiniMode(nextMini);
    window.ultronNative?.setMiniMode?.(nextMini);
  }, []);

  const triggerAutoSkydive = useCallback(
    (statusLabel: string) => {
      if (!settingsRef.current.autoSkydive || !window.ultronNative?.isDesktop) return;
      const pal = getThemePalette(settingsRef.current.theme);
      setOverlayActive(true);
      window.ultronNative.updateOverlay({
        active: true,
        accent: pal.primaryHex,
        status: statusLabel,
      });
      setMini(true);
    },
    [setMini]
  );

  const speak = useCallback(
    (text: string) => {
      speakOutLoud(text, {
        enabled: settings.voiceReplyTts,
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false),
      });
    },
    [settings.voiceReplyTts]
  );

  const toggleDesktopOverlay = useCallback(async () => {
    const next = !overlayActive;
    setOverlayActive(next);
    const pal = getThemePalette(settings.theme);
    await window.ultronNative?.updateOverlay?.({
      active: next,
      accent: pal.primaryHex,
      status: next ? 'ULTRON SKYDIVE LIVE' : '',
    });
    sfx.tick();
  }, [overlayActive, settings.theme]);

  const handleCaptureFrame = useCallback(async () => {
    setCoreState('watching');
    if (window.ultronNative?.captureScreen) {
      const shot = await window.ultronNative.captureScreen({ hideSelf: true });
      if (shot) {
        setScreenPreview(shot);
        sfx.stepDone();
        setCoreState('idle');
        return shot;
      }
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      canvas.getContext('2d')?.drawImage(video, 0, 0, 1280, 720);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      setScreenPreview(dataUrl);
      track.stop();
      sfx.stepDone();
      setCoreState('idle');
      return dataUrl;
    } catch {
      setCoreState('idle');
      return null;
    }
  }, []);

  const handleKillSwitch = useCallback(() => {
    abortAgentRef.current = true;
    sfx.killSwitch();
    stopSpeaking();
    setSpeaking(false);
    liveEngineRef.current?.disconnect();
    liveEngineRef.current = null;
    setLiveActive(false);
    setLiveDetail('');
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setIsListening(false);
    setAudioLevel(0);
    setBusy(false);
    setOverlayActive(false);
    window.ultronNative?.updateOverlay?.({ active: false });
    setCoreState('idle');
  }, []);

  // ONE-CLICK REAL-TIME FULL-DUPLEX VOICE SESSION (Gemini Live WebSocket!)
  const toggleLiveVoice = useCallback(async () => {
    if (liveActive || liveEngineRef.current?.isActive) {
      liveEngineRef.current?.disconnect();
      liveEngineRef.current = null;
      setLiveActive(false);
      setIsListening(false);
      setSpeaking(false);
      setAudioLevel(0);
      setLiveDetail('');
      setCoreState('idle');
      sfx.listenStop();
      return;
    }

    if (!apiKey.trim()) {
      setActiveView('settings');
      setStatusMessage('Paste your Gemini API key first to start Live Voice.');
      return;
    }

    stopSpeaking();
    sfx.listenStart();
    const chosenLiveModel = bidiModels[0]?.id || settings.liveModel || 'gemini-live-1';

    const engine = new GeminiLiveEngine({
      onState: (st, detail) => {
        if (detail) setLiveDetail(detail);
        if (st === 'connecting') {
          setLiveActive(true);
          setCoreState('watching');
        } else if (st === 'listening') {
          setLiveActive(true);
          setIsListening(true);
          setSpeaking(false);
          setCoreState('listening');
        } else if (st === 'speaking') {
          setLiveActive(true);
          setSpeaking(true);
          setCoreState('executing');
        } else if (st === 'error') {
          setLiveActive(false);
          setIsListening(false);
          setSpeaking(false);
          setCoreState('idle');
        } else if (st === 'disconnected') {
          setLiveActive(false);
          setIsListening(false);
          setSpeaking(false);
          setCoreState('idle');
        }
      },
      onTranscript: (role, text) => {
        if (!text.trim()) return;
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === role && Date.now() - Number(last.id.split('-')[1] || 0) < 4000) {
            return [...prev.slice(0, -1), { ...last, text: `${last.text}${text}` }];
          }
          return [...prev, { id: `${role}-${Date.now()}`, role, text, timestamp: nowStamp(), mode }];
        });
      },
      onAudioLevel: (level) => setAudioLevel(level),
      onLatency: (ms) => setLatencyMs(ms),
      onToolStep: (step) => {
        setSteps((prev) => {
          if (!step.result) {
            return [
              ...prev.slice(-14),
              {
                id: `ls-${Date.now()}-${prev.length}`,
                label: step.tool,
                detail: Object.values(step.args).slice(0, 2).join(' • ') || 'Live executing',
                status: 'active',
              },
            ];
          }
          const copy = [...prev];
          for (let i = copy.length - 1; i >= 0; i--) {
            if (copy[i].label === step.tool && copy[i].status === 'active') {
              copy[i] = {
                ...copy[i],
                status: step.result.ok === false ? 'blocked' : 'done',
                detail: step.result.ok === false ? String(step.result.error || 'Error') : 'Done live',
              };
              break;
            }
          }
          if (step.tool === 'capture_screen' && typeof step.result.dataUrl === 'string') {
            setScreenPreview(step.result.dataUrl);
          }
          return copy;
        });
      },
      onAutoSkydive: (tool) => {
        triggerAutoSkydive(`SKYDIVE • ${tool.toUpperCase()}`);
      },
      onError: (errMsg) => {
        setMessages((prev) => [
          ...prev,
          { id: `err-${Date.now()}`, role: 'ultron', text: `Live Voice: ${errMsg}`, timestamp: nowStamp() },
        ]);
      },
    });

    liveEngineRef.current = engine;
    await engine.connect({
      apiKey,
      model: chosenLiveModel,
      mode,
      streamScreen: settings.liveScreenVision,
    });
  }, [apiKey, bidiModels, liveActive, mode, settings.liveModel, settings.liveScreenVision, triggerAutoSkydive]);

  const applyVoiceControl = useCallback(
    (transcript: string): boolean => {
      const action = parseVoiceControlAction(transcript);
      if (!action) return false;
      if (action.type === 'theme') {
        setSettings((s) => ({ ...s, theme: action.theme }));
        sfx.tick();
        return true;
      }
      if (action.type === 'avatar') {
        setSettings((s) => ({ ...s, avatarMode: action.avatar }));
        sfx.tick();
        return true;
      }
      if (action.type === 'view') {
        setActiveView(action.view);
        setMini(false);
        sfx.tick();
        return true;
      }
      if (action.type === 'mini') {
        setMini(action.mini);
        sfx.tick();
        return true;
      }
      if (action.type === 'mode') {
        setMode(action.mode);
        sfx.switchMode(action.mode === 'act');
        return true;
      }
      return false;
    },
    [setMini]
  );

  const runAgentRequest = useCallback(
    async (opts: { prompt?: string; audioBase64?: string; audioMime?: string }) => {
      // If Live WebSocket is already active and user typed text, push it straight into the LIVE stream (instant ~0.2s)!
      if (opts.prompt && liveEngineRef.current?.isActive && !applyVoiceControl(opts.prompt)) {
        liveEngineRef.current.sendText(opts.prompt);
        return;
      }

      const labelText = opts.prompt?.trim() || 'Voice command';
      if (busy) return;

      if (opts.prompt && applyVoiceControl(opts.prompt)) {
        setMessages((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', text: opts.prompt!, timestamp: nowStamp(), mode },
          { id: `c-${Date.now() + 1}`, role: 'ultron', text: `Applied: "${opts.prompt}".`, timestamp: nowStamp(), mode },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text: opts.audioBase64 ? '🎙 Voice command' : labelText, timestamp: nowStamp(), mode },
      ]);

      if (!apiKey.trim() && opts.prompt && window.ultronNative?.pcExec && /^open\s+(.+)/i.test(opts.prompt)) {
        const target = opts.prompt.replace(/^open\s+/i, '').trim();
        triggerAutoSkydive(`OPENING ${target.toUpperCase()}`);
        const r = await window.ultronNative.pcExec('open_app', { target });
        const reply = r.ok ? `Opened ${target}.` : `Could not open ${target}.`;
        setMessages((prev) => [...prev, { id: `o-${Date.now()}`, role: 'ultron', text: reply, timestamp: nowStamp(), mode }]);
        speak(reply);
        return;
      }

      if (!apiKey.trim()) {
        setActiveView('settings');
        setStatusMessage('Paste your Gemini API key in the Gemini tab to start.');
        return;
      }

      setBusy(true);
      abortAgentRef.current = false;
      setCoreState('executing');

      try {
        const wantsScreen = Boolean(
          settings.liveScreenVision &&
            opts.prompt &&
            /\b(screen|dekho|highlight|click|find|what is open|kya khula|button)\b/i.test(opts.prompt)
        );
        const freshFrame = wantsScreen ? await handleCaptureFrame() : screenPreview;
        const liveSteps: ActionStep[] = [];

        const res = await runAutonomousUltron({
          apiKey,
          model: settings.model,
          prompt: opts.prompt,
          audioBase64: opts.audioBase64,
          audioMime: opts.audioMime,
          mode,
          screenDataUrl: wantsScreen ? freshFrame : null,
          shouldAbort: () => abortAgentRef.current,
          onToolStep: (step) => {
            if (!step.result && ['open_app', 'click_at', 'type_text', 'highlight_on_screen', 'capture_screen'].includes(step.tool)) {
              triggerAutoSkydive(`SKYDIVE • ${step.tool.toUpperCase()}`);
            }
            const detail = Object.entries(step.args)
              .map(([k, v]) => `${k}: ${String(v).slice(0, 30)}`)
              .join(' • ') || 'Running on PC';
            if (!step.result) {
              liveSteps.push({ id: `t-${Date.now()}-${liveSteps.length}`, label: step.tool, detail, status: 'active' });
            } else if (liveSteps.length) {
              const last = liveSteps[liveSteps.length - 1];
              liveSteps[liveSteps.length - 1] = {
                ...last,
                status: step.result.ok === false ? 'blocked' : 'done',
                detail: step.result.ok === false ? String(step.result.error || 'Error') : 'Completed',
              };
              if (step.tool === 'capture_screen' && typeof step.result.dataUrl === 'string') {
                setScreenPreview(step.result.dataUrl);
              }
            }
            setSteps([...liveSteps]);
          },
        });

        setApiConnected(true);
        setLatencyMs(res.latencyMs);
        setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'ultron', text: res.reply, timestamp: nowStamp(), mode }]);
        sfx.stepDone();
        speak(res.reply);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          { id: `e-${Date.now()}`, role: 'ultron', text: `Error: ${err instanceof Error ? err.message : 'Request failed'}`, timestamp: nowStamp() },
        ]);
      } finally {
        setBusy(false);
        setCoreState('idle');
      }
    },
    [apiKey, applyVoiceControl, busy, handleCaptureFrame, mode, screenPreview, settings.liveScreenVision, settings.model, speak, triggerAutoSkydive]
  );

  // Mic button in CommandDock: starts real-time Gemini Live Voice directly!
  const handleMicButton = useCallback(() => {
    toggleLiveVoice();
  }, [toggleLiveVoice]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleKillSwitch();
      else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setMode((m) => {
          const next = m === 'act' ? 'guide' : 'act';
          sfx.switchMode(next === 'act');
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleKillSwitch]);

  useEffect(() => {
    if (!window.ultronNative?.onHotkey) return;
    return window.ultronNative.onHotkey((kind) => {
      if (kind === 'kill') handleKillSwitch();
      if (kind === 'summon') {
        setMini(false);
        setActiveView('command');
      }
    });
  }, [handleKillSwitch, setMini]);

  const handleSaveKey = async (newKey: string) => {
    setApiKey(newKey.trim());
    const res = await saveGeminiKey(newKey);
    setKeySource(res.source);
    setEncrypted(res.encrypted);
    if (!newKey.trim()) {
      setApiConnected(false);
      setLiveModels([]);
      setBidiModels([]);
      setStatusMessage('Key cleared from local vault.');
    }
  };

  const handleTestConnection = async (keyToTest: string) => {
    setTesting(true);
    const res = await testGeminiConnection(keyToTest, settings.model);
    setTesting(false);
    setLatencyMs(res.latencyMs);
    setApiConnected(res.ok);
    setStatusMessage(res.message);
    if (res.models.length) setLiveModels(res.models);
    if (res.liveModels.length) setBidiModels(res.liveModels);
    setSettings((s) => ({
      ...s,
      model: res.selectedModel || s.model,
      liveModel: res.selectedLiveModel || s.liveModel,
    }));
    if (res.ok) sfx.approve();
    else sfx.killSwitch();
  };

  if (miniMode) {
    return (
      <MiniCompanion
        coreState={coreState}
        avatarMode={settings.avatarMode}
        theme={settings.theme}
        audioLevel={audioLevel}
        speaking={speaking}
        isListening={isListening || liveActive}
        voiceConfirmPrompt={liveActive ? liveDetail || 'Live Voice Active' : null}
        onToggleListen={handleMicButton}
        onExpand={() => setMini(false)}
        onKill={handleKillSwitch}
      />
    );
  }

  return (
    <div className="ultron-grid-bg w-full h-full flex flex-col overflow-hidden relative">
      <TitleBar
        activeView={activeView}
        onSelectView={(v) => setActiveView(v)}
        coreState={coreState}
        latencyMs={latencyMs}
        apiConnected={apiConnected}
        theme={settings.theme}
        onThemeChange={(theme: ThemePreset) => setSettings((s) => ({ ...s, theme }))}
        onEnterMini={() => setMini(true)}
      />

      <main className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeView}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            transition={{ duration: 0.18 }}
            className="flex-1 min-h-0 flex flex-col"
          >
            {activeView === 'command' && (
              <CommandCenter
                coreState={coreState}
                onCycleState={() => {
                  setCoreState((curr) => STATE_CYCLE[(STATE_CYCLE.indexOf(curr) + 1) % STATE_CYCLE.length]);
                }}
                avatarMode={settings.avatarMode}
                onAvatarModeChange={(avatarMode: AvatarMode) => setSettings((s) => ({ ...s, avatarMode }))}
                theme={settings.theme}
                audioLevel={audioLevel}
                speaking={speaking}
                isListening={isListening || liveActive}
                mode={mode}
                messages={messages}
                steps={steps}
                screenPreview={screenPreview}
                telemetry={telemetry}
                apiConnected={apiConnected}
                activeModel={liveActive ? (bidiModels[0]?.id || settings.liveModel) : settings.model}
                onQuickPrompt={(p) => runAgentRequest({ prompt: p })}
                onLaunchSkydive={() => {
                  sfx.switchMode(false);
                  setActiveView('overlay');
                }}
                onCaptureFrame={handleCaptureFrame}
                onOpenSettings={() => setActiveView('settings')}
                liveActive={liveActive}
                liveDetail={liveDetail}
                onToggleLive={toggleLiveVoice}
              />
            )}

            {activeView === 'overlay' && (
              <SkydiveOverlay
                theme={settings.theme}
                mode={mode}
                onModeChange={setMode}
                screenPreview={screenPreview}
                telemetry={telemetry}
                overlayActive={overlayActive}
                onToggleDesktopOverlay={toggleDesktopOverlay}
                onCaptureScreen={handleCaptureFrame}
                onRunCommand={(p) => runAgentRequest({ prompt: p })}
                steps={steps}
                busy={busy}
              />
            )}

            {activeView === 'settings' && (
              <GeminiSettingsView
                apiKey={apiKey}
                keySource={keySource}
                encrypted={encrypted}
                apiConnected={apiConnected}
                latencyMs={latencyMs}
                statusMessage={statusMessage}
                testing={testing}
                liveModels={liveModels}
                bidiModels={bidiModels}
                settings={settings}
                onSaveKey={handleSaveKey}
                onTestConnection={handleTestConnection}
                onUpdateSettings={(partial) => setSettings((s) => ({ ...s, ...partial }))}
                onSaveAndRelaunch={() => {
                  sfx.approve();
                  setActiveView('command');
                }}
              />
            )}

            {activeView === 'system' && (
              <DesignSystem
                coreState={coreState}
                onSelectState={(s) => setCoreState(s)}
                avatarMode={settings.avatarMode}
                onAvatarModeChange={(avatarMode: AvatarMode) => setSettings((s) => ({ ...s, avatarMode }))}
                theme={settings.theme}
                onThemeChange={(theme: ThemePreset) => setSettings((s) => ({ ...s, theme }))}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {(activeView === 'command' || activeView === 'system') && (
        <CommandDock
          mode={mode}
          onModeChange={setMode}
          isListening={isListening || liveActive}
          onToggleListen={handleMicButton}
          input={input}
          onInputChange={setInput}
          onSubmit={() => {
            const p = input.trim();
            if (!p) return;
            setInput('');
            runAgentRequest({ prompt: p });
          }}
          onKillSwitch={handleKillSwitch}
          busy={busy}
        />
      )}
    </div>
  );
}
