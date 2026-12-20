const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ultronOverlay', {
  onUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('ultron:overlay-data', handler);
    return () => ipcRenderer.removeListener('ultron:overlay-data', handler);
  },
});
