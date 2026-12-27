'use strict';
// SentriFace Live qualification console. A small Electron window that runs the
// qualification engine, shows progress, and opens results. Sandboxed renderer,
// named operations only, no network, no camera unless the owner opens the
// separate built-in camera experiment and presses Start.
const { app, BrowserWindow, dialog, ipcMain, powerMonitor, powerSaveBlocker, session, shell, systemPreferences } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createCameraGate } = require('./camera-gate.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const ENGINE = path.join(ROOT, 'qualify', 'engine.mjs');
const NODE = process.env.SFL_NODE || 'node';
const RESULTS = process.env.SFL_RESULTS_DIR ? path.resolve(process.env.SFL_RESULTS_DIR) : path.join(ROOT, 'results');

app.setName('SentriFace Live Qualification');
// Chromium's profile data stays inside the kit folder, not in the user's Library or AppData.
app.setPath('userData', path.join(ROOT, '.kit', 'console-data'));
app.setPath('sessionData', path.join(ROOT, '.kit', 'console-data'));
app.setPath('crashDumps', path.join(ROOT, '.kit', 'console-data', 'crash'));
app.commandLine.appendSwitch('disable-features', 'MediaRouter');
if (!app.requestSingleInstanceLock()) app.exit(0);

let win = null;
let cameraWin = null;
const cameraGate = createCameraGate();
let runProc = null;
let demoProc = null;
let blocker = null;
let quitting = false;

function send(event) {
  if (win && !win.isDestroyed()) win.webContents.send('q:event', event);
}

// Run the engine and collect its "@q" events.
function engine(args, { onEvent = () => {}, stdinPipe = false } = {}) {
  const env = { ...process.env, SFL_CONSOLE_PID: String(process.pid) };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(NODE, [ENGINE, ...args, '--json'], { cwd: ROOT, env, stdio: [stdinPipe ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true });
  let buf = '';
  const events = [];
  child.stdout.on('data', (c) => {
    buf += c;
    let k;
    while ((k = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, k).trim();
      buf = buf.slice(k + 1);
      if (!line.startsWith('@q ')) continue;
      try { const e = JSON.parse(line.slice(3)); events.push(e); onEvent(e); } catch { /* partial */ }
    }
  });
  child.stderr.on('data', () => {});
  child.stdin?.on('error', () => {});
  const done = new Promise((resolve) => child.on('exit', (code) => resolve({ code, events })));
  return { child, done };
}

const fromMain = (event) => win && event.sender === win.webContents;
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, arg) => {
    // Console operations only from the console page; camera operations only from the camera window.
    const fromCamera = cameraWin && !cameraWin.isDestroyed() && event.sender === cameraWin.webContents;
    if (channel.startsWith('cam:') ? !fromCamera : !fromMain(event)) throw new Error('refused');
    return fn(arg, event);
  });
}

function profiles() {
  return import(require('node:url').pathToFileURL(path.join(ROOT, 'qualify', 'profiles.mjs')).href);
}

