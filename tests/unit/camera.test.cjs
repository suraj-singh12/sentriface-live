'use strict';
// Built-in camera experiment: life cycle with mocked devices and host.
// Regression for the asynchronous activation race: a stop of any kind while a
// start is waiting for permission or for the camera must invalidate that start
// and release its stream as soon as it arrives.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
// camera-controller.js is the exact browser script the camera window loads.
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../qualify/console/camera-controller.js'), 'utf8'), sandbox);
const { createCameraController } = sandbox.window;
const { createCameraGate, ARM_WINDOW_MS } = require('../../qualify/console/camera-gate.cjs');

function deferred() {
  let resolve; let reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

function fakeStream({ audio = false } = {}) {
  const mk = (kind) => {
    const listeners = {};
    return { kind, readyState: 'live', stop() { this.readyState = 'ended'; }, addEventListener(ev, fn) { listeners[ev] = fn; }, fire(ev) { listeners[ev]?.(); } };
  };
  const video = mk('video');
  const tracks = audio ? [video, mk('audio')] : [video];
  return { tracks, getTracks: () => tracks, getVideoTracks: () => tracks.filter((t) => t.kind === 'video'), getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'), live: () => tracks.some((t) => t.readyState === 'live') };
}

// A controllable host and camera: each arm() and getUserMedia() call waits until the test resolves it.
function harness() {
  const arms = [];
  const opens = [];
  const calls = { disarm: 0, constraints: [] };
  const api = { arm: () => { const d = deferred(); arms.push(d); return d.promise; }, disarm: () => { calls.disarm += 1; } };
  const mediaDevices = { getUserMedia: (c) => { calls.constraints.push(c); const d = deferred(); opens.push(d); return d.promise; } };
  const changes = [];
  const cam = createCameraController({ api, mediaDevices, constraints: { audio: false, video: true }, onChange: (c) => changes.push(c) });
  return { cam, arms, opens, calls, changes };
}
const tick = () => new Promise((r) => setImmediate(r));

test('a normal start turns the camera on with video only', async () => {
  const h = harness();
  const p = h.cam.start();
  await tick();
  h.arms[0].resolve({ ok: true });
  await tick();
  assert.deepEqual(h.calls.constraints[0], { audio: false, video: true });
  const s = fakeStream();
  h.opens[0].resolve(s);
  assert.equal((await p).ok, true);
  assert.equal(h.cam.active, true);
  h.cam.stop('stopped');
  assert.equal(s.live(), false, 'tracks stopped');
  assert.equal(h.cam.active, false);
});

for (const reason of ['stopped', 'Escape pressed', 'computer locked', 'computer going to sleep', 'window closed']) {
  test(`stop (${reason}) while the camera is opening releases the late stream and never shows it`, async () => {
    const h = harness();
    const p = h.cam.start();
    await tick();
    h.arms[0].resolve({ ok: true });
    await tick();
    const r = h.cam.stop(reason);
    assert.equal(r.cancelledStart, true);
    const s = fakeStream();
    h.opens[0].resolve(s);
    const result = await p;
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'cancelled');
    assert.equal(s.live(), false, 'stale stream released at once');
    assert.equal(h.cam.active, false);
    assert.equal(h.cam.stream, null);
    assert.ok(h.calls.disarm >= 1, 'host disarmed');
  });
}

test('stop while the host is still asking for permission cancels before the camera is opened', async () => {
  const h = harness();
  const p = h.cam.start();
  await tick();
  h.cam.stop('stopped');
  h.arms[0].resolve({ ok: true });
  const result = await p;
  assert.equal(result.reason, 'cancelled');
  assert.equal(h.opens.length, 0, 'getUserMedia never called');
});

test('overlapping starts are refused; only one camera request is ever in flight', async () => {
  const h = harness();
  const first = h.cam.start();
  assert.equal((await h.cam.start()).reason, 'already-starting');
  await tick();
  h.arms[0].resolve({ ok: true });
  await tick();
  assert.equal(h.opens.length, 1);
  h.opens[0].resolve(fakeStream());
  await first;
  assert.equal((await h.cam.start()).reason, 'already-active');
  assert.equal(h.arms.length, 1);
  h.cam.stop();
});

test('a cancelled start does not disturb a newer start', async () => {
  const h = harness();
  const old = h.cam.start();
  await tick();
  h.arms[0].resolve({ ok: true });
  await tick();
  h.cam.stop('stopped');
  const fresh = h.cam.start();
  await tick();
  h.arms[1].resolve({ ok: true });
  await tick();
  const late = fakeStream();
  h.opens[0].resolve(late); // the old request finishes last
  assert.equal((await old).reason, 'cancelled');
  assert.equal(h.cam.starting, true, 'the newer start is still in progress');
  const current = fakeStream();
  h.opens[1].resolve(current);
  assert.equal((await fresh).ok, true);
  assert.equal(h.cam.stream, current);
  assert.equal(late.live(), false);
  h.cam.stop();
});

test('refused or failed requests leave the camera off; audio is refused', async () => {
  for (const [arm, open, reason] of [[{ ok: false, reason: 'denied' }, null, 'denied'], [{ ok: false, reason: 'locked' }, null, 'locked'], [{ ok: true }, 'reject', 'error'], [{ ok: true }, 'audio', 'audio-refused']]) {
    const h = harness();
    const p = h.cam.start();
    await tick();
    h.arms[0].resolve(arm);
    await tick();
    let s = null;
    if (open === 'reject') h.opens[0].reject(Object.assign(new Error('x'), { name: 'NotReadableError' }));
    if (open === 'audio') { s = fakeStream({ audio: true }); h.opens[0].resolve(s); }
    const r = await p;
    assert.equal(r.reason, reason);
    assert.equal(h.cam.active, false);
    if (s) assert.equal(s.live(), false);
  }
});

test('a camera that ends by itself is released and not restarted', async () => {
  const h = harness();
  const p = h.cam.start();
  await tick();
  h.arms[0].resolve({ ok: true });
  await tick();
  const s = fakeStream();
  h.opens[0].resolve(s);
  await p;
  s.tracks[0].fire('ended');
  assert.equal(h.cam.active, false);
  assert.equal(h.arms.length, 1, 'no automatic restart');
});

test('the host gate grants one video-only request per Start press, never while locked', () => {
  let t = 1000;
  const g = createCameraGate({ now: () => t });
  assert.equal(g.consume(['video']), false, 'not armed');
  assert.equal(g.arm().ok, true);
  assert.equal(g.consume(['audio', 'video']), false, 'microphone never');
  assert.equal(g.consume(['audio']), false);
  assert.equal(g.consume(['video']), true);
  assert.equal(g.consume(['video']), false, 'one request per arming');
  g.arm();
  t += ARM_WINDOW_MS;
  assert.equal(g.consume(['video']), false, 'arming expires');
  g.arm();
  g.disarm();
  assert.equal(g.consume(['video']), false, 'stop disarms a pending request');
  g.arm();
  g.lock();
  assert.equal(g.consume(['video']), false, 'lock disarms');
  assert.equal(g.arm().reason, 'locked', 'no arming while locked');
  g.unlock();
  assert.equal(g.consume(['video']), false, 'unlocking never re-arms');
  assert.equal(g.arm().ok, true, 'explicit Start after unlocking');
  assert.equal(g.consume(['video']), true);
});
