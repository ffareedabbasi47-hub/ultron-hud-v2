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
  ThemePreset,
} from './types/ultron';
import { TitleBar } from './components/TitleBar';
import { CommandDock } from './components/CommandDock';
import { CommandCenter } from './components/CommandCenter';
import { SkydiveOverlay } from './components/SkydiveOverlay';
import { GeminiSettingsView } from './components/GeminiSettings';
import { DesignSystem } from './components/DesignSystem';
import { MiniCompanion } from './components/MiniCompanion';
import { INITIAL_MESSAGES, INITIAL_STEPS } from './lib/scenarios';
import { runAutonomousUltron, testGeminiConnection } from './lib/gemini';
import { loadGeminiKey, saveGeminiKey } from './lib/keyVault';
import { getThemePalette } from './lib/themes';
import { setSfxEnabled, sfx } from './lib/sfx';
import {
  createVoiceRecognizer,
  parseSpokenDecision,
  parseVoiceControlAction,
  speakOutLoud,
  stopSpeaking,
  stripWakeWord,
} from './lib/voice';

const STATE_CYCLE: CoreState[] = ['idle', 'listening', 'watching', 'executing', 'approval'];

function nowStamp() {
  return new Date().toTimeString().slice(0, 8);
}

const DEFAULT_SETTINGS: GeminiSettings = {
  model: 'gemini-2.5-flash',
  liveScreenVision: true,
  cursorControl: true,
  voiceInterrupt: true,
  handsFreeVoice: true,
  voiceReplyTts: true,
  soundEffects: true,
  theme: 'stark',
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

  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [steps, setSteps] = useState<ActionStep[]>(INITIAL_STEPS);
  const [screenPreview, setScreenPreview] = useState<string | null>(null);

  const [settings, setSettings] = useState<GeminiSettings>(() => {
    try {
      const saved = window.localStorage.getItem('ultron.settings.v3');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [apiKey, setApiKey] = useState('');
  const [keySource, setKeySource] = useState<'os-keychain' | 'local-storage'>('local-storage');
  const [encrypted, setEncrypted] = useState(false);
  const [apiConnected, setApiConnected] = useState(false);
  const [latencyMs, setLatencyMs] = useState(18);
  const [statusMessage, setStatusMessage] = useState('Add your Gemini API key anytime for live replies.');
  const [testing, setTesting] = useState(false);

  const [isListening, setIsListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceConfirmPrompt, setVoiceConfirmPrompt] = useState<string | null>(null);
  const [heardTranscript, setHeardTranscript] = useState('');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const rafAudioRef = useRef<number>(0);
  const recRef = useRef<ReturnType<typeof createVoiceRecognizer> | null>(null);
  const voiceConfirmRef = useRef<string | null>(null);
  const abortAgentRef = useRef(false);
  voiceConfirmRef.current = voiceConfirmPrompt;

  useEffect(() => {
    loadGeminiKey().then((res) => {
      setApiKey(res.key);
      setKeySource(res.source);
      setEncrypted(res.encrypted);
      if (res.key) {
        setStatusMessage('Key loaded locally. Click Test Connection to verify.');
      }
    });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    setSfxEnabled(settings.soundEffects);
    window.ultronNative?.setAlwaysOnTop?.(settings.alwaysOnTop);
    try {
      window.localStorage.setItem('ultron.settings.v3', JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  const setMini = useCallback((nextMini: boolean) => {
    setMiniMode(nextMini);
    window.ultronNative?.setMiniMode?.(nextMini);
  }, []);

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

  const stopMic = useCallback(() => {
    setIsListening(false);
    setAudioLevel(0);
    recRef.current?.stop();
    recRef.current = null;
    if (rafAudioRef.current) cancelAnimationFrame(rafAudioRef.current);
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const handleResolveVoiceConfirm = useCallback(
    (decision: 'confirm' | 'cancel') => {
      setVoiceConfirmPrompt(null);
      setHeardTranscript('');
      if (decision === 'confirm') {
        sfx.approve();
        setCoreState('executing');
        setSteps((prev) => prev.map((s) => ({ ...s, status: 'done', detail: 'Executed via voice confirmation' })));
        const reply = 'Confirmed. Executing now.';
        setMessages((prev) => [
          ...prev,
          { id: `vc-${Date.now()}`, role: 'ultron', text: reply, timestamp: nowStamp(), mode },
        ]);
        speak(reply);
      } else {
        sfx.killSwitch();
        setCoreState('idle');
        const reply = 'Cancelled. Standing by.';
        setMessages((prev) => [
          ...prev,
          { id: `vx-${Date.now()}`, role: 'ultron', text: reply, timestamp: nowStamp(), mode },
        ]);
        speak(reply);
      }
    },
    [mode, speak]
  );

  const applyVoiceControl = useCallback(
    (transcript: string): boolean => {
      const action = parseVoiceControlAction(transcript);
      if (!action) return false;
      if (action.type === 'theme') {
        setSettings((s) => ({ ...s, theme: action.theme }));
        sfx.tick();
        const name = getThemePalette(action.theme).name;
        speak(`Switched to ${name} theme.`);
        return true;
      }
      if (action.type === 'avatar') {
        setSettings((s) => ({ ...s, avatarMode: action.avatar }));
        sfx.tick();
        speak(`${action.avatar === 'humanoid' ? 'Humanoid' : 'Arc Orb'} display engaged.`);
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
        speak(`${action.mode === 'act' ? 'Autonomous Act' : 'Skydive Guide'} mode active.`);
        return true;
      }
      return false;
    },
    [setMini, speak]
  );

  const executePrompt = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || busy) return;

      // Instant local voice/text UI control ("Crimson theme", "Orb mode", "Open Skydive"...)
      if (applyVoiceControl(prompt)) {
        setMessages((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', text: prompt, timestamp: nowStamp(), mode },
          { id: `c-${Date.now() + 1}`, role: 'ultron', text: `Applied instantly: "${prompt}".`, timestamp: nowStamp(), mode },
        ]);
        return;
      }

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: prompt,
        timestamp: nowStamp(),
        mode,
      };
      setMessages((prev) => [...prev, userMsg]);
      setBusy(true);
      abortAgentRef.current = false;
      setCoreState('executing');

      // Direct autonomous execution — NO confirmation popups!
      if (apiKey.trim()) {
        try {
          const liveSteps: ActionStep[] = [];
          const res = await runAutonomousUltron({
            apiKey,
            model: settings.model,
            prompt,
            mode,
            screenDataUrl: settings.liveScreenVision ? screenPreview : null,
            shouldAbort: () => abortAgentRef.current,
            onToolStep: (step) => {
              const label = `Running ${step.tool}`;
              const detail = Object.entries(step.args)
                .map(([k, v]) => `${k}: ${String(v).slice(0, 28)}`)
                .join(' • ') || 'Direct PC execution';
              if (!step.result) {
                liveSteps.push({
                  id: `t-${Date.now()}-${liveSteps.length}`,
                  label,
                  detail,
                  status: 'active',
                });
              } else if (liveSteps.length) {
                liveSteps[liveSteps.length - 1] = {
                  ...liveSteps[liveSteps.length - 1],
                  status: step.result.ok === false ? 'blocked' : 'done',
                  detail: step.result.ok === false ? String(step.result.error || 'Error') : 'Executed directly',
                };
              }
              setSteps([...liveSteps]);
            },
          });
          setApiConnected(true);
          setLatencyMs(res.latencyMs);
          setMessages((prev) => [
            ...prev,
            { id: `a-${Date.now()}`, role: 'ultron', text: res.reply, timestamp: nowStamp(), mode },
          ]);
          if (liveSteps.length === 0 && res.steps?.length) {
            setSteps(
              res.steps.map((label, idx) => ({
                id: `gs-${Date.now()}-${idx}`,
                label,
                detail: 'Completed directly',
                status: 'done',
              }))
            );
          }
          sfx.stepDone();
          speak(res.reply);
        } catch (err) {
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'ultron',
              text: `Gemini connection failed: ${err instanceof Error ? err.message : 'Check API key in Gemini tab.'}`,
              timestamp: nowStamp(),
            },
          ]);
          speak('Connection to Gemini failed. Please verify your API key.');
        } finally {
          setBusy(false);
          setCoreState('watching');
        }
        return;
      }

      // If running inside Electron without a key yet, still execute simple direct app launches!
      if (window.ultronNative?.pcExec && /^open\s+(.+)/i.test(prompt)) {
        const target = prompt.replace(/^open\s+/i, '').trim();
        const r = await window.ultronNative.pcExec('open_app', { target });
        const reply = r.ok ? `Opened ${target} directly.` : `Could not open ${target}.`;
        setMessages((prev) => [
          ...prev,
          { id: `o-${Date.now()}`, role: 'ultron', text: reply, timestamp: nowStamp(), mode },
        ]);
        setSteps([{ id: `os-${Date.now()}`, label: `open_app(${target})`, detail: r.ok ? 'Launched' : 'Failed', status: r.ok ? 'done' : 'blocked' }]);
        sfx.stepDone();
        speak(reply);
        setBusy(false);
        setCoreState('idle');
        return;
      }

      window.setTimeout(() => {
        const reply =
          mode === 'act'
            ? `On it — executing "${prompt}" directly without waiting for clicks.`
            : `Skydive Guide active for "${prompt}". I will highlight every step live on your screen.`;
        setMessages((prev) => [
          ...prev,
          { id: `s-${Date.now()}`, role: 'ultron', text: reply, timestamp: nowStamp(), mode },
        ]);
        setSteps([
          { id: `d1-${Date.now()}`, label: 'Voice intent captured', detail: `${nowStamp()} • Hands-free`, status: 'done' },
          { id: `d2-${Date.now()}`, label: 'Executed directly', detail: `${mode.toUpperCase()} mode active`, status: 'done' },
          { id: `d3-${Date.now()}`, label: 'Monitoring workspace', detail: 'Say "Hey Ultron" to interrupt', status: 'active' },
          { id: `d4-${Date.now()}`, label: 'Voice confirm ready', detail: 'Only for irreversible actions', status: 'pending' },
        ]);
        sfx.stepDone();
        speak(reply);
        setBusy(false);
        setCoreState('watching');
      }, 420);
    },
    [apiKey, applyVoiceControl, busy, mode, screenPreview, settings.liveScreenVision, settings.model, speak]
  );

  const handleKillSwitch = useCallback(() => {
    abortAgentRef.current = true;
    sfx.killSwitch();
    stopSpeaking();
    setSpeaking(false);
    setVoiceConfirmPrompt(null);
    setHeardTranscript('');
    stopMic();
    setBusy(false);
    setCoreState('idle');
    setSteps((prev) =>
      prev.map((s) => (s.status === 'active' ? { ...s, status: 'pending', detail: 'Halted by voice/ESC' } : s))
    );
    setMessages((prev) => [
      ...prev,
      { id: `m-${Date.now()}`, role: 'ultron', text: 'All actions halted. Standing by.', timestamp: nowStamp() },
    ]);
    if (activeView === 'overlay') setActiveView('command');
  }, [stopMic, activeView]);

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

  const toggleListen = async () => {
    if (isListening) {
      sfx.listenStop();
      stopMic();
      setCoreState('idle');
      return;
    }

    sfx.listenStart();
    setIsListening(true);
    setCoreState(voiceConfirmRef.current ? 'approval' : 'listening');

    const recognizer = createVoiceRecognizer({
      onTranscript: (text, isFinal) => {
        setHeardTranscript(text);
        if (!isFinal) return;

        if (voiceConfirmRef.current) {
          const decision = parseSpokenDecision(text);
          if (decision === 'confirm' || decision === 'cancel') {
            handleResolveVoiceConfirm(decision);
            return;
          }
        }

        const { hasWake, command } = stripWakeWord(text);
        if (hasWake && command) {
          stopSpeaking();
          executePrompt(command);
        } else if (!voiceConfirmRef.current && text.length > 3) {
          stopSpeaking();
          executePrompt(text);
        }
      },
    });
    recognizer.start();
    recRef.current = recognizer;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const pump = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length / 180;
        setAudioLevel(Math.min(1, avg));
        rafAudioRef.current = requestAnimationFrame(pump);
      };
      pump();
    } catch {
      let p = 0;
      const sim = () => {
        p += 0.08;
        setAudioLevel(0.26 + Math.abs(Math.sin(p)) * 0.48);
        rafAudioRef.current = requestAnimationFrame(sim);
      };
      sim();
    }
  };

  const handleCaptureFrame = async () => {
    setCoreState('watching');
    if (window.ultronNative?.captureScreen) {
      const shot = await window.ultronNative.captureScreen();
      if (shot) {
        setScreenPreview(shot);
        sfx.stepDone();
        return;
      }
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      canvas.getContext('2d')?.drawImage(video, 0, 0, 640, 360);
      setScreenPreview(canvas.toDataURL('image/jpeg', 0.8));
      track.stop();
      sfx.stepDone();
    } catch {
      setCoreState('idle');
    }
  };

  const handleTriggerVoiceAskDemo = () => {
    const promptText = 'Should I send the release email now? Say Confirm or Cancel.';
    setVoiceConfirmPrompt(promptText);
    setHeardTranscript('');
    setCoreState('approval');
    sfx.approvalAlert();
    speak(promptText);
    if (!isListening) {
      toggleListen();
    }
  };

  const handleSubmitCommand = () => {
    const prompt = input.trim();
    if (!prompt) return;
    setInput('');
    sfx.tick();
    executePrompt(prompt);
  };

  const handleSaveKey = async (newKey: string) => {
    setApiKey(newKey.trim());
    const res = await saveGeminiKey(newKey);
    setKeySource(res.source);
    setEncrypted(res.encrypted);
    if (!newKey.trim()) {
      setApiConnected(false);
      setStatusMessage('Key cleared from local vault.');
    } else {
      setStatusMessage('Saved locally on this PC. Testing connection recommended.');
    }
  };

  const handleTestConnection = async (keyToTest: string) => {
    setTesting(true);
    const res = await testGeminiConnection(keyToTest, settings.model);
    setTesting(false);
    setLatencyMs(res.latencyMs || 18);
    setApiConnected(res.ok);
    setStatusMessage(res.message);
    if (res.ok) {
      sfx.approve();
      speak('Gemini Engine online and ready.');
    } else {
      sfx.killSwitch();
    }
  };

  // Floating Mini Companion Shell
  if (miniMode) {
    return (
      <MiniCompanion
        coreState={coreState}
        avatarMode={settings.avatarMode}
        theme={settings.theme}
        audioLevel={audioLevel}
        speaking={speaking}
        isListening={isListening}
        voiceConfirmPrompt={voiceConfirmPrompt}
        onToggleListen={toggleListen}
        onExpand={() => setMini(false)}
        onKill={handleKillSwitch}
      />
    );
  }

  return (
    <div className="ultron-grid-bg w-full h-full flex flex-col overflow-hidden relative">
      <TitleBar
        activeView={activeView}
        onSelectView={(v) => {
          setActiveView(v);
          if (v === 'overlay') setCoreState('watching');
          else if (v === 'command' && !voiceConfirmPrompt) setCoreState('idle');
        }}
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
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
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
                isListening={isListening}
                mode={mode}
                messages={messages}
                steps={steps}
                screenPreview={screenPreview}
                voiceConfirmPrompt={voiceConfirmPrompt}
                heardTranscript={heardTranscript}
                onResolveVoiceConfirm={handleResolveVoiceConfirm}
                onTriggerVoiceAskDemo={handleTriggerVoiceAskDemo}
                onLaunchSkydive={() => {
                  sfx.switchMode(false);
                  setCoreState('watching');
                  setActiveView('overlay');
                }}
                onCaptureFrame={handleCaptureFrame}
              />
            )}

            {activeView === 'overlay' && (
              <SkydiveOverlay
                theme={settings.theme}
                avatarMode={settings.avatarMode}
                mode={mode}
                audioLevel={audioLevel}
                speaking={speaking}
                isListening={isListening}
                voiceConfirmPrompt={voiceConfirmPrompt}
                heardTranscript={heardTranscript}
                onResolveVoiceConfirm={handleResolveVoiceConfirm}
                onTakeOver={() => {
                  setVoiceConfirmPrompt(null);
                  setCoreState('idle');
                  setActiveView('command');
                }}
                onTriggerVoiceAsk={handleTriggerVoiceAskDemo}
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
                settings={settings}
                onSaveKey={handleSaveKey}
                onTestConnection={handleTestConnection}
                onUpdateSettings={(partial) => setSettings((s) => ({ ...s, ...partial }))}
                onSaveAndRelaunch={() => {
                  sfx.approve();
                  setCoreState('idle');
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
          isListening={isListening}
          onToggleListen={toggleListen}
          input={input}
          onInputChange={setInput}
          onSubmit={handleSubmitCommand}
          onKillSwitch={handleKillSwitch}
          busy={busy}
        />
      )}
    </div>
  );
}
