// Secure Electron Preload Bridge for 7TeenPOS Desktop
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPos', {
  isElectron: true,
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('desktop:get-version'),
  listPrinters: () => ipcRenderer.invoke('desktop:list-printers'),
  printSilent: (opts) => ipcRenderer.invoke('desktop:print-silent', opts),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  getWifiInfo: () => ipcRenderer.invoke('desktop:get-wifi-info'),
});
