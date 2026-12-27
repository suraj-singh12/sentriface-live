'use strict';
// SentriFace Live engineering prototype · Electron main process.
// One sandboxed window, a minimal typed bridge, one supervised ingest worker per
// visible camera and no listening sockets. Synthetic demonstration session only:
// accounts and authorization will come from SentriFace Edge in a later milestone.
const { app, BrowserWindow, Menu, MessageChannelMain, ipcMain, powerMonitor, protocol, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const policy = require('./policy.cjs');
const validate = require('./validate.cjs');
const { Store } = require('./store.cjs');
const { CameraSession } = require('./camera-session.cjs');
const { parseLaunch } = require('./launch.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const RENDERER_DIR = path.join(ROOT, 'dist', 'renderer');
const PRELOAD = path.join(__dirname, '..', 'preload', 'preload.cjs');
const LOCKED_DISCONNECT_MS = 120_000;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false, stream: false } }]);

const host = {
  launch: null, store: null, cameras: [], workspace: null, focus: null, epochs: new Map(), sessions: new Map(), window: null, closing: false,
  session: { state: 'signed-out', role: null, startedAt: null }, lockTimer: null, bench: null, startedAt: Date.now(),
};

function fatal(message) {
  process.stderr.write(`SentriFace Live: ${message}\n`);
  app.exit(2);
}

function main() {
  let launch;
  try {
    launch = parseLaunch(process.argv, { packaged: app.isPackaged, env: process.env });
  } catch (error) {
    return fatal(error.message);
  }
  if (app.isPackaged) return fatal('Packaged distribution is not part of this prototype.');
  if (policy.debugSwitches(process.argv).length && !launch.allowDebug) return fatal('Inspection switches are refused.');
  host.launch = launch;
  // Chromium cannot sandbox processes when it runs as root. Only an explicitly
  // marked engineering container may continue, and every result records it.
  host.osSandbox = !(process.env.SFL_CONTAINER_NO_OS_SANDBOX === '1' && typeof process.getuid === 'function' && process.getuid() === 0);
  if (host.osSandbox) app.enableSandbox();
  app.setName('SentriFace Live');
  if (process.platform === 'win32') app.setAppUserModelId('SentriFace.Live.Prototype');
  // Mitigations only. The OS firewall is the containment boundary in installed builds.
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('no-proxy-server');
  app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
  app.commandLine.appendSwitch('disable-features', 'MediaRouter,Translate,OptimizationHints,AutofillServerCommunication,SpareRendererForSitePerProcess');
  app.commandLine.appendSwitch('disable-breakpad');
  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
  // Chromium's own profile is scratch space, swept before every launch. It never
  // holds frames (no recording, no media cache). Small Chromium bookkeeping files
  // written during exit remain until the next launch sweeps them.
  host.chromiumDir = path.join(launch.dataDir, 'chromium');
  sweep(host.chromiumDir);
  app.setPath('userData', host.chromiumDir);
  app.setPath('sessionData', host.chromiumDir);
  app.setPath('crashDumps', path.join(host.chromiumDir, 'crash'));
  if (!app.requestSingleInstanceLock()) {
    app.exit(0);
    return;
  }
  host.store = new Store(launch.dataDir, { scope: launch.scope, labPort: launch.labPort });
  host.cameras = host.store.loadCameras();
  host.workspace = host.store.loadWorkspace(host.cameras);
  app.on('second-instance', () => {
    if (!host.window) return;
    if (host.window.isMinimized()) host.window.restore();
    host.window.focus();
  });
  app.on('window-all-closed', () => shutdown('closed'));
  app.on('before-quit', (event) => {
    if (host.closing) return;
    event.preventDefault();
    shutdown('quit');
  });
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('will-navigate', (event, url) => { if (!policy.navigationAllowed(url)) event.preventDefault(); });
    contents.on('will-redirect', (event) => event.preventDefault());
    contents.on('will-frame-navigate', (event) => { if (!event.isMainFrame) event.preventDefault(); });
  });
  app.whenReady().then(ready).catch((error) => fatal(`startup failed: ${error.message}`));
}

