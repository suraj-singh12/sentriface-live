'use strict';
// Named operations only. Inputs are checked again in the main process.
const { contextBridge, ipcRenderer } = require('electron');

const listeners = new Set();
ipcRenderer.on('q:event', (_e, event) => { for (const fn of listeners) { try { fn(event); } catch { /* page error */ } } });

contextBridge.exposeInMainWorld('qualify', Object.freeze({
  info: () => ipcRenderer.invoke('q:info'),
  check: () => ipcRenderer.invoke('q:check'),
  run: (profile, webgl = false) => ipcRenderer.invoke('q:run', { profile: String(profile), webgl: webgl === true }),
  cancel: () => ipcRenderer.invoke('q:cancel'),
  demo: (action) => ipcRenderer.invoke('q:demo', { action: action === 'stop' ? 'stop' : 'start' }),
  sessions: () => ipcRenderer.invoke('q:sessions'),
  open: (filePath, reveal = false) => ipcRenderer.invoke('q:open', { path: String(filePath), reveal: reveal === true }),
  cleanup: () => ipcRenderer.invoke('q:cleanup'),
  camera: () => ipcRenderer.invoke('q:camera'),
  onEvent: (fn) => { if (typeof fn === 'function') listeners.add(fn); return () => listeners.delete(fn); },
}));
