'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('tpApp', {
  copy: (html, text) => ipcRenderer.invoke('copy', html, text),
  version: () => ipcRenderer.invoke('version'),
  getStartup: () => ipcRenderer.invoke('get-startup'),
  setStartup: on => ipcRenderer.invoke('set-startup', on)
});