function registerIpc() {
  handle('q:info', async () => {
    const p = await profiles();
    const list = Object.fromEntries(Object.entries(p.PROFILES).filter(([, v]) => !v.hidden).map(([k, v]) => [k, { title: v.title, summary: v.summary, estimate: p.formatDuration(p.estimateSeconds(k)), estimateS: p.estimateSeconds(k),
      webglEstimate: v.optional?.webgl ? p.formatDuration(v.optional.webgl.estimateS) : null }]));
    // The unattended preset for this computer (Windows Complete or Mac Essential).
    const c = await import(require('node:url').pathToFileURL(path.join(ROOT, 'qualify', 'campaign.mjs')).href);
    const name = c.resolvePreset('auto');
    const campaign = name ? { preset: name, title: c.PRESETS[name].title, summary: c.PRESETS[name].summary, estimateS: c.presetEstimate(name), estimate: p.formatDuration(c.presetEstimate(name)),
      stages: c.PRESETS[name].stages.map((st) => ({ label: st.label, estimateS: c.stageEstimate(st) })) } : null;
    return { platform: process.platform, arch: process.arch, profiles: list, campaign, running: Boolean(runProc), demo: Boolean(demoProc), electron: process.versions.electron };
  });
  handle('q:check', async () => {
    const { events } = await engine(['check']).done;
    return events.find((e) => e.type === 'check') || { items: [], ready: false, error: 'The check did not complete.' };
  });
  handle('q:run', async (arg) => {
    if (runProc || demoProc) return { ok: false, reason: 'busy' };
    const profile = ['quick', 'full', 'hour', 'day', 'all'].includes(arg?.profile) ? arg.profile : null;
    if (!profile) return { ok: false, reason: 'profile' };
    const args = profile === 'all' ? ['campaign', '--preset', 'auto', '--yes'] : ['run', '--profile', profile];
    if (arg.webgl === true && profile === 'full') args.push('--webgl');
    // Keep the computer from sleeping for the length of the test; released afterwards.
    // The display may still turn off and the screen may still lock as the computer's
    // settings say: a lock is recorded in the results, never bypassed.
    blocker = powerSaveBlocker.start('prevent-app-suspension');
    const r = engine(args, { onEvent: send, stdinPipe: true });
    runProc = r.child;
    r.done.then(({ code }) => {
      runProc = null;
      if (blocker !== null && powerSaveBlocker.isStarted(blocker)) powerSaveBlocker.stop(blocker);
      blocker = null;
      send({ type: 'engine-exit', code });
      if (quitting) app.quit();
    });
    return { ok: true };
  });
  handle('q:cancel', async () => {
    if (!runProc) return { ok: false };
    try { runProc.stdin.write('cancel\n'); } catch { /* closed */ }
    return { ok: true };
  });
  handle('q:demo', async (arg) => {
    if (arg?.action === 'stop') {
      if (demoProc) { try { demoProc.stdin.write('cancel\n'); } catch { /* closed */ } }
      return { ok: true };
    }
    if (runProc || demoProc) return { ok: false, reason: 'busy' };
    const r = engine(['demo'], { onEvent: send, stdinPipe: true });
    demoProc = r.child;
    r.done.then(() => { demoProc = null; send({ type: 'demo-exit' }); });
    return { ok: true };
  });
  handle('q:sessions', async () => {
    const { events } = await engine(['list']).done;
    return events.find((e) => e.type === 'list')?.sessions || [];
  });
  handle('q:open', async (arg) => {
    // Only files inside the results folder can be opened.
    const target = path.resolve(String(arg?.path || ''));
    if (!target.startsWith(RESULTS + path.sep) || !fs.existsSync(target)) return { ok: false };
    if (arg.reveal) shell.showItemInFolder(target);
    else await shell.openPath(target);
    return { ok: true };
  });
  handle('q:cleanup', async () => {
    if (runProc) return { ok: false, reason: 'busy' };
    const { events } = await engine(['cleanup']).done;
    return events.find((e) => e.type === 'cleanup') || { stopped: 0 };
  });
  handle('q:camera', async () => {
    if (runProc) return { ok: false, reason: 'busy' };
    openCameraWindow();
    return { ok: true };
  });
  // Built-in camera experiment: the window asks once per Start press.
  handle('cam:arm', async () => {
    if (cameraGate.locked) return { ok: false, reason: 'locked' };
    // SFL_QUALIFY_TEST: automated console test with Chromium's fake camera only; never set by the launchers.
    if (process.platform === 'darwin' && process.env.SFL_QUALIFY_TEST !== '1' && systemPreferences.getMediaAccessStatus('camera') !== 'granted') {
      const granted = await systemPreferences.askForMediaAccess('camera');
      if (!granted) return { ok: false, reason: 'denied' };
    }
    // The computer may have locked while macOS was asking; arming is then refused.
    const r = cameraGate.arm();
    return r.ok ? { ok: true } : { ok: false, reason: r.reason };
  });
  handle('cam:disarm', async () => { cameraGate.disarm(); return { ok: true }; });
  handle('cam:state', async (arg) => {
    if (cameraWin && !cameraWin.isDestroyed()) cameraWin.setTitle(arg?.active ? '● Camera on · SentriFace Live camera experiment' : 'SentriFace Live camera experiment');
    send({ type: 'camera-state', active: Boolean(arg?.active) });
    return { ok: true };
  });
}

