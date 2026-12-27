// One camera tile's decode and paint pipeline.
// Encoded access units arrive on a MessagePort from the main process. WebCodecs
// decodes them (hardware where Chromium selects it). Every VideoFrame is closed
// after painting. The decode queue is bounded: when it backs up, frames are
// dropped until the next key frame. Nothing is stored.
import { readStamp, stampGeometry, unwrapWallMs } from '../../../../shared/stamp.js';
import { WebGLPainter, createPainter } from './painters.js';
import { StampBuffers } from './stamp-buffer.js';

// Absorb short stalls: each overflow forces a wait for the next key frame (up to
// one GOP of frozen video), so the bound is set by latency, not by a tiny count.
// 12 frames is 480 ms at 25 fps; a backlog that large means decoding cannot keep up.
const MAX_DECODE_QUEUE = 12;
const RING = 900;

// Wall clock for comparisons with timestamps from other processes (generator,
// worker). performance.timeOrigin + now() drifts from the wall clock on macOS.
function now() {
  return Date.now();
}

// One animation-frame loop for every tile in 'vsync' presentation. Each tile paints
// at most one frame per display refresh and holds at most two decoded frames; when
// a third arrives the oldest is closed unpainted (counted as superseded), so a
// burst after a stall never shows stale video. Normal jitter, where two frames land
// within one refresh, does not drop anything.
const vsyncTiles = new Set();
let vsyncHandle = null;
function vsyncLoop() {
  vsyncHandle = null;
  for (const tile of vsyncTiles) tile.flushPending();
  if (vsyncTiles.size) vsyncHandle = requestAnimationFrame(vsyncLoop);
}
function vsyncAdd(tile) {
  vsyncTiles.add(tile);
  if (vsyncHandle === null) vsyncHandle = requestAnimationFrame(vsyncLoop);
}

// Every live tile, so that all of them can be revived when the window is shown again.
const allTiles = new Set();
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') for (const tile of allTiles) tile.revive();
  });
}

class Ring {
  constructor(size) { this.size = size; this.values = []; }
  push(v) { this.values.push(v); if (this.values.length > this.size) this.values.shift(); }
  drain() { const v = this.values; this.values = []; return v; }
}

export class TileDecoder {
  constructor({ canvas, cameraId, measure = false, painter = '2d', preference = 'no-preference', presentation = 'immediate', onState = () => {}, onConfig = () => {}, onUnsupported = () => {} }) {
    this.canvas = canvas;
    this.cameraId = cameraId;
    this.measure = measure;
    this.preference = preference;
    this.painter = createPainter(painter, canvas);
    // Report the painter actually in use: WebGL falls back to 2D when unavailable.
    this.painterKind = this.painter instanceof WebGLPainter ? 'webgl' : '2d';
    this.requestedPainter = painter;
    this.presentation = presentation === 'vsync' ? 'vsync' : 'immediate';
    this.pendingFrames = [];
    if (this.presentation === 'vsync') vsyncAdd(this);
    this.revives = 0;
    allTiles.add(this);
    this.onState = onState;
    this.onConfig = onConfig;
    this.onUnsupported = onUnsupported;
    this.port = null;
    this.decoder = null;
    this.mode = null;
    this.config = null;
    this.needKey = true;
    this.disposed = false;
    this.lastSize = [0, 0];
    this.sampleEvery = 1;
    this.stats = this.freshStats();
    this.lastFrameCounter = null;
    this.firstPresentedAt = null;
    this.openedAt = now();
    this.pendingAcks = 0;
    this.stampBuffers = new StampBuffers();
  }

  freshStats() {
    return { presented: 0, received: 0, decodeErrors: 0, droppedQueue: 0, droppedWaitingKey: 0, gaps: 0, duplicates: 0, stampMisses: 0, superseded: 0, stampReads: 0, stampPaths: { copy: 0, canvas: 0, error: 0, format: {} }, missReasons: {}, frameInfo: null,
      lastReadIndex: null,
      latency: new Ring(RING), workerToPaint: new Ring(RING), intervals: new Ring(RING), lastPresentAt: null, openFrames: 0, maxOpenFrames: 0 };
  }

  attach(port) {
    this.port = port;
    port.onmessage = (event) => this.onMessage(event.data);
    port.start();
  }

