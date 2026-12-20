const { contextBridge, ipcRenderer } = require('electron');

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
  saveApiKey: (key) => ipcRenderer.invoke('ultron:vault-save-key', key),
  loadApiKey: () => ipcRenderer.invoke('ultron:vault-load-key'),
  captureScreen: (opts) => ipcRenderer.invoke('ultron:capture-screen', opts),
  getDisplaySize: () => ipcRenderer.invoke('ultron:get-display-size'),
  getTelemetry: () => ipcRenderer.invoke('ultron:get-telemetry'),
  pcExec: (tool, args) => ipcRenderer.invoke('ultron:pc-exec', { tool, args }),
  onHotkey: (callback) => {
    const handler = (_event, kind) => callback(kind);
    ipcRenderer.on('ultron:hotkey', handler);
    return () => ipcRenderer.removeListener('ultron:hotkey', handler);
  },
});