function hardenSession(ses, { allowCamera = false } = {}) {
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    // One video-only request per Start press, from the camera window only (camera-gate.cjs).
    const ok = allowCamera && permission === 'media' && cameraWin && !cameraWin.isDestroyed() && wc === cameraWin.webContents && cameraGate.consume(details?.mediaTypes);
    callback(Boolean(ok));
  });
  ses.setPermissionCheckHandler((wc, permission, _origin, details) => allowCamera && permission === 'media' && details?.mediaType === 'video' && !cameraGate.locked && Boolean(cameraWin) && wc === cameraWin.webContents);
  ses.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !/^(file|devtools|chrome-extension):/.test(details.url) && !details.url.startsWith('data:') }));
}

function guard(contents) {
  contents.on('will-navigate', (e) => e.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1120, height: 780, minWidth: 760, minHeight: 560, show: false, title: 'SentriFace Live Qualification',
    backgroundColor: '#f5f5f4', icon: path.join(ROOT, 'app', 'renderer', 'public', 'sentriface-icon-180.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, devTools: process.env.SFL_ALLOW_DEVTOOLS === '1' },
  });
  guard(win.webContents);
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('close', (e) => {
    if (!runProc || quitting) return;
    e.preventDefault();
    const choice = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Keep testing', 'Stop the test and quit'], defaultId: 0, cancelId: 0,
      message: 'A qualification test is running.', detail: 'Stopping keeps every result measured so far.' });
    if (choice === 1) { quitting = true; try { runProc.stdin.write('cancel\n'); } catch { app.quit(); } }
  });
}

function openCameraWindow() {
  if (cameraWin && !cameraWin.isDestroyed()) { cameraWin.focus(); return; }
  // A separate, non-persistent session: the camera permission exists nowhere else.
  const ses = session.fromPartition('camera-experiment');
  hardenSession(ses, { allowCamera: true });
  cameraWin = new BrowserWindow({
    width: 1100, height: 760, minWidth: 640, minHeight: 480, title: 'SentriFace Live camera experiment', backgroundColor: '#161615',
    webPreferences: { preload: path.join(__dirname, 'camera-preload.cjs'), session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false, backgroundThrottling: true },
  });
  guard(cameraWin.webContents);
  cameraWin.loadFile(path.join(__dirname, 'camera.html'));
  cameraWin.on('close', () => cameraGate.disarm());
  cameraWin.on('closed', () => { cameraWin = null; cameraGate.disarm(); send({ type: 'camera-state', active: false }); });
}

function onPower(name) {
  // A running test records sleep and wake, so its report can say which results are affected.
  if (runProc) { try { runProc.stdin.write(`power ${name}\n`); } catch { /* engine gone */ } }
  if (name === 'lock-screen' || name === 'suspend') {
    cameraGate.lock();
    stopCamera(name);
  } else {
    // Unlocking or waking allows a new Start press; it never restarts the camera.
    cameraGate.unlock();
  }
}

function stopCamera(reason) {
  // Disarm first: a permission request still in flight is refused.
  cameraGate.disarm();
  if (cameraWin && !cameraWin.isDestroyed()) cameraWin.webContents.send('cam:stop', { reason });
}

app.whenReady().then(() => {
  hardenSession(session.defaultSession);
  registerIpc();
  createWindow();
  for (const name of ['lock-screen', 'suspend', 'unlock-screen', 'resume']) powerMonitor.on(name, () => onPower(name));
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  quitting = true;
  stopCamera('quit');
  if (demoProc) { try { demoProc.stdin.write('cancel\n'); } catch { /* closed */ } }
});

// The console end-to-end test drives lock and unlock through the same path as the operating system.
module.exports = { simulatePower: (name) => onPower(name) };
