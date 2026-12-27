// Built-in camera experiment window. Video only; no recording, no capture of
// pixels, nothing leaves this window. The life cycle (including stale-start
// handling) is in camera-controller.js.
'use strict';
const api = window.cameraExperiment;
const tiles = document.getElementById('tiles');
const stats = document.getElementById('stats');
const indicator = document.getElementById('indicator');
const startBtn = document.getElementById('start');
const stopBtn = document.getElementById('stop');
let layout = 1;
let measure = null;

const camera = window.createCameraController({
  api,
  mediaDevices: navigator.mediaDevices,
  constraints: { audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } },
  onChange: ({ active, starting }) => {
    indicator.className = active ? 'cam-on' : 'cam-off';
    indicator.textContent = active ? '● Camera on' : starting ? 'Starting…' : 'Camera off';
    startBtn.disabled = active || starting;
    stopBtn.disabled = !active && !starting;
    api.state(active);
  },
});

function renderTiles() {
  measure?.stop();
  measure = null;
  tiles.className = `cam-grid g${layout}`;
  const videos = [];
  for (let i = 0; i < layout; i++) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.autoplay = true;
    v.setAttribute('aria-label', `Tile ${i + 1}`);
    if (camera.stream) v.srcObject = camera.stream;
    videos.push(v);
  }
  tiles.replaceChildren(...videos);
  if (camera.stream) startMeasure(videos);
}

// Frame timing from the first tile's presented frames (numbers only).
function startMeasure(videos) {
  const v = videos[0];
  if (!v.requestVideoFrameCallback) return;
  const intervals = [];
  let last = null; let frames = 0; let since = performance.now(); let handle = null; let running = true;
  const onFrame = (now, meta) => {
    if (!running) return;
    if (last !== null) { intervals.push(now - last); if (intervals.length > 600) intervals.shift(); }
    last = now; frames += 1;
    if (now - since >= 2000) {
      const s = [...intervals].sort((a, b) => a - b);
      const p = (q) => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(1) : '—');
      stats.textContent = `${layout} tile${layout > 1 ? 's' : ''} · ${(frames * 1000 / (now - since)).toFixed(1)} fps drawn · interval p50 ${p(0.5)} ms, p95 ${p(0.95)} ms · ${meta.width}×${meta.height} · single source, not a multi-camera test`;
      frames = 0; since = now;
    }
    handle = v.requestVideoFrameCallback(onFrame);
  };
  handle = v.requestVideoFrameCallback(onFrame);
  measure = { stop: () => { running = false; if (handle !== null) v.cancelVideoFrameCallback?.(handle); } };
}

const MESSAGES = {
  denied: 'Camera access was not allowed. Nothing was turned on.',
  locked: 'The computer is locked. Unlock it and press Start camera again.',
  cancelled: 'Starting was cancelled. The camera is off.',
  'already-active': 'The camera is already on.',
  'already-starting': 'The camera is already starting.',
  'audio-refused': 'The device offered sound, which this experiment never uses. Nothing was turned on.',
};

async function start() {
  stats.textContent = 'Asking for the camera…';
  const r = await camera.start();
  if (r.ok) { renderTiles(); return; }
  if (r.reason === 'already-active' || r.reason === 'already-starting') return;
  stats.textContent = r.reason === 'error' ? `The camera could not start (${r.name}). Nothing was turned on.` : MESSAGES[r.reason] || 'The camera did not start.';
}

function stop(reason) {
  const r = camera.stop(reason);
  for (const v of tiles.querySelectorAll('video')) v.srcObject = null;
  renderTiles();
  stats.textContent = r.released ? `Camera off (${reason}). The camera has been released.` : r.cancelledStart ? `Start cancelled (${reason}). The camera is off.` : `Camera off (${reason}).`;
}

startBtn.addEventListener('click', start);
stopBtn.addEventListener('click', () => stop('stopped'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') stop('Escape pressed'); });
for (const b of document.querySelectorAll('[data-layout]')) {
  b.addEventListener('click', () => {
    layout = Number(b.dataset.layout);
    for (const o of document.querySelectorAll('[data-layout]')) o.setAttribute('aria-pressed', String(o === b));
    renderTiles();
  });
}
api.onStop((reason) => stop(reason === 'lock-screen' ? 'computer locked' : reason === 'suspend' ? 'computer going to sleep' : reason));
window.addEventListener('pagehide', () => stop('window closed'));
renderTiles();
