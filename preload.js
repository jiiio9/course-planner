/**
 * preload.js — 向页面安全地暴露文件对话框接口
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('xk', {
  saveJSON: (json) => ipcRenderer.invoke('xk:save-json', json),
  loadJSON: () => ipcRenderer.invoke('xk:load-json'),
});
