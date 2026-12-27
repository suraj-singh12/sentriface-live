// Built-in camera experiment. Video only; no recording, no capture of pixels,
// nothing leaves this window. The stream is stopped on Stop, Escape, lock or
// sleep (from the main process), errors, and when the window closes.
'use strict';
const api = window.cameraExperiment;
const tiles = document.getElementById('tiles');
const stats = document.getElementById('stats');
const indicator = document.getElementById('indicator');
const startBtn = document.getElementById('start');
const stopBtn = document.getElementById('stop');
let stream = null;
let layout = 1;
let measure = null;

function setActive(active) {
  indicator.className = active ? 'cam-on' : 'cam-off';
  indicator.textContent = active ? '● Camera on' : 'Camera off';
  startBtn.disabled = active;
  stopBtn.disabled = !active;
  api.state(active);
}

function renderTiles() {
  tiles.className = `cam-grid g${layout}`;
  const videos = [];
  for (let i = 0; i < layout; i++) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.autoplay = true;
    v.setAttribute('aria-label', `Tile ${i + 1}`);
    if (stream) v.srcObject = stream;
    videos.push(v);
  }
  tiles.replaceChildren(...videos);
  if (stream) startMeasure(videos);
}

// Frame timing from the first tile's presented frames (numbers only).
function startMeasure(videos) {
  measure?.stop();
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

async function start() {
  if (stream) return;
  startBtn.disabled = true;
  stats.textContent = 'Asking for the camera…';
  const armed = await api.arm();
  if (!armed.ok) { stats.textContent = 'Camera access was not allowed. Nothing was turned on.'; startBtn.disabled = false; return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
  } catch (error) {
    stream = null;
    stats.textContent = `The camera could not start (${error.name}). Nothing was turned on.`;
    startBtn.disabled = false;
    return;
  }
  for (const track of stream.getVideoTracks()) track.addEventListener('ended', () => stop('the camera stopped'));
  setActive(true);
  renderTiles();
}

function stop(reason = 'stopped') {
  measure?.stop();
  measure = null;
  if (stream) for (const track of stream.getTracks()) track.stop();
  stream = null;
  for (const v of tiles.querySelectorAll('video')) v.srcObject = null;
  setActive(false);
  stats.textContent = `Camera off (${reason}). The camera has been released.`;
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