function sweep(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 2 }); } catch { /* in use; next start retries */ }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

function lockDown(ses) {
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
  ses.webRequest.onBeforeRequest((_details, callback) => callback({ cancel: true }));
  ses.on('will-download', (event) => event.preventDefault());
}

function createAppSession() {
  // In memory: no persistent cookies, storage or HTTP cache.
  const ses = session.fromPartition('sentriface-live', { cache: false });
  ses.setProxy({ mode: 'direct' });
  ses.setPermissionRequestHandler((contents, permission, callback, details) => callback(trusted(contents) && policy.permissionAllowed(permission, details.requestingUrl)));
  ses.setPermissionCheckHandler((contents, permission, origin) => Boolean(contents) && trusted(contents) && policy.permissionAllowed(permission, origin + '/'));
  ses.setDevicePermissionHandler(() => false);
  ses.on('will-download', (event) => event.preventDefault());
  ses.webRequest.onBeforeRequest((details, callback) => {
    const allowed = policy.requestAllowed(details);
    if (!allowed) host.bench?.note('request-refused', { url: String(details.url).slice(0, 80), type: details.resourceType });
    callback({ cancel: !allowed });
  });
  ses.protocol.handle('app', (request) => serveAsset(request));
  return ses;
}

function serveAsset(request) {
  const file = request.method === 'GET' ? policy.assetPath(request.url, RENDERER_DIR, path) : null;
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Not found', { status: 404 });
  const type = policy.MIME[path.extname(file)] || 'application/octet-stream';
  return new Response(fs.readFileSync(file), {
    status: 200,
    headers: {
      'Content-Type': type, 'Content-Security-Policy': policy.CSP, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
      'Cross-Origin-Opener-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    },
  });
}

function trusted(contents) {
  return Boolean(host.window && !host.window.isDestroyed() && contents === host.window.webContents);
}

function trustedSender(event) {
  return trusted(event.sender) && event.senderFrame && event.senderFrame === host.window.webContents.mainFrame && policy.isAppUrl(event.senderFrame.url);
}

async function ready() {
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit' }] },
      { role: 'editMenu' }, { role: 'windowMenu' },
    ]));
  } else {
    Menu.setApplicationMenu(null);
  }
  lockDown(session.defaultSession);
  const ses = createAppSession();
  registerBridge();
  for (const name of ['lock-screen', 'suspend', ...(process.platform === 'darwin' ? ['user-did-resign-active'] : [])]) {
    powerMonitor.on(name, () => lockAll(name === 'suspend' ? 'suspend' : 'os-lock'));
  }
  if (host.launch.bench) {
    host.bench = require('./bench.cjs').create(host, host.launch.bench);
  }
  const win = new BrowserWindow({
    width: host.launch.width, height: host.launch.height, minWidth: 720, minHeight: 480, show: false, title: 'SentriFace Live',
    backgroundColor: '#161615', autoHideMenuBar: true,
    icon: path.join(ROOT, 'app', 'renderer', 'public', 'sentriface-icon-64.png'),
    webPreferences: {
      session: ses, preload: PRELOAD, sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false, webSecurity: true, webviewTag: false, spellcheck: false, navigateOnDragDrop: false,
      devTools: host.launch.allowDebug, safeDialogs: true, backgroundThrottling: false,
    },
  });
  host.window = win;
  win.once('ready-to-show', () => { host.bench?.mark('ready-to-show'); if (!host.launch.hidden) win.show(); });
  win.webContents.on('render-process-gone', (_event, details) => {
    host.bench?.note('renderer-gone', { reason: details.reason });
    // Never show stale video after a renderer failure: stop forwarding, then reload behind the lock.
    lockAll('manual', { silent: true });
    for (const s of host.sessions.values()) s.detachPort();
    if (!host.closing && details.reason !== 'clean-exit') setTimeout(() => !win.isDestroyed() && win.loadURL(`${policy.APP_ORIGIN}/index.html`), 300);
  });
  if (host.launch.bench) {
    // Bench runs only: surface renderer errors to the harness log (stderr).
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error' || event.level === 'warning') process.stderr.write(`[renderer ${event.level}] ${String(event.message).slice(0, 300)}\n`);
    });
  }
  win.on('closed', () => { host.window = null; });
  await win.loadURL(`${policy.APP_ORIGIN}/index.html`);
  host.bench?.mark('loaded');
}

