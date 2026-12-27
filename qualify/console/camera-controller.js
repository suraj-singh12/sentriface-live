// Page side of the built-in camera experiment: the camera's life cycle,
// independent of the DOM so it can be unit tested with mocked devices.
//
// Every start gets a generation number. Stop (for any reason: button, Escape,
// lock, sleep, error, window closing) increments the generation, so a start
// that is still waiting for the host's permission or for the camera is
// invalidated: when its stream arrives it is stopped at once and never shown.
// Only one start can be in progress; nothing restarts on its own.
'use strict';

function createCameraController({ api, mediaDevices, constraints, onChange = () => {} }) {
  let generation = 0;
  let starting = false;
  let stream = null;

  const release = (s) => { if (s) for (const t of s.getTracks()) { try { t.stop(); } catch { /* already stopped */ } } };
  const changed = (detail) => { try { onChange({ active: Boolean(stream), starting, ...detail }); } catch { /* page error */ } };

  async function start() {
    if (stream) return { ok: false, reason: 'already-active' };
    if (starting) return { ok: false, reason: 'already-starting' };
    const gen = ++generation;
    starting = true;
    changed({ phase: 'starting' });
    const finish = (result) => {
      if (gen === generation) starting = false;
      changed({ phase: result.ok ? 'active' : 'idle', result });
      return result;
    };
    let armed;
    try { armed = await api.arm(); } catch { armed = { ok: false, reason: 'error' }; }
    if (gen !== generation) return finish({ ok: false, reason: 'cancelled' });
    if (!armed || !armed.ok) return finish({ ok: false, reason: (armed && armed.reason) || 'denied' });
    let s;
    try {
      s = await mediaDevices.getUserMedia(constraints);
    } catch (error) {
      if (gen !== generation) return finish({ ok: false, reason: 'cancelled' });
      api.disarm();
      return finish({ ok: false, reason: 'error', name: error && error.name });
    }
    if (gen !== generation) {
      // Stopped while the camera was opening: release the stale stream at once.
      release(s);
      return finish({ ok: false, reason: 'cancelled', released: true });
    }
    if (s.getAudioTracks().length) {
      release(s);
      api.disarm();
      return finish({ ok: false, reason: 'audio-refused' });
    }
    stream = s;
    for (const track of s.getVideoTracks()) track.addEventListener('ended', () => { if (stream === s) stop('the camera stopped'); });
    return finish({ ok: true, stream: s });
  }

  function stop(reason = 'stopped') {
    generation += 1;
    const wasStarting = starting;
    starting = false;
    const had = stream;
    stream = null;
    release(had);
    try { api.disarm(); } catch { /* host gone */ }
    changed({ phase: 'idle', reason, released: Boolean(had), cancelledStart: wasStarting });
    return { released: Boolean(had), cancelledStart: wasStarting };
  }

  return {
    start,
    stop,
    get stream() { return stream; },
    get starting() { return starting; },
    get active() { return Boolean(stream); },
  };
}

// A classic browser script (the package is ESM, so tests load it with vm).
window.createCameraController = createCameraController;
