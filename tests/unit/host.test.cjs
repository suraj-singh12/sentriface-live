'use strict';
// Host-side unit tests. Plain Node, no Electron.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { FrameParser } = require('../../app/main/framing.cjs');
const policy = require('../../app/main/policy.cjs');
const validate = require('../../app/main/validate.cjs');
const { Store } = require('../../app/main/store.cjs');
const { parseLaunch } = require('../../app/main/launch.cjs');
const { CameraSession, MAX_IN_FLIGHT } = require('../../app/main/camera-session.cjs');

function frame(key, ts, data) {
  const head = Buffer.alloc(8);
  head.write('SL', 0, 'latin1');
  head[2] = 2; head[3] = key ? 1 : 0;
  head.writeUInt32LE(16 + data.length, 4);
  const meta = Buffer.alloc(16);
  meta.writeBigInt64LE(BigInt(ts), 0);
  meta.writeDoubleLE(1234.5, 8);
  return Buffer.concat([head, meta, Buffer.from(data)]);
}
function json(type, value) {
  const body = Buffer.from(JSON.stringify(value));
  const head = Buffer.alloc(8);
  head.write('SL', 0, 'latin1'); head[2] = type; head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

test('framing parser reassembles split messages and keeps payload bytes', () => {
  const p = new FrameParser();
  const all = Buffer.concat([json(3, { state: 'streaming' }), frame(true, 40000, [0, 0, 0, 1, 0x65]), frame(false, 80000, [1, 2, 3])]);
  const out = [];
  for (let i = 0; i < all.length; i += 3) out.push(...p.push(all.subarray(i, i + 3)));
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], { type: 'status', value: { state: 'streaming' } });
  assert.equal(out[1].key, true);
  assert.equal(out[1].timestampUs, 40000);
  assert.equal(out[1].receivedMs, 1234.5);
  assert.deepEqual([...out[2].data], [1, 2, 3]);
});

test('framing parser refuses bad magic, oversize and non-object JSON', () => {
  assert.throws(() => new FrameParser().push(Buffer.from('XXXXXXXXXXXX')), /bad_magic/);
  const big = Buffer.alloc(8); big.write('SL', 0, 'latin1'); big[2] = 2; big.writeUInt32LE(64 * 1024 * 1024, 4);
  assert.throws(() => new FrameParser().push(big), /oversized/);
  assert.throws(() => new FrameParser().push(json(1, [1, 2])), /bad_json/);
  const p = new FrameParser();
  assert.throws(() => p.push(Buffer.from('ZZZZZZZZ')));
  assert.throws(() => p.push(json(3, { ok: true })), /bad_magic/, 'a failed parser stays failed');
});

test('window policy allows only the app origin and its index document', () => {
  assert.equal(policy.requestAllowed({ url: 'app://live/index.html', method: 'GET', resourceType: 'mainFrame' }), true);
  assert.equal(policy.requestAllowed({ url: 'app://live/assets/a.js', method: 'GET', resourceType: 'script' }), true);
  assert.equal(policy.requestAllowed({ url: 'https://example.com/x.js', method: 'GET', resourceType: 'script' }), false);
  assert.equal(policy.requestAllowed({ url: 'http://127.0.0.1:8554/', method: 'GET', resourceType: 'xhr' }), false);
  assert.equal(policy.requestAllowed({ url: 'file:///etc/passwd', method: 'GET', resourceType: 'mainFrame' }), false);
  assert.equal(policy.requestAllowed({ url: 'app://live/index.html', method: 'POST', resourceType: 'mainFrame' }), false);
  assert.equal(policy.requestAllowed({ url: 'app://live/other.html', method: 'GET', resourceType: 'mainFrame' }), false);
  assert.equal(policy.requestAllowed({ url: 'app://live/a', method: 'GET', resourceType: 'webSocket' }), false);
  assert.equal(policy.navigationAllowed('app://live/index.html'), true);
  assert.equal(policy.navigationAllowed('https://sentriface.in/'), false);
  assert.equal(policy.permissionAllowed('fullscreen', 'app://live/index.html'), true);
  for (const p of ['media', 'camera', 'microphone', 'notifications', 'clipboard-read', 'geolocation', 'hid', 'serial', 'usb']) {
    assert.equal(policy.permissionAllowed(p, 'app://live/index.html'), false, p);
  }
});