function publicState() {
  return {
    session: host.session,
    cameras: host.cameras.map((c) => ({ ...c, url: redactUrl(c.url) })),
    cameraUrls: host.session.role === 'administrator' ? Object.fromEntries(host.cameras.map((c) => [c.id, c.url])) : {},
    workspace: host.workspace,
    statuses: Object.fromEntries([...host.sessions].map(([id, s]) => [id, s.snapshot()])),
    // Increments whenever a camera's session is recreated, so its tile asks for a new port.
    epochs: Object.fromEntries(host.epochs),
    platform: process.platform,
    versions: { electron: process.versions.electron, chrome: process.versions.chrome },
    scope: host.launch.scope,
    edge: { available: false, note: 'Edge Live Link is a proposed future integration and is not implemented.' },
    bench: Boolean(host.launch.bench),
    osSandbox: host.osSandbox,
    decoderPreference: host.launch.decoderPreference,
    idleOverrideSeconds: host.launch.idleSeconds,
  };
}

function redactUrl(raw) {
  try { const u = new URL(raw); return `rtsp://${u.host}${u.pathname}`; } catch { return ''; }
}

function emit(event) {
  if (host.window && !host.window.isDestroyed()) host.window.webContents.send('live-event', event);
}

function registerBridge() {
  const handle = (channel, fn) => ipcMain.handle(channel, async (event, ...args) => {
    if (!trustedSender(event)) throw new Error('refused');
    if (args.length > 1) throw new Error('refused');
    try {
      return await fn(args[0], event);
    } catch (error) {
      if (error instanceof validate.ValidationError) return { error: error.code };
      throw new Error('operation_failed');
    }
  });
  handle('live:get-state', () => publicState());
  handle('live:start-demo', () => {
    if (host.session.state === 'active') return publicState();
    host.session = { state: 'active', role: 'administrator', startedAt: new Date().toISOString(), demo: true };
    syncSessions();
    return publicState();
  });
  handle('live:end-session', () => {
    host.session = { state: 'signed-out', role: null, startedAt: null };
    for (const s of host.sessions.values()) s.stop();
    host.sessions.clear();
    return publicState();
  });
  handle('live:lock', (reason) => { lockAll(validate.lockReason(reason)); return publicState(); });
  handle('live:unlock', () => {
    if (host.session.state !== 'locked') return publicState();
    host.session = { ...host.session, state: 'active' };
    clearTimeout(host.lockTimer);
    for (const s of host.sessions.values()) s.resume();
    syncSessions();
    return publicState();
  });
  handle('live:set-workspace', (value) => {
    requireActive();
    host.workspace = host.store.saveWorkspace(value, host.cameras);
    syncSessions();
    return publicState();
  });
  handle('live:save-cameras', (list) => {
    requireActive();
    if (host.session.role !== 'administrator') throw new validate.ValidationError('administrator_required');
    const before = new Map(host.cameras.map((c) => [c.id, c]));
    host.cameras = host.store.saveCameras(list);
    // Only cameras whose stream settings changed are restarted. Restarting all of them
    // left unchanged tiles without a port (frozen) until the layout changed.
    const same = (a, b) => a && b && a.url === b.url && (a.subUrl ?? null) === (b.subUrl ?? null) && a.engine === b.engine && a.enabled === b.enabled;
    for (const [id, s] of host.sessions) {
      const now = host.cameras.find((c) => c.id === id);
      if (same(before.get(id), now)) { s.camera = { ...s.camera, name: now.name }; continue; }
      s.stop();
      host.sessions.delete(id);
    }
    host.workspace = host.store.saveWorkspace({ ...host.workspace, tiles: host.workspace.tiles.map((id) => (host.cameras.some((c) => c.id === id) ? id : null)) }, host.cameras);
    syncSessions();
    return publicState();
  });
  handle('live:open-camera', (id, event) => {
    requireActive();
    const cameraId = validate.cameraId(id, new Set(host.cameras.map((c) => c.id)));
    const s = host.sessions.get(cameraId);
    if (!s) return { error: 'camera_not_active' };
    const { port1, port2 } = new MessageChannelMain();
    s.attachPort(port1);
    event.sender.postMessage('camera-port', { cameraId }, [port2]);
    return { ok: true };
  });
  handle('live:retry-camera', (id) => {
    requireActive();
    const s = host.sessions.get(validate.cameraId(id, new Set(host.cameras.map((c) => c.id))));
    s?.retry();
    return { ok: Boolean(s) };
  });
  handle('live:set-focus', (id) => {
    host.focus = validate.focus(id, new Set(host.cameras.map((c) => c.id)));
    syncSessions();
    return { ok: true };
  });
  handle('live:decoder-unsupported', (id) => {
    const s = host.sessions.get(validate.cameraId(id, new Set(host.cameras.map((c) => c.id))));
    s?.markUnsupported('decoder_unsupported');
    return { ok: true };
  });
  handle('live:bench-report', (value) => {
    if (!host.bench) throw new validate.ValidationError('bench_disabled');
    host.bench.report(validate.benchReport(value));
    return { ok: true };
  });
}

