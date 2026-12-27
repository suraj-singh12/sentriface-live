'use strict';
// Camera experiment bridge: ask the main process to arm one permission request,
// report whether the camera is on, and receive stop requests (lock, sleep, quit).
const { contextBridge, ipcRenderer } = require('electron');

let stopHandler = null;
ipcRenderer.on('cam:stop', (_e, detail) => { if (stopHandler) stopHandler(detail?.reason || 'stop'); });

contextBridge.exposeInMainWorld('cameraExperiment', Object.freeze({
  arm: () => ipcRenderer.invoke('cam:arm'),
  disarm: () => ipcRenderer.invoke('cam:disarm'),
  state: (active) => ipcRenderer.invoke('cam:state', { active: active === true }),
  onStop: (fn) => { stopHandler = typeof fn === 'function' ? fn : null; },
}));