test('asset mapping refuses traversal and encoded separators', () => {
  const root = path.resolve('/tmp/sfl-root');
  assert.equal(policy.assetPath('app://live/index.html', root, path), path.join(root, 'index.html'));
  assert.equal(policy.assetPath('app://live/../secret', root, path), null);
  assert.equal(policy.assetPath('app://live/assets/./x.js', root, path), null);
  assert.equal(policy.assetPath('app://live/%2e%2e/%2e%2e/etc/passwd', root, path), null);
  assert.equal(policy.assetPath('app://live/a%5cb', root, path), null);
  assert.equal(policy.assetPath('app://live/', root, path), null);
  assert.equal(policy.assetPath('app://other/index.html', root, path), null);
});

test('CSP forbids remote content, connections, frames and workers', () => {
  for (const part of ["default-src 'none'", "connect-src 'none'", "frame-src 'none'", "object-src 'none'", "script-src 'self'"]) assert.ok(policy.CSP.includes(part), part);
  assert.ok(!policy.CSP.includes('unsafe-eval'));
  assert.deepEqual(policy.debugSwitches(['--inspect=9229', '--foo', '--remote-debugging-port=1']), ['--inspect=9229', '--remote-debugging-port=1']);
});

test('camera validation refuses non-loopback, credentials and unknown keys', () => {
  const good = { id: 'cam1', name: 'Front', url: 'rtsp://127.0.0.1:8554/cam1', engine: 'retina', enabled: true };
  assert.deepEqual(validate.cameras([good], 'loopback'), [{ ...good, subUrl: null }]);
  const bad = (patch, code, scope = 'loopback') => assert.throws(() => validate.cameras([{ ...good, ...patch }], scope), (e) => e.code === code || e.code.startsWith(code));
  bad({ url: 'rtsp://192.168.1.4/s' }, 'camera_url_destination');
  bad({ url: 'rtsp://user:pw@127.0.0.1/s' }, 'camera_url_credentials');
  bad({ url: 'http://127.0.0.1/s' }, 'camera_url_scheme');
  bad({ url: 'rtsp://camera.local/s' }, 'camera_url_destination', 'private');
  bad({ url: 'rtsp://8.8.8.8/s' }, 'camera_url_destination', 'private');
  bad({ engine: 'gstreamer' }, 'camera_engine');
  bad({ name: '' }, 'camera_name');
  bad({ name: 'a\u0007b' }, 'camera_name');
  bad({ extra: 1 }, 'camera_unknown');
  assert.equal(validate.cameras([{ ...good, url: 'rtsp://192.168.1.4/s' }], 'private')[0].url, 'rtsp://192.168.1.4/s');
  assert.throws(() => validate.cameras([good, good], 'loopback'), (e) => e.code === 'camera_id');
  assert.throws(() => validate.cameras(new Array(9).fill(good), 'loopback'), (e) => e.code === 'cameras');
});

test('workspace validation accepts only known layouts, cameras and settings', () => {
  const ids = new Set(['cam1', 'cam2']);
  const ws = { layout: 2, tiles: ['cam1', 'cam2', null, null], theme: 'dark', idleMinutes: 5, renderer: '2d' };
  assert.deepEqual(validate.workspace(ws, ids), { ...ws, presentation: 'immediate', streamStrategy: 'main' }, 'older workspaces get the defaults');
  assert.equal(validate.workspace({ ...ws, presentation: 'vsync', streamStrategy: 'grid-substream' }, ids).streamStrategy, 'grid-substream');
  for (const patch of [{ layout: 3 }, { tiles: ['cam9', null, null, null] }, { tiles: [] }, { theme: 'neon' }, { idleMinutes: 0 }, { renderer: 'webgpu' }, { evil: true }, { presentation: 'turbo' }, { streamStrategy: 'lowest' }]) {
    assert.throws(() => validate.workspace({ ...ws, ...patch }, ids), validate.ValidationError);
  }
  assert.throws(() => validate.lockReason('reboot'), validate.ValidationError);
  assert.throws(() => validate.benchReport({ kind: 'tiles', payload: 'x'.repeat(300 * 1024) }), validate.ValidationError);
});