  onMessage(msg) {
    if (this.disposed || !msg || typeof msg !== 'object') return;
    if (msg.type === 'status') this.onState(msg);
    else if (msg.type === 'config') this.configure(msg.config);
    else if (msg.type === 'chunk') this.chunk(msg);
  }

  async configure(cfg) {
    this.config = cfg;
    this.closeDecoder();
    this.needKey = true;
    if (cfg.kind === 'jpeg') {
      this.mode = 'jpeg';
      this.onConfig({ ...cfg, supported: true });
      return;
    }
    const config = { codec: cfg.codec, optimizeForLatency: true, hardwareAcceleration: this.preference };
    if (cfg.codedWidth && cfg.codedHeight) Object.assign(config, { codedWidth: cfg.codedWidth, codedHeight: cfg.codedHeight });
    let support;
    try { support = await VideoDecoder.isConfigSupported(config); } catch { support = { supported: false }; }
    if (this.disposed || this.config !== cfg) return;
    if (!support.supported) {
      this.mode = null;
      this.onConfig({ ...cfg, supported: false });
      this.onUnsupported(cfg);
      return;
    }
    this.mode = 'webcodecs';
    this.decoder = new VideoDecoder({ output: (frame) => this.present(frame), error: () => this.decodeError() });
    this.decoder.configure(config);
    this.onConfig({ ...cfg, supported: true });
  }

  // When the window is shown again, a tile that has stopped painting (no frame for
  // a second, or a closed decoder) restarts from the next key frame with a fresh
  // decoder. Tiles that kept playing are left alone, so showing the window never
  // costs a key-frame wait.
  revive() {
    if (this.disposed || !this.config) return;
    const stalled = this.stats.lastPresentAt === null || performance.now() - this.stats.lastPresentAt > 1000 || (this.mode === 'webcodecs' && this.decoder?.state !== 'configured');
    if (!stalled) return;
    this.revives += 1;
    for (const f of this.pendingFrames.splice(0)) this.closeFrame(f);
    if (this.mode === 'webcodecs' || this.mode === null) this.configure(this.config);
    this.needKey = true;
    this.port?.postMessage({ type: 'need-key' });
  }

  decodeError() {
    this.stats.decodeErrors += 1;
    // A failed decoder is closed by WebCodecs. Reconfigure and wait for a key frame.
    if (this.config && !this.disposed) this.configure(this.config);
  }

  ack() {
    this.pendingAcks += 1;
    if (this.pendingAcks >= 1) {
      this.port?.postMessage({ type: 'ack', n: this.pendingAcks });
      this.pendingAcks = 0;
    }
  }

  chunk(msg) {
    this.ack();
    this.stats.received += 1;
    if (this.mode === 'jpeg') return this.jpeg(msg);
    const decoder = this.decoder;
    if (!decoder || decoder.state !== 'configured') return;
    if (this.needKey && !msg.key) { this.stats.droppedWaitingKey += 1; return; }
    if (decoder.decodeQueueSize > MAX_DECODE_QUEUE) {
      this.stats.droppedQueue += 1;
      this.needKey = true;
      this.port?.postMessage({ type: 'need-key' });
      return;
    }
    this.needKey = false;
    try {
      decoder.decode(new EncodedVideoChunk({ type: msg.key ? 'key' : 'delta', timestamp: msg.ts, data: msg.data }));
      this.pending = this.pending || new Map();
      this.pending.set(msg.ts, msg.recv);
      if (this.pending.size > 64) this.pending.delete(this.pending.keys().next().value);
    } catch {
      this.decodeError();
    }
  }

  async jpeg(msg) {
    let bitmap;
    try { bitmap = await createImageBitmap(new Blob([msg.data], { type: 'image/jpeg' })); } catch { this.stats.decodeErrors += 1; return; }
    if (this.disposed) { bitmap.close(); return; }
    const paintedAt = this.paint(bitmap, bitmap.width, bitmap.height, msg.recv, null);
    if (this.measure) {
      const index = this.stats.presented;
      const w = bitmap.width & ~1;
      const g = stampGeometry(w, bitmap.height);
      let read = null;
      try { read = this.sampleViaCanvas(bitmap, w, bitmap.height, Math.min(bitmap.height, (g.height + 2) & ~1)); } catch { read = null; }
      this.recordStamp(read, paintedAt, index);
    }
    bitmap.close();
  }

