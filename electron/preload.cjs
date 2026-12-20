const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ultronNative', {
  isDesktop: true,
  windowControl: (action) => ipcRenderer.invoke('ultron:window-control', action),
  setMiniMode: (mini) => ipcRenderer.invoke('ultron:set-mini-mode', mini),
  setAlwaysOnTop: (onTop) => ipcRenderer.invoke('ultron:set-always-on-top', onTop),
  saveApiKey: (key) => ipcRenderer.invoke('ultron:vault-save-key', key),
  loadApiKey: () => ipcRenderer.invoke('ultron:vault-load-key'),
  captureScreen: () => ipcRenderer.invoke('ultron:capture-screen'),
  getDisplaySize: () => ipcRenderer.invoke('ultron:get-display-size'),
  pcExec: (tool, args) => ipcRenderer.invoke('ultron:pc-exec', { tool, args }),
  onHotkey: (callback) => {
    const handler = (_event, kind) => callback(kind);
    ipcRenderer.on('ultron:hotkey', handler);
    return () => ipcRenderer.removeListener('ultron:hotkey', handler);
  },
});
