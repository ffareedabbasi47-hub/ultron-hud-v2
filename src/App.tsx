import { orderedReply, styleReply, liveSlangRule, setTone, requestedRoast, taskTaunt, setBanterFromSpeech } from './lib/roast';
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
import { GeminiSettingsView } from './components/GeminiSettings';
import { MiniCompanion } from './components/MiniCompanion';
import { UpdateBanner, type UpdateState } from './components/UpdateBanner';
import { fetchLiveGeminiModels, runAutonomousUltron, testGeminiConnection } from './lib/gemini';
import { GeminiLiveEngine } from './lib/liveEngine';
import { loadGeminiKey, saveGeminiKey } from './lib/keyVault';
import { getThemePalette } from './lib/themes';
import { setSfxEnabled, sfx } from './lib/sfx';
import { parseVoiceControlAction } from './lib/voice';
import { wantsWhisper, configureVoice, speakOutLoud, stopSpeaking } from './lib/onlineVoice';

function nowStamp() {
  return new Date().toTimeString().slice(0, 8);
}

const DEFAULT_SETTINGS: GeminiSettings = {
  model: 'gemini-3.8-flash',
  liveModel: 'gemini-live-1',
  micDeviceId: '',
  voiceFilter: true,
  echoGuard: true,
  noiseGate: 0.026,
  liveScreenVision: true,
  cursorControl: true,
  voiceInterrupt: true,
  softVoice: true,
  fastReply: true,
  handsFreeVoice: true,
  voiceReplyTts: true,
  autoSkydive: true,
  banterTone: 'mixed',
  petEnabled: true,
  soundEffects: true,
  theme: 'ultron', // Exact OpenUltron native red
  avatarMode: 'orb',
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
      const saved = window.localStorage.getItem('ultron.settings.v8');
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
  const [statusMessage, setStatusMessage] = useState('Paste your Gemini API key and click Test & Fetch Models.');
  const [testing, setTesting] = useState(false);

  const [liveActive, setLiveActive] = useState(false);
  const [livePaused, setLivePaused] = useState(false);
  const [liveDetail, setLiveDetail] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [aiLevel, setAiLevel] = useState(0);
  const [micTxKbps, setMicTxKbps] = useState(0);
  const [speaking, setSpeaking] = useState(false);

  const liveEngineRef = useRef<GeminiLiveEngine | null>(null);
  const voiceModel = bidiModels[0]?.id || settings.liveModel || 'gemini-live-1';
  useEffect(() => {
    configureVoice(apiKey, voiceModel);
    return () => stopSpeaking();
  }, [apiKey, voiceModel]);
  const abortAgentRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [toast, setToast] = useState<string | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  useEffect(() => {
    if (!window.ultronNative?.onUpdateStatus) return;
    return window.ultronNative.onUpdateStatus((st) => {
      setUpdateState(st);
      if (st.status === 'available' || st.status === 'downloading' || st.status === 'ready') {
        setUpdateDismissed(false);
      }
    });
  }, []);

  useEffect(() => {
    if (!window.ultronNative?.onReminderAlert) return;
    return window.ultronNative.onReminderAlert((alert) => {
      const msg = `${alert.title} — ${alert.body}`;
      setToast(msg);
      window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 6500);
      setMessages((prev) => [
        ...prev.slice(-39),
        { id: `rem-${Date.now()}`, role: 'ultron', text: msg, timestamp: nowStamp(), mode: 'act' },
      ]);
      if (settingsRef.current.voiceReplyTts) {
        const spoken =
          alert.type === 'alarm'
            ? `Oye Fardeen bhai, uth ja! ${alert.label} ka alarm baj raha hai.`
            : alert.type === 'meeting'
            ? `Bhai, meeting ka time ho raha hai: ${alert.label}. Ready ho ja!`
            : `Yaad dila diya bhai — ${alert.label}.`;
        const live = liveEngineRef.current;
        if (live?.isActive) live.readReminder(spoken);
        else speakOutLoud(spoken);
      }
    });
  }, []);
  const recentChat = useRef<Array<{ prompt: string; reply: string }>>([]);
  useEffect(() => { recentChat.current = []; }, [apiKey, mode]);
  useEffect(() => { setTone(settings.banterTone); }, [settings.banterTone]);
  const syncTone = useCallback((text: string) => {
    const next = setBanterFromSpeech(text);
    setSettings(prev => prev.banterTone === next ? prev : { ...prev, banterTone: next });
  }, []);

  const pushToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  }, []);

  // Sync clean BUTTON-ONLY Top Bar + Draggable Floating ULTRON Pet (live status text BELOW Pet!)
  useEffect(() => {
    const pal = getThemePalette(settings.theme);
    const petVisible = settings.petEnabled && !miniMode;
    const petMode = livePaused
      ? 'paused'
      : speaking
      ? 'speaking'
      : busy
      ? 'working'
      : liveActive
      ? 'listening'
      : 'idle';
    const petStatus = livePaused
      ? 'Paused'
      : speaking
      ? 'Speaking…'
      : busy
      ? 'Working on task…'
      : liveActive
      ? micTxKbps > 0
        ? `Listening • ${micTxKbps.toFixed(0)} KB/s`
        : liveDetail || 'Listening…'
      : '';

    window.ultronNative?.updateTopBar?.({
      visible: liveActive,
      accent: pal.primaryHex,
      paused: livePaused,
      speaking,
      petVisible,
      level: speaking ? aiLevel : micLevel,
    });
    window.ultronNative?.updatePet?.({
      visible: petVisible,
      mode: petMode,
      status: petStatus,
      accent: pal.primaryHex,
      avatarMode: settings.avatarMode,
      level: speaking ? aiLevel : micLevel,
    });
  }, [liveActive, livePaused, speaking, busy, aiLevel, micLevel, micTxKbps, liveDetail, settings.theme, settings.petEnabled, settings.avatarMode, miniMode]);

  // Keep live audio filter options updated on the fly!
  useEffect(() => {
    liveEngineRef.current?.updateAudioOptions({
      softVoice: settings.softVoice, voiceInterrupt: settings.voiceInterrupt,
      voiceFilter: settings.voiceFilter,
      echoGuard: settings.echoGuard,
      noiseGate: settings.noiseGate,
    });
  }, [settings.voiceFilter, settings.echoGuard, settings.noiseGate, settings.softVoice, settings.voiceInterrupt]);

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
            liveModel: wsModels.some((m) => m.id === prev.liveModel) ? prev.liveModel : wsModels[0]?.id || prev.liveModel,
          }));
          if (models.length || wsModels.length) {
            setApiConnected(true);
            setStatusMessage(
              wsModels.length
                ? `Live Voice ready (${wsModels[0].id}) • ${models.length} text models`
                : `${models.length} models loaded`
            );
          }
        } catch (err) {
          setStatusMessage(err instanceof Error ? err.message : 'Key loaded. Click Test & Fetch Models.');
        }
      }
    });
    return () => {
      liveEngineRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!window.ultronNative?.getTelemetry) return;
    let mounted = true;
    let pending = false;
    const poll = async () => {
      if (pending || document.hidden || document.documentElement.hasAttribute('data-hud-hidden')) return;
      pending = true;
      try {
        const data = await window.ultronNative!.getTelemetry!();
        if (mounted && data) setTelemetry(data);
      } catch {
        // Keep the previous snapshot.
      } finally {
        pending = false;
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
      window.localStorage.setItem('ultron.settings.v8', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const setMini = useCallback((nextMini: boolean) => {
    setMiniMode(nextMini);
    window.ultronNative?.setMiniMode?.(nextMini);
  }, []);

  const toggleDesktopOverlay = useCallback(async () => {
    const next = !overlayActive;
    setOverlayActive(next);
    const pal = getThemePalette(settingsRef.current.theme);
    await window.ultronNative?.updateOverlay?.({
      active: next,
      accent: pal.primaryHex,
      status: next ? 'ULTRON LIVE OVERLAY' : '',
    });
    pushToast(next ? 'Laptop overlay ON (click-through)' : 'Laptop overlay OFF');
    sfx.tick();
  }, [overlayActive, pushToast]);

  const triggerAutoSkydive = useCallback(
    (statusLabel: string) => {
      if (!settingsRef.current.autoSkydive || !window.ultronNative?.isDesktop) return;
      const pal = getThemePalette(settingsRef.current.theme);
      setOverlayActive(true);
      window.ultronNative.updateOverlay({ active: true, accent: pal.primaryHex, status: statusLabel });
    },
    []
  );

  const speak = useCallback(
    (text: string, input = '') => {
      if (liveEngineRef.current?.isActive) return;
      speakOutLoud(text, {
        enabled: settings.voiceReplyTts,
        whisper: wantsWhisper(input),
        onError: () => pushToast('Gemini voice unavailable. Text reply only.'),
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false),
      });
    },
    [settings.voiceReplyTts, pushToast]
  );

  const handleCaptureFrame = useCallback(async () => {
    setCoreState('watching');
    if (window.ultronNative?.captureScreen) {
      const shot = await window.ultronNative.captureScreen({ hideSelf: true });
      if (shot) {
        setScreenPreview(shot);
        sfx.stepDone();
        pushToast('Screen captured');
        setCoreState('idle');
        return shot;
      }
    }
    setCoreState('idle');
    return null;
  }, [pushToast]);

  const handleTogglePause = useCallback(() => {
    const eng = liveEngineRef.current;
    if (!eng || !eng.isActive) return;
    const next = !eng.isPaused;
    eng.setPaused(next);
    setLivePaused(next);
    sfx.tick();
    pushToast(next ? 'Mic paused' : 'Listening resumed');
  }, [pushToast]);

  const handleKillSwitch = useCallback(() => {
    abortAgentRef.current = true;
    sfx.killSwitch();
    stopSpeaking();
    setSpeaking(false);
    liveEngineRef.current?.disconnect();
    liveEngineRef.current = null;
    setLiveActive(false);
    setLivePaused(false);
    setLiveDetail('');
    setMicLevel(0);
    setAiLevel(0);
    setMicTxKbps(0);
    setLatencyMs(0);
    setBusy(false);
    setOverlayActive(false);
    window.ultronNative?.updateOverlay?.({ active: false });
    window.ultronNative?.updateTopBar?.({ visible: false });
    setCoreState('idle');
    pushToast('Stopped');
  }, [pushToast]);

  // Listen to floating Top Status Bar & Pet buttons (PAUSE / PET / HUD / STOP)!
  useEffect(() => {
    const handleAction = (action: string) => {
      if (action === 'toggle-pause') handleTogglePause();
      else if (action === 'toggle-pet') setSettings((s) => ({ ...s, petEnabled: !s.petEnabled }));
      else if (action === 'hide-pet') setSettings((s) => ({ ...s, petEnabled: false }));
      else if (action === 'stop') handleKillSwitch();
      else if (action === 'show-hud') {
        setMini(false);
        setActiveView('command');
      }
    };
    const offTop = window.ultronNative?.onTopBarAction?.(handleAction);
    const offPet = window.ultronNative?.onPetAction?.(handleAction);
    return () => {
      offTop?.();
      offPet?.();
    };
  }, [handleTogglePause, handleKillSwitch, setMini]);

  const toggleLiveVoice = useCallback(async () => {
    if (liveActive || liveEngineRef.current?.isActive) {
      liveEngineRef.current?.disconnect();
      liveEngineRef.current = null;
      setLiveActive(false);
      setLivePaused(false);
      setSpeaking(false);
      setMicLevel(0);
      setAiLevel(0);
      setMicTxKbps(0);
      setLatencyMs(0);
      setLiveDetail('');
      setCoreState('idle');
      window.ultronNative?.updateTopBar?.({ visible: false });
      sfx.listenStop();
      return;
    }

    if (!apiKey.trim()) {
      setActiveView('settings');
      pushToast('Add your Gemini API key first');
      return;
    }

    stopSpeaking();
    sfx.listenStart();
    const chosenLiveModel = voiceModel;

    const engine = new GeminiLiveEngine({
      onState: (st, detail) => {
        if (detail) setLiveDetail(detail);
        if (st === 'connecting') {
          setLiveActive(true);
          setCoreState('watching');
        } else if (st === 'listening') {
          setLiveActive(true);
          setLivePaused(false);
          setSpeaking(false);
          setCoreState('listening');
        } else if (st === 'speaking') {
          setLiveActive(true);
          setSpeaking(true);
          setCoreState('executing');
        } else if (st === 'paused') {
          setLiveActive(true);
          setLivePaused(true);
          setCoreState('idle');
        } else {
          setLiveActive(false);
          setLivePaused(false);
          setSpeaking(false);
          setCoreState(st === 'error' ? 'approval' : 'idle');
        }
      },
      onUtterance: syncTone,
      onTranscript: (role, text, turnId) => {
        if (!text.trim()) return;
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          const normIncoming = text.trim().toLowerCase();
          if (last && last.role === role && (!turnId || last.id === turnId)) {
            const age = Date.now() - Number(last.id.split('-')[1] || 0);
            const normLast = last.text.trim().toLowerCase();
            // Hard dedup: suppress exact duplicate replay or repeated suffix
            if (age < 8000 && normIncoming.length >= 10 && (normLast === normIncoming || normLast.endsWith(normIncoming))) {
              return prev;
            }
            if (turnId || age < 4000) {
              return [...prev.slice(0, -1), { ...last, text: `${last.text}${text}` }];
            }
          }
          return [...prev, { id: turnId ?? `${role}-${Date.now()}`, role, text, timestamp: nowStamp(), mode }];
        });
      },
      onAudioLevel: (level, source) => {
        if (source === 'mic') setMicLevel(level);
        else setAiLevel(level);
      },
      onMicTx: (kbps) => setMicTxKbps(kbps),
      onLatency: (ms) => setLatencyMs(ms),
      onSleepRequested: () => {
        liveEngineRef.current?.disconnect();
        liveEngineRef.current = null;
        setLiveActive(false);
        setLivePaused(false);
        setSpeaking(false);
        setMicLevel(0);
        setAiLevel(0);
        setMicTxKbps(0);
        setCoreState('idle');
        window.ultronNative?.updateTopBar?.({ visible: false });
        pushToast('ULTRON so gaya — GOOD NIGHT!');
      },
      onToolStep: (step) => {
        const taunt = !step.result && taskTaunt(step.tool, step.args);
        if (taunt) pushToast(taunt);
        setSteps((prev) => {
          if (!step.result) {
            return [
              ...prev.slice(-14),
              {
                id: `ls-${Date.now()}-${prev.length}`,
                label: step.tool,
                detail: Object.values(step.args).slice(0, 2).join(' • ') || 'Running',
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
                detail: step.result.ok === false ? String(step.result.error || 'Error') : 'Done',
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
      onAutoSkydive: (tool) => triggerAutoSkydive(`ULTRON • ${tool.toUpperCase()}`),
      onError: (errMsg) => {
        pushToast(errMsg);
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
      fastReply: settings.fastReply,
      micDeviceId: settings.micDeviceId || undefined,
      softVoice: settings.softVoice, voiceInterrupt: settings.voiceInterrupt,
      voiceFilter: settings.voiceFilter,
      echoGuard: settings.echoGuard,
      noiseGate: settings.noiseGate,
    });
  }, [apiKey, bidiModels, liveActive, mode, pushToast, settings, triggerAutoSkydive]);

  const applyVoiceControl = useCallback(
    (transcript: string): boolean => {
      const action = parseVoiceControlAction(transcript);
      if (!action) return false;
      if (action.type === 'theme') {
        setSettings((s) => ({ ...s, theme: action.theme }));
        pushToast(`Theme: ${getThemePalette(action.theme).name}`);
        sfx.tick();
        return true;
      }
      if (action.type === 'avatar') {
        setSettings((s) => ({ ...s, avatarMode: action.avatar }));
        pushToast(action.avatar === 'humanoid' ? '3D Humanoid' : action.avatar === 'sphere' ? 'Classic Sphere' : 'Neural Orb');
        sfx.tick();
        return true;
      }
      if (action.type === 'overlay') {
        setOverlayActive(action.active);
        window.ultronNative?.updateOverlay?.({
          active: action.active,
          accent: getThemePalette(settingsRef.current.theme).primaryHex,
          status: action.active ? 'ULTRON LIVE OVERLAY' : '',
        });
        return true;
      }
      if (action.type === 'view') {
        setActiveView(action.view);
        setMini(false);
        return true;
      }
      if (action.type === 'mini') {
        setMini(action.mini);
        return true;
      }
      if (action.type === 'mode') {
        setMode(action.mode);
        sfx.switchMode(action.mode === 'act');
        return true;
      }
      return false;
    },
    [pushToast, setMini]
  );

  const runPrompt = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt) return;

      if (applyVoiceControl(prompt)) {
        setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: prompt, timestamp: nowStamp(), mode }]);
        return;
      }

      syncTone(prompt);
      if (liveEngineRef.current?.isActive) {
        liveEngineRef.current.sendText(prompt);
        return;
      }

      if (busy) return;
      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: prompt, timestamp: nowStamp(), mode }]);

      const rawJoke = requestedRoast(prompt);
      if (rawJoke) {
        const joke = orderedReply(prompt, rawJoke, true);
        setMessages(prev => [...prev, { id: 'j-' + Date.now(), role: 'ultron', text: joke, timestamp: nowStamp(), mode }]);
        speak(joke);
        return;
      }

      if (!apiKey.trim() && window.ultronNative?.pcExec && /^open\s+(.+)/i.test(prompt)) {
        const target = prompt.replace(/^open\s+/i, '').trim();
        triggerAutoSkydive(`OPENING ${target.toUpperCase()}`);
        const r = await window.ultronNative.pcExec('open_app', { target });
        const reply = styleReply(prompt, r.ok ? `${target} khol diya.` : `${target} nahi khul paya.`);
        setMessages((prev) => [...prev, { id: `o-${Date.now()}`, role: 'ultron', text: reply, timestamp: nowStamp(), mode }]);
        speak(reply);
        return;
      }

      if (!apiKey.trim()) {
        setActiveView('settings');
        pushToast('Paste your Gemini API key first');
        return;
      }

      setBusy(true);
      abortAgentRef.current = false;
      setCoreState('executing');

      try {
        const wantsScreen = Boolean(
          settings.liveScreenVision &&
            /\b(screen|dekho|highlight|click|find|what is open|kya khula|button)\b/i.test(prompt)
        );
        const freshFrame = wantsScreen ? await handleCaptureFrame() : null;
        const liveSteps: ActionStep[] = [];

        const res = await runAutonomousUltron({
          apiKey,
          model: settings.model,
          history: recentChat.current.filter(item => item.prompt && item.reply),
          prompt,
          mode,
          screenDataUrl: freshFrame,
          shouldAbort: () => abortAgentRef.current,
          onToolStep: (step) => {
            const taunt = !step.result && taskTaunt(step.tool, step.args);
            if (taunt) pushToast(taunt);
            if (!step.result && ['open_app', 'focus_window', 'play_video', 'whatsapp_action', 'email_assistant', 'daily_brief', 'alarm_reminder', 'schedule_meeting', 'get_weather_location', 'click_at', 'click_element', 'ui_elements', 'windows_setting', 'type_text', 'highlight_on_screen', 'capture_screen', 'office_word', 'office_excel', 'office_powerpoint', 'office_edit_word', 'office_edit_excel', 'office_edit_ppt', 'office_outlook', 'connector_exec', 'manage_file', 'run_command'].includes(step.tool)) {
              triggerAutoSkydive(`ULTRON • ${step.tool.toUpperCase()}`);
            }
            const detail = Object.entries(step.args).map(([k, v]) => `${k}: ${String(v).slice(0, 28)}`).join(' • ') || 'Running';
            if (!step.result) {
              liveSteps.push({ id: `t-${Date.now()}-${liveSteps.length}`, label: step.tool, detail, status: 'active' });
            } else if (liveSteps.length) {
              const last = liveSteps[liveSteps.length - 1];
              liveSteps[liveSteps.length - 1] = {
                ...last,
                status: step.result.ok === false ? 'blocked' : 'done',
                detail: step.result.ok === false ? String(step.result.error || 'Error') : 'Done',
              };
              if (step.tool === 'capture_screen' && typeof step.result.dataUrl === 'string') {
                setScreenPreview(step.result.dataUrl);
              }
            }
            setSteps([...liveSteps]);
          },
        });

        const displayReply = styleReply(prompt, res.reply);
        recentChat.current = [...recentChat.current, { prompt: prompt.slice(0, 1500), reply: res.reply.slice(0, 1500) }].slice(-3);
        setApiConnected(true);
        if (res.latencyMs > 0 && res.latencyMs < 15000) {
          setLatencyMs(res.latencyMs);
        }
        setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'ultron', text: displayReply, timestamp: nowStamp(), mode }]);
        sfx.stepDone();
        speak(displayReply, prompt);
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
    [apiKey, applyVoiceControl, busy, handleCaptureFrame, mode, pushToast, settings.liveScreenVision, settings.model, speak, triggerAutoSkydive]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleKillSwitch();
      else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setMode((m) => {
          const next = m === 'act' ? 'guide' : 'act';
          sfx.switchMode(next === 'act');
          pushToast(`Mode: ${next.toUpperCase()}`);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleKillSwitch, pushToast]);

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
    if (res.ok) {
      sfx.approve();
      pushToast('Gemini connected • live models ready');
    } else {
      sfx.killSwitch();
    }
  };

  if (miniMode) {
    return (
      <MiniCompanion
        coreState={coreState}
        avatarMode={settings.avatarMode}
        theme={settings.theme}
        audioLevel={speaking ? aiLevel : micLevel}
        speaking={speaking}
        isListening={liveActive && !livePaused}
        voiceConfirmPrompt={
          liveActive ? (livePaused ? 'PAUSED' : micTxKbps > 0 ? `MIC ${micTxKbps.toFixed(1)} KB/s` : liveDetail) : null
        }
        onToggleListen={handleTogglePause}
        onExpand={() => setMini(false)}
        onKill={handleKillSwitch}
      />
    );
  }

  return (
    <div className="ultron-grid-bg w-full h-full flex flex-col overflow-hidden relative">
      <TitleBar
        activeView={activeView}
        onSelectView={setActiveView}
        coreState={coreState}
        latencyMs={latencyMs}
        apiConnected={apiConnected}
        overlayActive={overlayActive}
        onToggleOverlay={toggleDesktopOverlay}
        theme={settings.theme}
        onThemeChange={(theme: ThemePreset) => {
          setSettings((s) => ({ ...s, theme }));
          pushToast(`Theme: ${getThemePalette(theme).name}`);
        }}
        onEnterMini={() => setMini(true)}
      />

      <main className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
        <AnimatePresence mode="wait">
          {activeView === 'command' ? (
            <motion.div
              key="command"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="flex-1 min-h-0 flex flex-col"
            >
              <CommandCenter
                coreState={coreState}
                avatarMode={settings.avatarMode}
                onAvatarModeChange={(avatarMode: AvatarMode) => {
                  setSettings((s) => ({ ...s, avatarMode }));
                  pushToast(avatarMode === 'humanoid' ? 'OpenUltron 3D Humanoid' : avatarMode === 'sphere' ? 'OpenUltron Classic Sphere' : 'OpenUltron Neural Orb');
                }}
                theme={settings.theme}
                micLevel={micLevel}
                aiLevel={aiLevel}
                micTxKbps={micTxKbps}
                speaking={speaking}
                liveActive={liveActive}
                livePaused={livePaused}
                liveDetail={liveDetail}
                overlayActive={overlayActive}
                mode={mode}
                messages={messages}
                steps={steps}
                screenPreview={screenPreview}
                telemetry={telemetry}
                apiConnected={apiConnected}
                activeModel={liveActive ? (bidiModels[0]?.id || settings.liveModel) : settings.model}
                onQuickPrompt={runPrompt}
                onToggleLive={toggleLiveVoice}
                onTogglePause={handleTogglePause}
                onToggleOverlay={toggleDesktopOverlay}
                onCaptureFrame={handleCaptureFrame}
                onOpenSettings={() => setActiveView('settings')}
              />
            </motion.div>
          ) : (
            <motion.div
              key="settings"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18 }}
              className="flex-1 min-h-0 flex flex-col bg-[#070405]/92 backdrop-blur-2xl"
            >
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
                onUpdateSettings={(partial) => {
                  if (partial.banterTone) {
                    setTone(partial.banterTone);
                    const live = liveEngineRef.current;
                    if (live?.isActive) {
                      const mode = {mixed:'Gaalibaaz on', gaali:'Gaali on', roast:'Roast on', off:'Gaalibaaz off'}[partial.banterTone];
                      live.sendText([mode, liveSlangRule()].filter(Boolean).join('. '));
                    }
                  }
                  setSettings(s => ({ ...s, ...partial }));
                }}
                onSaveAndRelaunch={() => {
                  sfx.approve();
                  setActiveView('command');
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-50 glass-pill px-4 py-1.5 rounded-full font-mono text-[10.5px] text-[#F4F6F9] border border-[rgba(var(--ultron-accent-rgb),0.45)]"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {activeView === 'command' && (
        <CommandDock
          mode={mode}
          onModeChange={(m) => {
            setMode(m);
            pushToast(`Mode: ${m.toUpperCase()}`);
          }}
          isListening={liveActive && !livePaused}
          onToggleListen={toggleLiveVoice}
          input={input}
          onInputChange={setInput}
          onSubmit={() => {
            const p = input.trim();
            if (!p) return;
            setInput('');
            runPrompt(p);
          }}
          onKillSwitch={handleKillSwitch}
          busy={busy}
        />
      )}

      <UpdateBanner
        update={updateState}
        dismissed={updateDismissed}
        onDismiss={() => setUpdateDismissed(true)}
        onInstall={() => {
          window.ultronNative?.installUpdate?.();
        }}
      />
    </div>
  );
}
