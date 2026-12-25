const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('heliumDesktop', {
  isElectron: true,
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke('helium:get-app-version'),
  getUpdateState: () => ipcRenderer.invoke('helium:get-update-state'),
  setUpdateRepo: (repo) => ipcRenderer.invoke('helium:set-update-repo', repo),
  checkForUpdates: () => ipcRenderer.invoke('helium:check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('helium:download-update'),
  quitAndInstall: () => ipcRenderer.invoke('helium:quit-and-install'),
  openExternal: (url) => ipcRenderer.invoke('helium:open-external', url),
  onUpdateState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('helium:update-state', handler);
    return () => ipcRenderer.removeListener('helium:update-state', handler);
  },
});