function requireActive() {
  if (host.session.state !== 'active') throw new validate.ValidationError('session_not_active');
}

// Workers run only for cameras assigned to visible tiles of an active session.
function syncSessions() {
  if (host.session.state !== 'active') return;
  const visible = new Set(host.workspace.tiles.slice(0, host.workspace.layout).filter(Boolean));
  for (const [id, s] of host.sessions) {
    if (!visible.has(id)) { s.stop(); host.sessions.delete(id); }
  }
  // Grid substream strategy: cameras with a substream use it while the grid shows
  // more than one tile; the camera shown full screen always uses its main stream.
  const variantOf = (camera) => (host.workspace.streamStrategy === 'grid-substream' && camera.subUrl && visible.size > 1 && host.focus !== camera.id ? 'sub' : 'main');
  for (const camera of host.cameras) {
    if (!visible.has(camera.id) || !camera.enabled) continue;
    const variant = variantOf(camera);
    const url = variant === 'sub' ? camera.subUrl : camera.url;
    const existing = host.sessions.get(camera.id);
    if (existing) { existing.switchVariant(url, variant); continue; }
    const s = new CameraSession({ ...camera, url, variant }, {
      workerPath: host.launch.workerPath, ffmpegPath: host.launch.ffmpegPath, scope: host.launch.scope,
      credentials: host.launch.credentials,
    });
    s.on('status', (snapshot) => { emit({ type: 'camera-status', status: snapshot }); host.bench?.status(snapshot); });
    host.sessions.set(camera.id, s);
    host.epochs.set(camera.id, (host.epochs.get(camera.id) || 0) + 1);
    s.start();
  }
}

function lockAll(reason, { silent = false } = {}) {
  if (host.session.state !== 'active') return;
  host.session = { ...host.session, state: 'locked', lockReason: reason };
  // Stop forwarding before the renderer even hears about it.
  for (const s of host.sessions.values()) s.pause();
  clearTimeout(host.lockTimer);
  host.lockTimer = setTimeout(() => {
    for (const s of host.sessions.values()) s.stop();
    host.sessions.clear();
  }, host.launch.lockedDisconnectMs ?? LOCKED_DISCONNECT_MS);
  if (!silent) emit({ type: 'locked', reason });
  host.bench?.note('locked', { reason });
}

async function shutdown(reason) {
  if (host.closing) return;
  host.closing = true;
  host.bench?.mark('shutdown-start', { reason });
  for (const s of host.sessions.values()) s.stop();
  const children = [...host.sessions.values()].map((s) => s.child).filter(Boolean);
  const deadline = Date.now() + 3000;
  while (children.some((c) => c.exitCode === null && c.signalCode === null) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  host.sessions.clear();
  if (host.bench) await host.bench.finish();
  app.exit(0);
}

module.exports = { host, lockAll, shutdown, syncSessions };
main();
