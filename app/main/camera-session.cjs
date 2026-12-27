'use strict';
// One supervised ingest worker per camera. Bounded forwarding to the renderer,
// restart with bounded backoff, and nothing written to disk. Electron-free so
// that it can be tested under plain Node with a fake port.
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { FrameParser } = require('./framing.cjs');

// Frames in flight to the renderer before new non-key frames are dropped.
// Each drop freezes the tile until the next key frame (up to one GOP). After a
// short stall frames arrive in a burst that the decoder clears quickly, so
// tolerate about one second of frames rather than dropping at once.
const MAX_IN_FLIGHT = 24;
const BACKOFF_MS = [500, 1000, 2000, 4000, 5000];
const PERMANENT = new Set(['unsupported_codec', 'no_video_stream', 'destination_not_allowed', 'credentials_in_url',
  'scheme_not_rtsp', 'host_not_ip_literal', 'url_invalid', 'url_too_long', 'credentials_unsupported_by_engine',
  'engine_unknown', 'config_invalid', 'decoder_unsupported']);
const PERMANENT_RETRY_MS = 60_000;
const WATCHDOG_MS = 8_000;

class CameraSession extends EventEmitter {
  constructor(camera, { workerPath, ffmpegPath = null, scope = 'loopback', credentials = null, spawnImpl = spawn, now = Date.now } = {}) {
    super();
    this.camera = camera;
    this.workerPath = workerPath;
    this.ffmpegPath = ffmpegPath;
    this.scope = scope;
    this.credentials = credentials;
    this.spawnImpl = spawnImpl;
    this.now = now;
    this.state = 'idle';
    this.reason = null;
    this.child = null;
    this.port = null;
    this.config = null;
    this.paused = false;
    this.stopped = true;
    this.attempt = 0;
    this.timer = null;
    this.watchdog = null;
    this.inFlight = 0;
    this.needKey = true;
    this.counters = { received: 0, forwarded: 0, droppedBackpressure: 0, droppedPaused: 0, restarts: 0, workerDropped: 0, bytes: 0 };
    this.workerStats = null;
    this.sandbox = null;
    this.firstFrameAt = null;
    this.streamingSince = null;
    this.variant = camera.variant || 'main';
    this.switchStartedAt = null;
    this.switching = false;
    this.lastSwitchMs = null;
  }

  snapshot() {
    return { id: this.camera.id, state: this.state, reason: this.reason, attempt: this.attempt, config: this.config, counters: { ...this.counters }, variant: this.variant, lastSwitchMs: this.lastSwitchMs,
      worker: this.child ? { pid: this.child.pid, sandbox: this.sandbox } : null, workerStats: this.workerStats };
  }

  setState(state, reason = null) {
    if (this.state === state && this.reason === reason) return;
    this.state = state;
    this.reason = reason;
    this.emit('status', this.snapshot());
    this.post({ type: 'status', state, reason, attempt: this.attempt });
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.launch();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.timer = null;
    this.killWorker();
    this.setState('idle');
  }

  // Locked or hidden: nothing reaches the renderer. The worker keeps its
  // connection so resuming is fast; the host stops it after a grace period.
  pause() {
    this.paused = true;
    this.needKey = true;
  }

  resume() {
    this.paused = false;
    this.needKey = true;
  }