test('store writes only configuration, atomically, and recovers from corrupt files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfl-store-'));
  const store = new Store(dir, { labPort: 18554 });
  const cams = store.loadCameras();
  assert.equal(cams.length, 4);
  assert.equal(cams[0].url, 'rtsp://127.0.0.1:18554/cam1');
  const ws = store.saveWorkspace({ layout: 1, tiles: ['cam2', null, null, null], theme: 'light', idleMinutes: 1, renderer: 'webgl' }, cams);
  assert.equal(new Store(dir).loadWorkspace(cams).tiles[0], 'cam2');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['cameras.json', 'workspace.json']);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'cameras.json')).mode & 0o777, 0o600);
  fs.writeFileSync(path.join(dir, 'workspace.json'), '{not json');
  assert.equal(new Store(dir).loadWorkspace(cams).layout, 4);
  assert.equal(ws.renderer, 'webgl');
});

test('the inactivity override is bounded to between 1 second and 48 hours', () => {
  const env = { SFL_WORKER: '/w' };
  assert.equal(parseLaunch(['--idle-seconds=0.2'], { packaged: false, env }).idleSeconds, 1);
  assert.equal(parseLaunch(['--idle-seconds=7800'], { packaged: false, env }).idleSeconds, 7800);
  assert.equal(parseLaunch(['--idle-seconds=999999'], { packaged: false, env }).idleSeconds, 172800);
  assert.equal(parseLaunch([], { packaged: false, env }).idleSeconds, null);
});

test('launch options refuse packaged runs, network data paths and unknown scopes', () => {
  const env = { SFL_WORKER: '/w' };
  assert.throws(() => parseLaunch([], { packaged: true, env }), /Packaged/);
  assert.throws(() => parseLaunch(['--data-dir=//server/share'], { packaged: false, env }), /network/);
  assert.throws(() => parseLaunch(['--scope=internet'], { packaged: false, env }), /Scope/);
  assert.throws(() => parseLaunch([], { packaged: false, env: {} }), /SFL_WORKER/);
  const l = parseLaunch(['--lab-port=9000', '--window=800x600'], { packaged: false, env: { ...env, SFL_LAB_USERNAME: 'u', SFL_LAB_PASSWORD: 'p' } });
  assert.equal(l.labPort, 9000);
  assert.equal(l.scope, 'loopback');
  assert.deepEqual(l.credentials, { username: 'u', password: 'p' });
});

function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stdin = new PassThrough();
  child.pid = 4242;
  child.exitCode = null;
  child.signalCode = null;
  child.written = '';
  child.stdin.on('data', (c) => { child.written += c; });
  child.kill = () => { child.exitCode = 0; setImmediate(() => child.emit('exit', 0, null)); };
  return child;
}

function fakePort() {
  const port = new EventEmitter();
  port.messages = [];
  port.postMessage = (m) => port.messages.push(m);
  port.start = () => {};
  port.close = () => port.emit('close');
  port.ack = (n) => port.emit('message', { data: { type: 'ack', n } });
  return port;
}

