const { contextBridge, ipcRenderer } = require('electron');

// Secure Preload script enforcing context isolation
contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  version: process.versions.electron,
  send: (channel, data) => {
    const validChannels = ['toMain'];
    if (validChannels.includes(channel)) {
      ipcRenderer.send(channel, data);
    }
  },
  receive: (channel, func) => {
    const validChannels = ['fromMain'];
    if (validChannels.includes(channel)) {
      ipcRenderer.on(channel, (event, ...args) => func(...args));
    }
  }
});

// Encrypted token storage for Electron desktop app (backed by OS safeStorage)
contextBridge.exposeInMainWorld('novairaSecureAuth', {
  saveTokens: (tokens) => ipcRenderer.invoke('auth:saveTokens', tokens),
  loadTokens: () => ipcRenderer.invoke('auth:loadTokens'),
  clearTokens: () => ipcRenderer.invoke('auth:clearTokens')
});