  attachPort(port) {
    this.detachPort();
    this.port = port;
    this.inFlight = 0;
    this.needKey = true;
    port.on('message', (event) => {
      const data = event && event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'ack' && Number.isInteger(data.n) && data.n > 0 && data.n <= 64) this.inFlight = Math.max(0, this.inFlight - data.n);
      else if (data.type === 'need-key') this.needKey = true;
    });
    port.on('close', () => { if (this.port === port) this.port = null; });
    port.start();
    this.post({ type: 'status', state: this.state, reason: this.reason, attempt: this.attempt });
    if (this.config) this.post({ type: 'config', config: this.config });
  }

  detachPort() {
    if (!this.port) return;
    const port = this.port;
    this.port = null;
    try { port.close(); } catch { /* closed */ }
  }

  post(message) {
    if (!this.port) return;
    try { this.port.postMessage(message); } catch { this.port = null; }
  }

  // Switch between main stream and substream without a visible reconnect: the tile
  // keeps its last picture until the other stream's first key frame is painted.
  switchVariant(url, variant) {
    if (this.variant === variant && this.camera.url === url) return;
    this.variant = variant;
    this.camera = { ...this.camera, url, variant };
    if (this.stopped) return;
    const old = this.child;
    this.child = null;
    clearTimeout(this.timer);
    this.stopChild(old);
    this.switchStartedAt = this.now();
    this.switching = this.state === 'streaming';
    this.attempt = 0;
    this.config = null;
    this.needKey = true;
    this.launch();
  }

  launch() {
    if (this.stopped) return;
    if (!this.switching) this.setState(this.attempt === 0 ? 'connecting' : 'reconnecting', this.reason);
    const env = {};
    if (process.platform === 'win32' && process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
    const child = this.spawnImpl(this.workerPath, [], { stdio: ['pipe', 'pipe', 'ignore'], env, windowsHide: true });
    this.child = child;
    this.sandbox = null;
    const parser = new FrameParser();
    let lastReason = null;
    child.stdout.on('data', (chunk) => {
      let messages;
      try { messages = parser.push(chunk); } catch (error) {
        lastReason = error.message;
        this.killWorker();
        return;
      }
      for (const m of messages) this.onMessage(m, (r) => { lastReason = r; });
    });
    child.on('error', () => { lastReason = lastReason || 'worker_spawn_failed'; });
    child.on('exit', () => {
      if (this.child !== child) return;
      this.child = null;
      clearTimeout(this.watchdog);
      this.scheduleRestart(lastReason || 'worker_exited');
    });
    child.stdin.on('error', () => {});
    const config = { engine: this.camera.engine, url: this.camera.url, scope: this.scope, maxQueueBytes: 4 << 20 };
    if (this.camera.engine === 'ffmpeg' && this.ffmpegPath) config.ffmpegPath = this.ffmpegPath;
    if (this.credentials) Object.assign(config, this.credentials);
    // Secrets travel only on this pipe, never in argv, environment or logs.
    child.stdin.write(`${JSON.stringify(config)}\n`);
    this.armWatchdog();
  }

  armWatchdog() {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => { if (this.child) { this.reason = 'watchdog'; this.killWorker(); } }, WATCHDOG_MS + (this.state === 'streaming' ? 0 : 12_000));
  }

  onMessage(m, setReason) {
    if (m.type === 'frame') return this.onFrame(m);
    const v = m.value;
    if (m.type === 'status') {
      if (v.state === 'sandbox') this.sandbox = Array.isArray(v.applied) ? v.applied.slice(0, 16) : [];
      else if (v.state === 'streaming') {
        // Backoff counts consecutive failures. A successful connection resets it,
        // so a single later failure (for example a worker crash) restarts quickly.
        this.streamingSince = this.now();
        this.attempt = 0;
        this.setState('streaming');
      } else if (v.state === 'error' || v.state === 'ended') setReason(typeof v.reason === 'string' ? v.reason.slice(0, 48) : 'stream_error');
    } else if (m.type === 'config') {
      this.config = {
        kind: ['h264', 'h265', 'jpeg'].includes(v.kind) ? v.kind : 'unknown',
        codec: typeof v.codec === 'string' ? v.codec.slice(0, 64) : '',
        codedWidth: Number.isInteger(v.codedWidth) ? v.codedWidth : undefined,
        codedHeight: Number.isInteger(v.codedHeight) ? v.codedHeight : undefined,
        engine: this.camera.engine,
      };
      this.needKey = true;
      this.post({ type: 'config', config: this.config });
      this.emit('status', this.snapshot());
    } else if (m.type === 'stats') {
      const num = (x) => (Number.isFinite(x) && x >= 0 ? x : null);
      const at = this.now();
      const prev = this.workerStats;
      const cpuMs = num(v.cpuMs);
      // CPU as percent of one core, from the worker's own cumulative CPU time.
      const cpuPercent = prev && prev.cpuMs !== null && cpuMs !== null && at > prev.at ? Math.max(0, (100 * (cpuMs - prev.cpuMs)) / (at - prev.at)) : null;
      this.workerStats = {
        at, framesIn: v.framesIn, dropped: v.dropped, peakQueueBytes: v.peakQueueBytes, queueBytes: num(v.queueBytes),
        memOfficialBytes: num(v.memOfficialBytes), memOfficialBasis: typeof v.memOfficialBasis === 'string' ? v.memOfficialBasis.slice(0, 16) : null,
        memPrivateBytes: num(v.memPrivateBytes), memPrivateBasis: typeof v.memPrivateBasis === 'string' ? v.memPrivateBasis.slice(0, 16) : null,
        heapLiveBytes: num(v.heapLiveBytes), heapPeakBytes: num(v.heapPeakBytes), allocations: num(v.allocations), cpuMs, cpuPercent,
      };
      this.counters.workerDropped = Number(v.dropped) || 0;
    }
  }

  onFrame(m) {
    this.counters.received += 1;
    this.counters.bytes += m.data.length;
    this.armWatchdog();
    if (this.firstFrameAt === null) this.firstFrameAt = this.now();
    if (this.paused || !this.port) {
      this.counters.droppedPaused += 1;
      this.needKey = true;
      return;
    }
    if (this.needKey && !m.key) {
      this.counters.droppedBackpressure += 1;
      return;
    }
    if (this.inFlight >= MAX_IN_FLIGHT) {
      this.counters.droppedBackpressure += 1;
      this.needKey = true;
      return;
    }
    this.needKey = false;
    if (this.switchStartedAt !== null) {
      this.lastSwitchMs = this.now() - this.switchStartedAt;
      this.switchStartedAt = null;
      this.switching = false;
      this.emit('status', this.snapshot());
    }
    this.inFlight += 1;
    this.counters.forwarded += 1;
    // A copy the renderer owns; the worker buffer is not shared.
    const data = new Uint8Array(m.data);
    this.post({ type: 'chunk', key: m.key, ts: m.timestampUs, recv: m.receivedMs, data });
  }

  scheduleRestart(reason) {
    if (this.stopped) return;
    this.switching = false;
    this.switchStartedAt = null;
    this.reason = reason;
    this.config = null;
    this.counters.restarts += 1;
    const permanent = PERMANENT.has(reason);
    const delay = permanent ? PERMANENT_RETRY_MS : BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)] * (0.8 + Math.random() * 0.4);
    this.attempt += 1;
    this.setState(permanent ? 'unsupported' : this.attempt > 3 ? 'offline' : 'reconnecting', reason);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.launch(), delay);
  }

  // The renderer cannot decode this stream. Stop and wait for a manual retry or a configuration change.
  markUnsupported(reason) {
    this.killWorker();
    this.stopped = true;
    clearTimeout(this.timer);
    this.config = null;
    this.setState('unsupported', reason);
  }

  retry() {
    this.stop();
    this.reason = null;
    this.start();
  }

  killWorker() {
    clearTimeout(this.watchdog);
    this.stopChild(this.child);
  }

  stopChild(child) {
    if (!child) return;
    try { child.stdin.end(); } catch { /* gone */ }
    // End of stdin stops the worker. Kill if it has not gone shortly afterwards.
    setTimeout(() => { if (child.exitCode === null && child.signalCode === null) { try { child.kill('SIGKILL'); } catch { /* gone */ } } }, 750).unref?.();
  }
}

module.exports = { BACKOFF_MS, CameraSession, MAX_IN_FLIGHT, PERMANENT };
