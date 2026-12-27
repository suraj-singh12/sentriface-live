// Thin wrapper over the preload bridge. The page has no other way out.
import { useCallback, useEffect, useRef, useState } from 'react';

export const live = window.sentrifaceLive;

// Ports arrive as same-window messages from the preload script.
const portWaiters = new Map();
window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || data.sentrifaceLive !== 'camera-port' || typeof data.cameraId !== 'string' || !event.ports[0]) return;
  const waiter = portWaiters.get(data.cameraId);
  if (waiter) {
    portWaiters.delete(data.cameraId);
    waiter(event.ports[0]);
  } else {
    event.ports[0].close();
  }
});

export function openCameraPort(cameraId) {
  return new Promise((resolve, reject) => {
    const previous = portWaiters.get(cameraId);
    if (previous) previous(null);
    portWaiters.set(cameraId, resolve);
    live.openCamera(cameraId).then((result) => {
      if (!result || result.error) {
        portWaiters.delete(cameraId);
        reject(new Error(result?.error || 'open_failed'));
      }
    }, reject);
  });
}

export function useLiveState() {
  const [state, setState] = useState(null);
  const [statuses, setStatuses] = useState({});
  const [lockEvent, setLockEvent] = useState(null);
  const mounted = useRef(true);

  const apply = useCallback((next) => {
    if (!next || next.error || !mounted.current) return next;
    setState(next);
    setStatuses((current) => ({ ...current, ...next.statuses }));
    return next;
  }, []);

  useEffect(() => {
    mounted.current = true;
    live.getState().then(apply);
    const off = live.onEvent((event) => {
      if (event.type === 'camera-status') setStatuses((current) => ({ ...current, [event.status.id]: event.status }));
      else if (event.type === 'locked') setLockEvent({ reason: event.reason, at: performance.now() });
      else if (event.type === 'bench') window.dispatchEvent(new CustomEvent('sfl-bench', { detail: event }));
    });
    return () => { mounted.current = false; off(); };
  }, [apply]);

  return { state, statuses, apply, lockEvent };
}
