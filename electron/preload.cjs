const { contextBridge, ipcRenderer } = require('electron');

// Pause visual work independently of the always-on live audio connection.
ipcRenderer.on('ultron:hud-hidden', (_event, hidden) => {
  document.documentElement?.toggleAttribute('data-hud-hidden', hidden);
  document.querySelectorAll('iframe[title="ULTRON 3D Holographic Humanoid"]').forEach(frame => {
    frame.contentWindow?.postMessage({hudHidden: hidden}, '*');
  });
});

contextBridge.exposeInMainWorld('ultronNative', {
  isDesktop: true,
  windowControl: (action) => ipcRenderer.invoke('ultron:window-control', action),
  setMiniMode: (mini) => ipcRenderer.invoke('ultron:set-mini-mode', mini),
  setAlwaysOnTop: (onTop) => ipcRenderer.invoke('ultron:set-always-on-top', onTop),
  updateOverlay: (payload) => ipcRenderer.invoke('ultron:overlay-update', payload),
  updateTopBar: (payload) => ipcRenderer.invoke('ultron:topbar-update', payload),
  onTopBarAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('ultron:topbar-action', handler);
    return () => ipcRenderer.removeListener('ultron:topbar-action', handler);
  },
  updatePet: (payload) => ipcRenderer.invoke('ultron:pet-update', payload),
  onPetAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('ultron:pet-action', handler);
    return () => ipcRenderer.removeListener('ultron:pet-action', handler);
  },
  connectorsList: () => ipcRenderer.invoke('ultron:connectors-list'),
  connectorSave: (id, fields) => ipcRenderer.invoke('ultron:connectors-save', { id, fields }),
  connectorToggle: (id, enabled) => ipcRenderer.invoke('ultron:connectors-toggle', { id, enabled }),
  connectorDisconnect: (id) => ipcRenderer.invoke('ultron:connectors-disconnect', id),
  connectorTest: (id) => ipcRenderer.invoke('ultron:connectors-test', id),
  connectorSignIn: (payload) => ipcRenderer.invoke('ultron:connector-signin', payload),
  connectorOpen: (payload) => ipcRenderer.invoke('ultron:connector-open', payload),
  checkForUpdates: () => ipcRenderer.invoke('ultron:update-check'),
  installUpdate: () => ipcRenderer.invoke('ultron:update-install'),
  getVersion: () => ipcRenderer.invoke('ultron:get-version'),
  onUpdateStatus: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('ultron:update-status', handler);
    return () => ipcRenderer.removeListener('ultron:update-status', handler);
  },
  saveApiKey: (key) => ipcRenderer.invoke('ultron:vault-save-key', key),
  loadApiKey: () => ipcRenderer.invoke('ultron:vault-load-key'),
  captureScreen: (opts) => ipcRenderer.invoke('ultron:capture-screen', opts),
  getDisplaySize: () => ipcRenderer.invoke('ultron:get-display-size'),
  getTelemetry: () => ipcRenderer.invoke('ultron:get-telemetry'),
  getLiveContext: (opts) => ipcRenderer.invoke('ultron:get-live-context', opts),
  onReminderAlert: (callback) => {
    const handler = (_event, alert) => callback(alert);
    ipcRenderer.on('ultron:reminder-fire', handler);
    return () => ipcRenderer.removeListener('ultron:reminder-fire', handler);
  },
  pcExec: (tool, args) => ipcRenderer.invoke('ultron:pc-exec', { tool, args }),
  onHotkey: (callback) => {
    const handler = (_event, kind) => callback(kind);
    ipcRenderer.on('ultron:hotkey', handler);
    return () => ipcRenderer.removeListener('ultron:hotkey', handler);
  },
});
