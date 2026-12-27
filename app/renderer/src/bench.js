// Measurement hooks. Active only in an unpackaged bench launch (the preload
// exposes benchReport only then). They report counters and timings, never pixels.
import { live } from './live.js';

const tiles = new Map();
const handlers = {};
let timer = null;
let enabled = false;

export function registerTile(cameraId, decoder) {
  tiles.set(cameraId, decoder);
}

export function unregisterTile(cameraId, decoder) {
  if (tiles.get(cameraId) !== decoder) return;
  // Report the final counters of a tile that is going away.
  if (enabled) live.benchReport('tiles', { at: Date.now(), mono: performance.now(), tiles: [decoder.takeStats()], final: true }).catch(() => {});
  tiles.delete(cameraId);
}

export function tileStates() {
  return [...tiles.values()].map((d) => ({ cameraId: d.cameraId, presented: d.stats.presented, firstPresentedAt: d.firstPresentedAt, painter: d.painterKind, requestedPainter: d.requestedPainter }));
}

// Whether a fresh canvas can create a WebGL context on this machine.
export function webglAvailable() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

export function setBenchHandlers(next) {
  Object.assign(handlers, next);
}

export function nextPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now()))));
}

export function startBench() {
  if (timer) return;
  enabled = true;
  timer = setInterval(() => {
    // mono: monotonic time for rates; the wall clock can be adjusted during a run.
    const payload = { at: Date.now(), mono: performance.now(), tiles: [...tiles.values()].map((d) => d.takeStats()), heap: performance.memory ? { used: performance.memory.usedJSHeapSize } : null };
    live.benchReport('tiles', payload).catch(() => {});
  }, 1000);
  window.addEventListener('sfl-bench', async (event) => {
    const { id, op, args } = event.detail;
    const handler = handlers[op];
    let result;
    try {
      result = handler ? await handler(args || {}) : { error: 'unknown_op' };
    } catch (error) {
      result = { error: String(error?.message || error) };
    }
    live.benchReport('result', { id, op, result }).catch(() => {});
  });
}

const PROBE_CODECS = {
  'h264-baseline': 'avc1.42E01F', 'h264-main': 'avc1.4D401F', 'h264-high': 'avc1.64001F', 'h264-high-1080p': 'avc1.640028',
  'h265-main': 'hvc1.1.6.L93.B0', 'h265-main10': 'hvc1.2.4.L93.B0',
};

// WebCodecs support per codec and preference. Support is not proof of use;
// the bench records actual decoding separately.
export async function probeDecoders() {
  const out = {};
  for (const [name, codec] of Object.entries(PROBE_CODECS)) {
    out[name] = { codec };
    for (const pref of ['no-preference', 'prefer-hardware', 'prefer-software']) {
      try {
        const r = await VideoDecoder.isConfigSupported({ codec, hardwareAcceleration: pref, codedWidth: 1920, codedHeight: 1080 });
        out[name][pref] = Boolean(r.supported);
      } catch { out[name][pref] = 'error'; }
    }
  }
  return out;
}
