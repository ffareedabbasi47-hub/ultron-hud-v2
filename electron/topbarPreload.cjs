const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ultronTopBar', {
  sendAction: (action) => ipcRenderer.send('ultron:topbar-action', action),
  onUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('ultron:topbar-data', handler);
    return () => ipcRenderer.removeListener('ultron:topbar-data', handler);
  },
});
