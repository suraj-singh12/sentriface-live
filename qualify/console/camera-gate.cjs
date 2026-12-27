'use strict';
// Host side of the built-in camera experiment: decides whether Chromium may
// grant one camera request. Electron-free so it can be unit tested.
//
// A Start press arms the gate with a fresh token. The first matching video-only
// request within the arming window consumes it; any later request needs a new
// Start press. Stop, Escape, lock, sleep, window closure and quitting disarm
// it, so a request still pending at that moment is refused. While the computer
// is locked, arming itself is refused: after unlocking the owner must press
// Start again.

const ARM_WINDOW_MS = 15_000;

function createCameraGate({ now = Date.now } = {}) {
  let token = 0;
  let armedToken = 0;
  let armedAt = 0;
  let locked = false;

  return {
    arm() {
      if (locked) return { ok: false, reason: 'locked' };
      token += 1;
      armedToken = token;
      armedAt = now();
      return { ok: true, token };
    },
    disarm() {
      armedToken = 0;
      armedAt = 0;
    },
    lock() {
      locked = true;
      armedToken = 0;
      armedAt = 0;
    },
    unlock() {
      // Unlocking never re-arms: a new Start press is required.
      locked = false;
    },
    get locked() { return locked; },
    get armed() { return armedToken !== 0 && now() - armedAt < ARM_WINDOW_MS; },
    // One request, video only. Returns true at most once per arming.
    consume(mediaTypes) {
      const videoOnly = Array.isArray(mediaTypes) && mediaTypes.length === 1 && mediaTypes[0] === 'video';
      if (!videoOnly || locked || armedToken === 0 || now() - armedAt >= ARM_WINDOW_MS) return false;
      armedToken = 0;
      armedAt = 0;
      return true;
    },
  };
}

module.exports = { ARM_WINDOW_MS, createCameraGate };
