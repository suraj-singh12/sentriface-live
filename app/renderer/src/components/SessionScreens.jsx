import { useEffect, useRef } from 'react';
import { Alert, Button } from '@mantine/core';
import { IconInfoCircle, IconLock, IconPlayerPlay } from '@tabler/icons-react';

const LOCK_COPY = {
  manual: 'Locked by request.',
  idle: 'Locked after a period of inactivity.',
  'os-lock': 'Locked because this computer was locked.',
  suspend: 'Locked because this computer went to sleep.',
  bench: 'Locked during a measurement run.',
};

export function StartScreen({ onStart, edge }) {
  return (
    <div className="session-screen">
      <div className="session-card" role="main">
        <img src="sentriface-icon-180.png" alt="" width="64" height="64" />
        <h1>SentriFace Live</h1>
        <p className="session-lede">Live camera viewing on this computer, alongside SentriFace Edge.</p>
        <Alert variant="light" color="yellow" icon={<IconInfoCircle size={18} />} title="Engineering prototype" className="session-alert">
          This build shows synthetic test cameras only. It records nothing and has no audio. Accounts will come from SentriFace Edge in a later version. {edge?.available ? '' : 'Edge sign-in is not available yet.'}
        </Alert>
        <Button size="md" leftSection={<IconPlayerPlay size={18} />} onClick={onStart} data-autofocus>Start demonstration session</Button>
        <small className="session-foot">The demonstration session acts as an administrator. It is not an Edge account.</small>
      </div>
    </div>
  );
}

export function LockScreen({ reason, onUnlock }) {
  const button = useRef(null);
  useEffect(() => { button.current?.focus(); }, []);
  return (
    <div className="lock-screen" role="dialog" aria-modal="true" aria-labelledby="lock-title">
      <div className="session-card">
        <div className="lock-icon"><IconLock size={30} stroke={1.6} /></div>
        <h1 id="lock-title">SentriFace Live is locked</h1>
        <p className="session-lede">{LOCK_COPY[reason] || 'Locked.'} Video is hidden.</p>
        <Button ref={button} size="md" onClick={onUnlock}>Resume demonstration session</Button>
        <small className="session-foot">A later version will ask for your SentriFace Edge sign-in here.</small>
      </div>
    </div>
  );
}
