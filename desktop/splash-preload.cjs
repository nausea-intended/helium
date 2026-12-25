const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('heliumSplash', {
  onStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('helium:splash-status', handler);
    return () => ipcRenderer.removeListener('helium:splash-status', handler);
  },
});