  present(frame) {
    if (this.disposed) { frame.close(); return; }
    this.stats.openFrames += 1;
    this.stats.maxOpenFrames = Math.max(this.stats.maxOpenFrames, this.stats.openFrames);
    if (this.presentation === 'vsync') {
      this.pendingFrames.push(frame);
      while (this.pendingFrames.length > 2) {
        this.closeFrame(this.pendingFrames.shift());
        this.stats.superseded += 1;
      }
      return;
    }
    this.show(frame);
  }

  flushPending() {
    const frame = this.pendingFrames.shift();
    if (!frame) return;
    if (this.disposed) { this.closeFrame(frame); return; }
    this.show(frame);
  }

  closeFrame(frame) {
    this.pending?.delete(frame.timestamp);
    frame.close();
    this.stats.openFrames -= 1;
  }

  show(frame) {
    const recv = this.pending?.get(frame.timestamp) ?? null;
    this.pending?.delete(frame.timestamp);
    const paintedAt = this.paint(frame, frame.displayWidth, frame.displayHeight, recv, frame);
    if (this.measure && this.stats.presented % this.sampleEvery === 0) {
      const index = this.stats.presented;
      this.sampleStamp(frame, paintedAt, index).finally(() => { frame.close(); this.stats.openFrames -= 1; });
    } else {
      frame.close();
      this.stats.openFrames -= 1;
    }
  }