test('camera session sends secrets only on stdin and bounds frames in flight', async () => {
  const spawned = [];
  const session = new CameraSession({ id: 'cam1', url: 'rtsp://127.0.0.1:1/cam1', engine: 'retina' }, {
    workerPath: '/worker', credentials: { username: 'viewer', password: 'Secret-123' },
    spawnImpl: (bin, args, opts) => { const c = fakeChild(); spawned.push({ bin, args, opts, c }); return c; },
  });
  session.start();
  const { args, opts, c } = spawned[0];
  assert.deepEqual(args, []);
  assert.ok(!JSON.stringify(opts.env).includes('Secret-123'));
  assert.ok(c.written.includes('Secret-123'), 'credentials travel on stdin');
  const port = fakePort();
  session.attachPort(port);
  c.stdout.write(json(3, { state: 'streaming' }));
  c.stdout.write(json(1, { kind: 'h264', codec: 'avc1.64001f' }));
  c.stdout.write(frame(false, 1, [1]));
  await new Promise((r) => setImmediate(r));
  assert.equal(port.messages.filter((m) => m.type === 'chunk').length, 0, 'waits for a key frame');
  for (let i = 0; i < MAX_IN_FLIGHT + 14; i++) c.stdout.write(frame(i === 0, i, [i]));
  await new Promise((r) => setImmediate(r));
  assert.equal(port.messages.filter((m) => m.type === 'chunk').length, MAX_IN_FLIGHT, 'no more than the in-flight limit without acks');
  port.ack(MAX_IN_FLIGHT);
  c.stdout.write(frame(false, 100, [9]));
  c.stdout.write(frame(true, 101, [9]));
  await new Promise((r) => setImmediate(r));
  const chunks = port.messages.filter((m) => m.type === 'chunk');
  assert.equal(chunks.at(-1).key, true, 'after a drop, forwarding resumes at a key frame');
  session.pause();
  const before = chunks.length;
  c.stdout.write(frame(true, 200, [1]));
  await new Promise((r) => setImmediate(r));
  assert.equal(port.messages.filter((m) => m.type === 'chunk').length, before, 'paused sessions forward nothing');
  session.stop();
});

test('camera session restarts with bounded backoff and stops retrying unsupported streams quickly', async () => {
  const spawned = [];
  const states = [];
  const session = new CameraSession({ id: 'cam1', url: 'rtsp://127.0.0.1:1/cam1', engine: 'retina' }, {
    workerPath: '/worker', spawnImpl: () => { const c = fakeChild(); spawned.push(c); return c; },
  });
  session.on('status', (s) => states.push(`${s.state}:${s.reason ?? ''}`));
  session.start();
  spawned[0].stdout.write(json(3, { state: 'error', reason: 'connection_refused' }));
  await new Promise((r) => setImmediate(r));
  spawned[0].emit('exit', 3, null);
  assert.equal(session.state, 'reconnecting');
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(spawned.length, 2, 'first retry within the first backoff step');
  spawned[1].stdout.write(json(3, { state: 'error', reason: 'unsupported_codec' }));
  await new Promise((r) => setImmediate(r));
  spawned[1].emit('exit', 3, null);
  assert.equal(session.state, 'unsupported');
  session.markUnsupported('decoder_unsupported');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(spawned.length, 2);
  session.stop();
  assert.ok(states.includes('reconnecting:connection_refused'));
});

test('a successful connection resets the backoff so a later crash restarts quickly', async () => {
  // Regression (SL-A01a faults run): after earlier outages a killed worker waited the
  // full 5 s backoff because the attempt counter only reset after 30 s of streaming.
  const spawned = [];
  const session = new CameraSession({ id: 'cam1', url: 'rtsp://127.0.0.1:1/cam1', engine: 'retina' }, {
    workerPath: '/worker', spawnImpl: () => { const c = fakeChild(); spawned.push(c); return c; },
  });
  session.start();
  for (let i = 0; i < 4; i++) {
    const c = spawned.at(-1);
    c.stdout.write(json(3, { state: 'error', reason: 'connection_refused' }));
    await new Promise((r) => setImmediate(r));
    c.emit('exit', 3, null);
    session.launch();
  }
  assert.ok(session.attempt >= 4);
  spawned.at(-1).stdout.write(json(3, { state: 'streaming' }));
  await new Promise((r) => setImmediate(r));
  assert.equal(session.attempt, 0);
  const before = spawned.length;
  spawned.at(-1).emit('exit', null, 'SIGKILL');
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(spawned.length, before + 1, 'restarted within the first backoff step');
  session.stop();
});

