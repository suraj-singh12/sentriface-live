// Inactivity lock. Only operator input counts as activity: keyboard, pointer
// buttons, pointer movement, wheel and touch. Frame delivery, status updates and
// timers never reset the clock. Checked once per second on its own timer.
import { useEffect, useMemo, useRef } from 'react';

const INPUT_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart'];

export function useIdleLock({ enabled, seconds, onIdle }) {
  const last = useRef(performance.now());
  const fired = useRef(false);
  const onIdleRef = useRef(onIdle);
  onIdleRef.current = onIdle;

  useEffect(() => {
    if (!enabled) return undefined;
    last.current = performance.now();
    fired.current = false;
    const mark = () => { last.current = performance.now(); };
    for (const name of INPUT_EVENTS) window.addEventListener(name, mark, { passive: true, capture: true });
    const timer = setInterval(() => {
      if (!fired.current && performance.now() - last.current >= seconds * 1000) {
        fired.current = true;
        onIdleRef.current();
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      for (const name of INPUT_EVENTS) window.removeEventListener(name, mark, { capture: true });
    };
  }, [enabled, seconds]);

  return useMemo(() => ({ snapshot: () => ({ idleForMs: performance.now() - last.current, limitMs: seconds * 1000, fired: fired.current }) }), [seconds]);
}