  resize(width, height) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vw = this.lastSize[0] || width * dpr;
    const vh = this.lastSize[1] || height * dpr;
    // Never upscale beyond the video itself; keep the backing store bounded.
    const scale = Math.min(1, Math.max((width * dpr) / vw, (height * dpr) / vh));
    const w = Math.max(2, Math.round(Math.min(width * dpr, vw * scale + 1)));
    const h = Math.max(2, Math.round(Math.min(height * dpr, vh * scale + 1)));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.painter.lastRect = null;
    }
  }

  paint(source, w, h, recv) {
    if (this.lastSize[0] !== w || this.lastSize[1] !== h) {
      this.lastSize = [w, h];
      const rect = this.canvas.getBoundingClientRect();
      this.resize(rect.width, rect.height);
    }
    this.painter.draw(source, w, h);
    const t = now();
    const mono = performance.now();
    const s = this.stats;
    if (s.lastPresentAt !== null) s.intervals.push(mono - s.lastPresentAt);
    s.lastPresentAt = mono;
    s.presented += 1;
    if (recv) s.workerToPaint.push(t - recv);
    if (this.firstPresentedAt === null) {
      this.firstPresentedAt = t;
      this.onState({ type: 'status', state: 'streaming', firstFrameMs: t - this.openedAt });
    }
    return t;
  }

  async sampleStamp(frame, paintedAt, index) {
    const w = frame.displayWidth & ~1;
    const h = frame.displayHeight & ~1;
    const g = stampGeometry(w, h);
    const rh = Math.min(h, (g.height + 2) & ~1);
    let read = null;
    const paths = this.stats.stampPaths;
    const key = String(frame.format ?? 'none');
    // Geometry and colour description of the first measured frame, for diagnosing
    // unreadable stamps on hardware decoders (R-13). Numbers and enum strings only.
    if (!this.stats.frameInfo) {
      const v = frame.visibleRect;
      const cs = frame.colorSpace;
      this.stats.frameInfo = { format: frame.format ?? null, coded: [frame.codedWidth, frame.codedHeight], display: [frame.displayWidth, frame.displayHeight],
        visible: v ? [v.x, v.y, v.width, v.height] : null, fullRange: cs?.fullRange ?? null, matrix: cs?.matrix ?? null, transfer: cs?.transfer ?? null };
    }
    if (Object.keys(paths.format).length < 8 || key in paths.format) paths.format[key] = (paths.format[key] || 0) + 1;
    try {
      const format = frame.format;
      if (format && /^(I420|I420A|I422|I444|NV12)/.test(format)) {
        const high = /P1[02]$/.test(format);
        const rect = { x: 0, y: 0, width: w, height: rh };
        const buf = this.stampBuffers.take(frame.allocationSize({ rect }));
        let layout;
        try { layout = await frame.copyTo(buf, { rect }); } catch (error) { this.stampBuffers.give(buf); throw error; }
        const { offset, stride } = layout[0];
        const sample = high
          ? (x, y) => ((buf[offset + y * stride + x * 2] | (buf[offset + y * stride + x * 2 + 1] << 8)) >> 2)
          : (x, y) => buf[offset + y * stride + x];
        try { read = readStamp((x, y) => (sample(x, y) - 16) * 255 / 219, w, h, this.stats.missReasons); } finally { this.stampBuffers.give(buf); }
        paths.copy += 1;
      } else {
        read = this.sampleViaCanvas(frame, w, h, rh);
        paths.canvas += 1;
      }
    } catch {
      paths.error += 1;
      try { read = this.sampleViaCanvas(frame, w, h, rh); paths.canvas += 1; } catch { read = null; }
    }
    this.recordStamp(read, paintedAt, index);
  }

  // A frame whose stamp cannot be read is painted but unmeasured: it is counted as
  // a stamp miss, never as a dropped frame. Gaps are source frames that were never
  // painted: the counter advance minus the frames painted since the last read.
  recordStamp(read, paintedAt, index) {
    const s = this.stats;
    if (!read) { s.stampMisses += 1; return; }
    s.stampReads += 1;
    const source = unwrapWallMs(read.wallMs32, paintedAt);
    s.latency.push(paintedAt - source);
    if (this.lastFrameCounter !== null && s.lastReadIndex !== null) {
      const delta = read.frame - this.lastFrameCounter;
      const painted = index - s.lastReadIndex;
      if (delta === 0) s.duplicates += 1;
      else if (delta > 0 && delta < 10_000) s.gaps += Math.max(0, delta - painted);
      // A negative delta is a looped replay fixture or a restarted source: no gap is inferred.
    }
    this.lastFrameCounter = read.frame;
    s.lastReadIndex = index;
  }

  sampleViaCanvas(frame, w, h, rh) {
    this.probe = this.probe || new OffscreenCanvas(w, rh);
    if (this.probe.width !== w) { this.probe.width = w; this.probe.height = rh; }
    const ctx = this.probe.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(frame, 0, 0, w, rh, 0, 0, w, rh);
    const data = ctx.getImageData(0, 0, w, rh).data;
    return readStamp((x, y) => { const i = (y * w + x) * 4; return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]; }, w, h, this.stats.missReasons);
  }

  // Report and reset the interval measurements. Counters stay cumulative.
  takeStats() {
    const s = this.stats;
    return {
      cameraId: this.cameraId, codec: this.config?.codec ?? null, kind: this.config?.kind ?? null, engine: this.config?.engine ?? null,
      painter: this.painterKind, requestedPainter: this.requestedPainter, preference: this.preference, presented: s.presented, received: s.received, decodeErrors: s.decodeErrors, droppedQueue: s.droppedQueue,
      droppedWaitingKey: s.droppedWaitingKey, gaps: s.gaps, duplicates: s.duplicates, stampMisses: s.stampMisses, stampReads: s.stampReads, stampPaths: { ...s.stampPaths, format: { ...s.stampPaths.format } }, missReasons: { ...s.missReasons }, frameInfo: s.frameInfo, superseded: s.superseded, sourceFrame: this.lastFrameCounter,
      presentation: this.presentation, revives: this.revives, decoderState: this.decoder?.state ?? null, visibility: typeof document !== 'undefined' ? document.visibilityState : null, openFrames: s.openFrames,
      maxOpenFrames: s.maxOpenFrames, decodeQueueSize: this.decoder?.decodeQueueSize ?? 0, size: this.lastSize,
      latency: s.latency.drain().map((v) => Math.round(v * 10) / 10), workerToPaint: s.workerToPaint.drain().map((v) => Math.round(v * 10) / 10),
      intervals: s.intervals.drain().map((v) => Math.round(v * 10) / 10), firstPresentedAt: this.firstPresentedAt,
    };
  }

  closeDecoder() {
    if (this.decoder && this.decoder.state !== 'closed') {
      try { this.decoder.close(); } catch { /* closed */ }
    }
    this.decoder = null;
    this.pending?.clear();
  }

  // Stop decoding, release every frame and wipe the surface. Used on unmount and lock.
  dispose() {
    this.disposed = true;
    vsyncTiles.delete(this);
    allTiles.delete(this);
    for (const f of this.pendingFrames.splice(0)) this.closeFrame(f);
    this.closeDecoder();
    try { this.port?.close(); } catch { /* closed */ }
    this.port = null;
    this.painter.dispose();
  }
}