test('a camera substream is optional and validated like the main stream', () => {
  const base = { id: 'cam1', name: 'Gate', url: 'rtsp://127.0.0.1:8554/cam1', engine: 'retina', enabled: true };
  assert.equal(validate.cameras([base], 'loopback')[0].subUrl, null);
  assert.equal(validate.cameras([{ ...base, subUrl: 'rtsp://127.0.0.1:8554/cam1-sub' }], 'loopback')[0].subUrl, 'rtsp://127.0.0.1:8554/cam1-sub');
  for (const subUrl of ['rtsp://10.0.0.9/sub', 'rtsp://u:p@127.0.0.1/sub', 'http://127.0.0.1/sub']) {
    assert.throws(() => validate.cameras([{ ...base, subUrl }], 'loopback'), validate.ValidationError, subUrl);
  }
  assert.equal(validate.focus(null, new Set(['cam1'])), null);
  assert.throws(() => validate.focus('cam9', new Set(['cam1'])), validate.ValidationError);
});

test('switching between main stream and substream restarts the worker at once without a visible reconnect', async () => {
  const spawned = [];
  const session = new CameraSession({ id: 'cam1', url: 'rtsp://127.0.0.1:1/cam1-sub', engine: 'retina', variant: 'sub' }, {
    workerPath: '/worker', spawnImpl: () => { const c = fakeChild(); spawned.push(c); return c; },
  });
  const states = [];
  session.on('status', (s) => states.push(s.state));
  session.start();
  const port = fakePort();
  session.attachPort(port);
  spawned[0].stdout.write(json(3, { state: 'streaming' }));
  await new Promise((r) => setImmediate(r));
  states.length = 0;
  session.switchVariant('rtsp://127.0.0.1:1/cam1', 'main');
  assert.equal(spawned.length, 2, 'new worker started immediately');
  assert.ok(JSON.parse(spawned[1].written.trim()).url.endsWith('/cam1'), 'main stream requested');
  assert.ok(!states.includes('connecting') && !states.includes('reconnecting'), 'tile keeps its picture while switching');
  spawned[0].emit('exit', 0, null);
  await new Promise((r) => setImmediate(r));
  assert.equal(session.child, spawned[1], 'the old worker exiting does not trigger a restart');
  spawned[1].stdout.write(json(3, { state: 'streaming' }));
  spawned[1].stdout.write(frame(true, 1, [1]));
  await new Promise((r) => setImmediate(r));
  assert.ok(session.lastSwitchMs !== null, 'switch time recorded at the first key frame');
  assert.equal(session.snapshot().variant, 'main');
  session.switchVariant('rtsp://127.0.0.1:1/cam1', 'main');
  assert.equal(spawned.length, 2, 'no restart when nothing changes');
  session.stop();
});

test('worker stats carry self-reported memory and CPU as percent of one core', async () => {
  let t = 1000;
  const spawned = [];
  const session = new CameraSession({ id: 'cam1', url: 'rtsp://127.0.0.1:1/cam1', engine: 'retina' }, { workerPath: '/w', now: () => t, spawnImpl: () => { const c = fakeChild(); spawned.push(c); return c; } });
  session.start();
  spawned[0].stdout.write(json(4, { framesIn: 1, dropped: 0, memOfficialBytes: 4 << 20, memOfficialBasis: 'pss', memPrivateBytes: 3 << 20, heapLiveBytes: 500000, cpuMs: 100 }));
  await new Promise((r) => setImmediate(r));
  t = 2000;
  spawned[0].stdout.write(json(4, { framesIn: 2, dropped: 0, memOfficialBytes: 4 << 20, memPrivateBytes: 3 << 20, heapLiveBytes: 500000, cpuMs: 150 }));
  await new Promise((r) => setImmediate(r));
  assert.equal(session.workerStats.cpuPercent, 5);
  assert.equal(session.workerStats.memPrivateBytes, 3 << 20);
  spawned[0].stdout.write(json(4, { framesIn: 3, memOfficialBytes: -5, cpuMs: 'x' }));
  await new Promise((r) => setImmediate(r));
  assert.equal(session.workerStats.memOfficialBytes, null, 'invalid numbers are dropped');
  session.stop();
});
