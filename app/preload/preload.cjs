'use strict';
// Minimal, typed bridge. The page gets named operations only: no ipcRenderer,
// no Node, no filesystem, no shell and no generic channel. Inputs are validated
// again in the main process. Camera streams arrive as MessagePorts.
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, arg) => ipcRenderer.invoke(channel, arg);
const listeners = new Set();

ipcRenderer.on('live-event', (_event, payload) => {
  for (const fn of listeners) {
    try { fn(payload); } catch { /* listener errors stay in the page */ }
  }
});

// Ports cannot cross contextBridge as return values, so hand them to the page
// through a same-window message that the page verifies.
ipcRenderer.on('camera-port', (event, payload) => {
  const [port] = event.ports;
  if (!port || !payload || typeof payload.cameraId !== 'string') return;
  window.postMessage({ sentrifaceLive: 'camera-port', cameraId: payload.cameraId }, window.location.origin, [port]);
});

const api = {
  getState: () => invoke('live:get-state'),
  startDemoSession: () => invoke('live:start-demo'),
  endSession: () => invoke('live:end-session'),
  lock: (reason) => invoke('live:lock', String(reason)),
  unlock: () => invoke('live:unlock'),
  setWorkspace: (workspace) => invoke('live:set-workspace', workspace),
  saveCameras: (cameras) => invoke('live:save-cameras', cameras),
  openCamera: (id) => invoke('live:open-camera', String(id)),
  retryCamera: (id) => invoke('live:retry-camera', String(id)),
  decoderUnsupported: (id) => invoke('live:decoder-unsupported', String(id)),
  setFocus: (id) => invoke('live:set-focus', id === null ? null : String(id)),
  onEvent: (fn) => {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  // Refused by the main process unless this is an unpackaged bench launch.
  benchReport: (kind, payload) => invoke('live:bench-report', { kind: String(kind), payload }),
};

contextBridge.exposeInMainWorld('sentrifaceLive', Object.freeze(api));
