'use strict';
// Measurement control for unpackaged bench launches only (`--bench=stdio`).
// The harness listens on a private local pipe (Windows named pipe or Unix
// socket) named in SFL_BENCH_PIPE; this process connects to it. One JSON
// command per line in, "SFLBENCH " lines out. No TCP. Not present in normal use.
// Electron's stdout is not reliable on Windows, which is why stdio is not used.
const { app, powerMonitor, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const net = require('node:net');
const { execFile } = require('node:child_process');
const { parseIoClients, otherDecoderClients } = require('./ioclients.cjs');

// Asynchronous on purpose: a synchronous PowerShell call here blocked the main
// process for about a second on Windows and caused the frame drops it measured.
function childPidsOf(parents) {
  if (!parents.length) return Promise.resolve([]);
  return new Promise((resolve) => {
    const done = (error, stdout) => resolve(error ? [] : stdout);
    if (process.platform === 'win32') {
      const filter = parents.map((p) => `ParentProcessId=${p}`).join(' or ');
      execFile('powershell.exe', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "${filter}").ProcessId`], { encoding: 'utf8', windowsHide: true },
        (e, out) => done(e, String(out || '').split(/\s+/).filter(Boolean).map(Number)));
    } else {
      const set = new Set(parents);
      execFile('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' },
        (e, out) => done(e, String(out || '').split('\n').map((l) => l.trim().split(/\s+/).map(Number)).filter(([, pp]) => set.has(pp)).map(([p]) => p)));
    }
  });
}

function create(host, mode) {
  if (mode !== 'stdio' || app.isPackaged) throw new Error('bench mode requires an unpackaged stdio launch');
  let pidusage = null;
  try { pidusage = require('pidusage'); } catch { /* optional */ }
  const t0 = Date.now();
  const marks = [];
  const notes = [];
  const transitions = [];
  const pending = new Map();
  let nextId = 1;
  let collecting = null;
  let latestTiles = [];
  const childCache = new Map();

  const pipePath = process.env.SFL_BENCH_PIPE;
  if (!pipePath) throw new Error('SFL_BENCH_PIPE is required in bench mode');
  const channel = net.connect(pipePath);
  channel.setNoDelay?.(true);
  channel.on('error', () => { if (!host.closing) app.quit(); });
  const out = (record) => { if (!channel.destroyed) channel.write(`SFLBENCH ${JSON.stringify(record)}\n`); };
  const at = () => Date.now() - t0;

  function mark(name, extra = {}) {
    const m = { name, at: at(), wall: Date.now(), ...extra };
    marks.push(m);
    out({ type: 'mark', ...m });
  }

  function note(kind, data) {
    notes.push({ kind, at: at(), ...data });
    if (notes.length > 2000) notes.shift();
  }

  // Events that can invalidate a measurement window: sleep, screen lock, display
  // changes (a remote-desktop connection usually adds, removes or resizes a display),
  // power source changes, graphics process loss and graphics feature changes.
  // Counts, sizes and reasons only; no window titles, names or contents.
  const hostEvents = [];
  const hostEvent = (kind, data = {}) => { hostEvents.push({ kind, wall: Date.now(), ...data }); if (hostEvents.length > 1000) hostEvents.shift(); };
  for (const name of ['suspend', 'resume', 'lock-screen', 'unlock-screen', 'on-ac', 'on-battery', 'thermal-state-change', 'speed-limit-change']) {
    try { powerMonitor.on(name, (e) => hostEvent(name, e && typeof e === 'object' ? { state: e.state ?? e.limit ?? null } : {})); } catch { /* not on this platform */ }
  }
  const displays = () => screen.getAllDisplays().map((d) => ({ w: d.size.width, h: d.size.height, scale: d.scaleFactor, hz: d.displayFrequency ?? null }));
  app.whenReady().then(() => {
    hostEvent('displays', { displays: displays() });
    for (const name of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(name, () => hostEvent(name, { displays: displays() }));
  });
  let gpuStatus = null;
  app.on('gpu-info-update', () => {
    const next = JSON.stringify(app.getGPUFeatureStatus());
    if (gpuStatus !== null && next !== gpuStatus) hostEvent('gpu-feature-change', { featureStatus: JSON.parse(next) });
    gpuStatus = next;
  });
  app.on('child-process-gone', (_e, d) => hostEvent('child-process-gone', { type: d.type, reason: d.reason }));

  function status(s) {
    transitions.push({ id: s.id, state: s.state, reason: s.reason, wall: Date.now() });
    if (transitions.length > 5000) transitions.shift();
  }

  function report(value) {
    if (value.kind === 'tiles') {
      latestTiles = value.payload.tiles;
      if (collecting) collecting.tiles.push(value.payload);
    } else if (value.kind === 'result') {
      const waiter = pending.get(value.payload.id);
      if (waiter) { pending.delete(value.payload.id); waiter(value.payload.result); }
    }
  }

  function renderer(op, args = {}, timeoutMs = 15000) {
    const id = nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { pending.delete(id); resolve({ error: 'renderer_timeout' }); }, timeoutMs);
      pending.set(id, (r) => { clearTimeout(timer); resolve(r); });
      host.window?.webContents.send('live-event', { type: 'bench', id, op, args });
    });
  }

  function workerPids() {
    return Object.fromEntries([...host.sessions].map(([id, s]) => [id, s.child?.pid ?? null]));
  }

  // macOS GPU utilisation from the IOAccelerator statistics (no administrator
  // rights needed). Windows GPU engine counters are sampled by the harness.
  const gpuStats = { at: 0, pending: false, value: null };
  function refreshGpu() {
    if (process.platform !== 'darwin' || gpuStats.pending || gpuStats.at > Date.now() - 5000) return;
    gpuStats.pending = true;
    execFile('/usr/sbin/ioreg', ['-r', '-d', '1', '-c', 'IOAccelerator'], { timeout: 4000, maxBuffer: 4 << 20 }, (error, stdout) => {
      gpuStats.pending = false;
      gpuStats.at = Date.now();
      if (error) return;
      const num = (name) => { const m = new RegExp(`"${name}"=(\\d+)`).exec(stdout); return m ? Number(m[1]) : null; };
      gpuStats.value = { deviceUtilization: num('Device Utilization %'), rendererUtilization: num('Renderer Utilization %'), tilerUtilization: num('Tiler Utilization %') };
    });
  }
  // macOS, hardware-only decoding runs only: IOKit user clients held by this
  // application's processes (ioreg needs no administrator rights). Each user client
  // records the pid that opened it, so this is process-specific. Only the class
  // names opened by our own pids are kept; nothing else from the registry is stored.
  // This is a recorded observation for review, not hardware-decoding proof (D-L32).
  const ioClients = { at: 0, pending: false, value: null };
  function refreshIoClients(pids) {
    if (process.platform !== 'darwin' || host.launch.decoderPreference !== 'prefer-hardware' || ioClients.pending || ioClients.at > Date.now() - 5000) return;
    ioClients.pending = true;
    const own = new Set(pids);
    execFile('/usr/sbin/ioreg', ['-l', '-w0'], { timeout: 8000, maxBuffer: 128 << 20 }, (error, stdout) => {
      ioClients.pending = false;
      ioClients.at = Date.now();
      if (error) { ioClients.value = { error: 'ioreg_failed' }; return; }
      const text = String(stdout);
      ioClients.value = { at: Date.now(), clients: parseIoClients(text, own), otherDecoderProcesses: otherDecoderClients(text, own) };
    });
  }
  const footprint = { at: 0, pending: false, value: {} };
  const probePath = path.join(path.dirname(host.launch.workerPath), process.platform === 'win32' ? 'sentriface-live-probe.exe' : 'sentriface-live-probe');
  function refreshFootprint(pids) {
    if (footprint.pending || footprint.at > Date.now() - 5000 || !fs.existsSync(probePath)) return;
    footprint.pending = true;
    execFile(probePath, ['memory', ...pids.map(String)], { timeout: 4000, windowsHide: true }, (error, stdout) => {
      footprint.pending = false;
      footprint.at = Date.now();
      if (error) return;
      try {
        const parsed = JSON.parse(stdout);
        footprint.value = Object.fromEntries(Object.entries(parsed).map(([pid, v]) => [pid, v.private]));
      } catch { /* keep the previous answer */ }
    });
  }

  async function sample() {
    const metrics = app.getAppMetrics().map((m) => ({
      pid: m.pid, type: m.type, name: m.name || m.serviceName || null, cpu: m.cpu.percentCPUUsage,
      workingSetKiB: m.memory.workingSetSize, peakKiB: m.memory.peakWorkingSetSize, privateKiB: m.memory.privateBytes ?? null,
    }));
    // Include the worker's own children (the FFmpeg engine runs ffmpeg under it).
    // retina workers have none, so they are not looked up (a PowerShell query on Windows).
    const direct = Object.values(workerPids()).filter(Boolean);
    const withChildren = [...host.sessions.values()].filter((s) => s.camera.engine === 'ffmpeg' && s.child?.pid).map((s) => s.child.pid);
    for (const p of withChildren) {
      const cached = childCache.get(p);
      if (!cached || cached.at < Date.now() - 15000) {
        childCache.set(p, { at: Date.now(), kids: cached?.kids ?? [] });
        childPidsOf([p]).then((kids) => { childCache.set(p, { at: Date.now(), kids }); });
      }
    }
    // Workers report their own memory and CPU once a second (see worker/src/mem.rs),
    // so they are not sampled from outside. Only FFmpeg-engine children are.
    const workers = {};
    for (const s of host.sessions.values()) {
      const pid = s.child?.pid;
      const w = s.workerStats;
      if (!pid || !w || w.at < Date.now() - 3000 || w.memOfficialBytes === null) continue;
      workers[pid] = { cpu: w.cpuPercent ?? 0, memory: w.memOfficialBytes, privateBytes: w.memPrivateBytes, heapLive: w.heapLiveBytes, heapPeak: w.heapPeakBytes,
        basis: w.memOfficialBasis, privateBasis: w.memPrivateBasis, self: true };
    }
    const pids = [...direct, ...direct.flatMap((p) => childCache.get(p)?.kids ?? [])];
    const kids = pids.filter((p) => !direct.includes(p));
    if (pidusage && kids.length && process.platform !== 'win32') {
      try { Object.assign(workers, await pidusage(kids)); } catch { /* gone */ }
    }
    // macOS: Electron reports only a working set. The probe reads the physical
    // footprint (Activity Monitor's "Memory" column), refreshed every 5 s.
    if (process.platform === 'darwin') {
      refreshFootprint(metrics.map((m) => m.pid));
      for (const m of metrics) m.footprintKiB = footprint.value[m.pid] != null ? footprint.value[m.pid] / 1024 : null;
    }
    // Memory basis: Linux PSS (shared pages apportioned) where readable; otherwise
    // Electron's private bytes (Windows, macOS) or working set as a last resort.
    const pss = (pid) => {
      try { return Number(/Pss:\s+(\d+) kB/.exec(fs.readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1]); } catch { return null; }
    };
    let memoryBasis = 'workingSet';
    if (process.platform === 'linux') {
      for (const m of metrics) m.pssKiB = pss(m.pid);
      for (const pid of kids) if (workers[pid]) workers[pid].pssKiB = pss(pid);
      memoryBasis = metrics.every((m) => m.pssKiB != null) ? 'pss' : 'workingSet';
    } else if (process.platform === 'darwin' && metrics.every((m) => m.footprintKiB != null)) memoryBasis = 'footprint';
    else if (metrics.every((m) => m.privateKiB != null)) memoryBasis = 'private';
    const io = {};
    if (process.platform === 'linux') {
      for (const pid of [...metrics.map((m) => m.pid), ...pids]) {
        try {
          const text = fs.readFileSync(`/proc/${pid}/io`, 'utf8');
          io[pid] = Number(/write_bytes: (\d+)/.exec(text)[1]);
        } catch { /* gone */ }
      }
    }
    refreshGpu();
    refreshIoClients(metrics.map((m) => m.pid));
    return { wall: Date.now(), memoryBasis, gpu: gpuStats.value, ioClients: ioClients.value, metrics, workers: Object.fromEntries(Object.entries(workers).map(([pid, v]) => [pid, { cpu: v.cpu, memory: v.memory, pssKiB: v.pssKiB ?? null, privateBytes: v.privateBytes ?? null, heapLive: v.heapLive ?? null, heapPeak: v.heapPeak ?? null, self: Boolean(v.self) }])), workerPids: workerPids(), io };
  }

  async function waitStreaming(cameras, timeoutMs) {
    const start = Date.now();
    for (;;) {
      const r = await renderer('tiles');
      const tiles = r.tiles || [];
      const ready = cameras.every((id) => tiles.some((t) => t.cameraId === id && t.firstPresentedAt));
      if (ready) {
        return { ok: true, waitedMs: Date.now() - start, firstPresented: Object.fromEntries(tiles.map((t) => [t.cameraId, t.firstPresentedAt])), wall: Date.now() };
      }
      if (Date.now() - start > timeoutMs) return { ok: false, waitedMs: Date.now() - start, tiles };
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  async function presentedIncrease(cameraId, timeoutMs) {
    const first = (await renderer('tiles')).tiles?.find((t) => t.cameraId === cameraId)?.presented ?? 0;
    const start = Date.now();
    for (;;) {
      const now = (await renderer('tiles')).tiles?.find((t) => t.cameraId === cameraId)?.presented ?? 0;
      if (now > first) return Date.now();
      if (Date.now() - start > timeoutMs) return null;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  // Hardware decoding evidence available inside the application: Chromium's GPU
  // feature status, the GPU devices, and a support probe per codec and preference.
  // A decode that succeeds under prefer-hardware is recorded separately by the
  // bench. OS telemetry (Windows GPU Video Decode engine) is sampled by the harness.
  async function diagnostics() {
    const gpu = await app.getGPUInfo('basic').catch(() => null);
    const devices = gpu?.gpuDevice?.map((d) => ({ vendorId: d.vendorId, deviceId: d.deviceId, active: d.active, driverVendor: d.driverVendor || null, driverVersion: d.driverVersion || null })) ?? [];
    const probe = await renderer('decoder-probe', {}, 20000);
    return { featureStatus: app.getGPUFeatureStatus(), gpuDevices: devices, decoderSupport: probe, decoderPreference: host.launch.decoderPreference };
  }

  const commands = {
    async 'wait-renderer'({ timeoutMs = 30000 }) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const r = await renderer('tiles', {}, 1000);
        if (!r.error) return { ok: true, waitedMs: Date.now() - start };
      }
      return { ok: false };
    },
    'start-demo': () => renderer('start-demo'),
    'wait-streaming': ({ cameras, timeoutMs = 30000 }) => waitStreaming(cameras, timeoutMs),
    layout: ({ layout }) => renderer('layout', { layout }),
    fullscreen: ({ index }) => renderer('fullscreen', { index }),
    lock: () => renderer('lock'),
    unlock: () => renderer('unlock'),
    tiles: () => renderer('tiles'),
    // Latest per-tile counters as reported by the renderer (resilience diagnostics).
    'tile-stats': () => ({ tiles: latestTiles }),
    theme: ({ theme }) => renderer('theme', { theme }),
    renderer: ({ renderer: kind }) => renderer('renderer', { renderer: kind }),
    'manage-cameras': ({ open }) => renderer('manage-cameras', { open }),
    'idle-state': () => renderer('idle-state'),
    statuses: () => Object.fromEntries([...host.sessions].map(([id, s]) => [id, s.snapshot()])),
    session: () => host.session,
    events: ({ since = 0 }) => hostEvents.filter((e) => e.wall >= since),
    transitions: ({ since = 0 }) => transitions.filter((t) => t.wall >= since),
    async collect({ seconds }) {
      collecting = { tiles: [], samples: [] };
      await sample();
      const end = Date.now() + seconds * 1000;
      while (Date.now() < end) {
        await new Promise((r) => setTimeout(r, 1000));
        collecting.samples.push(await sample());
      }
      const result = collecting;
      collecting = null;
      return result;
    },
    // Minimise, restore, hide or show the window (resilience suite).
    async window({ action }) {
      const w = host.window;
      if (!w) return { error: 'no_window' };
      const t0 = Date.now();
      if (action === 'minimize') w.minimize();
      else if (action === 'restore') { w.restore(); w.focus(); }
      else if (action === 'hide') w.hide();
      else if (action === 'show') w.show();
      else return { error: 'unknown_action' };
      return { ok: true, at: t0, minimized: w.isMinimized(), visible: w.isVisible(), focused: w.isFocused() };
    },
    'save-cameras': ({ cameras }) => renderer('save-cameras', { cameras }),
    assign: ({ index, camera }) => renderer('assign', { index, camera }),
    async 'kill-worker'({ camera }) {
      const s = host.sessions.get(camera);
      if (!s?.child) return { error: 'no_worker' };
      const killedAt = Date.now();
      s.child.kill('SIGKILL');
      const resumed = await presentedIncrease(camera, 30000);
      return { killedAt, resumedAt: resumed, recoveryMs: resumed ? resumed - killedAt : null };
    },
    async 'crash-renderer'() {
      const crashedAt = Date.now();
      const phases = {};
      const wc = host.window.webContents;
      wc.once('render-process-gone', () => { phases.goneMs = Date.now() - crashedAt; });
      wc.once('did-start-loading', () => { phases.startLoadingMs = Date.now() - crashedAt; });
      wc.once('dom-ready', () => { phases.domReadyMs = Date.now() - crashedAt; });
      const loaded = new Promise((r) => host.window.webContents.once('did-finish-load', r));
      host.window.webContents.forcefullyCrashRenderer();
      await loaded;
      await new Promise((r) => setTimeout(r, 300));
      const lockedAfter = (await renderer('tiles')).lockVisible;
      return { crashedAt, reloadedAt: Date.now(), reloadMs: Date.now() - crashedAt, phases, lockedAfterReload: lockedAfter };
    },
    async screenshot({ file }) {
      const image = await host.window.webContents.capturePage();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, image.toPNG());
      return { file, size: image.getSize() };
    },
    diagnostics,
    resize: ({ width, height }) => { host.window.setContentSize(width, height); return { ok: true }; },
    sample,
    quit: () => { setTimeout(() => app.quit(), 10); return { ok: true }; },
  };

  const rl = readline.createInterface({ input: channel });
  rl.on('line', async (line) => {
    let command;
    try { command = JSON.parse(line); } catch { return out({ type: 'error', error: 'bad_command' }); }
    const fn = commands[command.cmd];
    const started = Date.now();
    let result;
    try { result = fn ? await fn(command.args || {}) : { error: 'unknown_command' }; } catch (error) { result = { error: String(error.message || error) }; }
    out({ type: 'result', seq: command.seq, cmd: command.cmd, startedAt: started, endedAt: Date.now(), result });
  });
  rl.on('close', () => { if (!host.closing) app.quit(); });

  mark('main-start', { since: host.startedAt, osSandbox: host.osSandbox, platform: process.platform, arch: process.arch, electron: process.versions.electron, chrome: process.versions.chrome });
  return {
    mark, note, status, report,
    async finish() { mark('shutdown-end', { notes: notes.slice(-50) }); },
    get latestTiles() { return latestTiles; },
  };
}

module.exports = { create };
