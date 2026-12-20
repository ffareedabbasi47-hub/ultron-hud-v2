const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ultronPet', {
  sendAction: (action) => ipcRenderer.send('ultron:pet-action', action),
  onUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('ultron:pet-data', handler);
    return () => ipcRenderer.removeListener('ultron:pet-data', handler);
  },
});
