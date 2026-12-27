import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useMediaQuery } from '@mantine/hooks';
import { ActionIcon, Badge, Button, Menu, SegmentedControl, Tooltip, UnstyledButton, useMantineColorScheme } from '@mantine/core';
import {
  IconCamera, IconChevronDown, IconLayoutGrid, IconLayoutSidebar, IconLock, IconMoon, IconSettings, IconSquare, IconSun,
  IconSunMoon, IconUserCircle, IconUsers, IconColumns2, IconLogout, IconClockHour4,
} from '@tabler/icons-react';
import { live, useLiveState } from './live.js';
import { CameraTile } from './components/CameraTile.jsx';
import { LockScreen, StartScreen } from './components/SessionScreens.jsx';
import { ManageCameras } from './components/ManageCameras.jsx';
import { useIdleLock } from './useIdleLock.js';
import { nextPaint, probeDecoders, setBenchHandlers, startBench, tileStates, webglAvailable } from './bench.js';

const LAYOUTS = [
  { value: '1', label: <span className="seg-label"><IconSquare size={14} />1</span>, aria: 'One camera' },
  { value: '2', label: <span className="seg-label"><IconColumns2 size={14} />2</span>, aria: 'Two cameras' },
  { value: '4', label: <span className="seg-label"><IconLayoutGrid size={14} />4</span>, aria: 'Four cameras' },
];
const STATUS_DOT = { streaming: 'positive', connecting: 'info', reconnecting: 'warn', offline: 'critical', unsupported: 'critical', idle: 'muted' };

export function App() {
  const { state, statuses, apply, lockEvent } = useLiveState();
  const [fullscreen, setFullscreen] = useState(null);
  const [collapsedByUser, setCollapsed] = useState(false);
  // Narrow windows use the icon rail automatically; the toggle still works on wide ones.
  const narrow = useMediaQuery('(max-width: 860px)');
  const collapsed = collapsedByUser || Boolean(narrow);
  const [manageOpen, setManageOpen] = useState(false);
  const { setColorScheme } = useMantineColorScheme();
  const lockedAtRef = useRef(null);
  const [localLock, setLocalLock] = useState(null);

  const session = state?.session;
  const workspace = state?.workspace;
  const locked = Boolean(localLock) || session?.state === 'locked';
  const active = session?.state === 'active' && !locked;
  const camerasById = useMemo(() => Object.fromEntries((state?.cameras || []).map((c) => [c.id, c])), [state?.cameras]);

  useEffect(() => { if (workspace?.theme) setColorScheme(workspace.theme); }, [workspace?.theme, setColorScheme]);

  // Hide video in the same task as the request, then tell the main process.
  const lock = useCallback((reason) => {
    const started = performance.now();
    flushSync(() => { setLocalLock({ reason }); setFullscreen(null); });
    lockedAtRef.current = started;
    live.lock(reason).then(apply);
    return nextPaint().then((painted) => ({ lockToHiddenMs: painted - started, canvases: document.querySelectorAll('canvas').length }));
  }, [apply]);

  useEffect(() => {
    if (lockEvent && session?.state !== 'signed-out') {
      flushSync(() => { setLocalLock({ reason: lockEvent.reason }); setFullscreen(null); });
      live.getState().then(apply);
    }
  }, [lockEvent]); // eslint-disable-line react-hooks/exhaustive-deps

  const unlock = useCallback(async () => {
    const next = await live.unlock();
    setLocalLock(null);
    apply(next);
  }, [apply]);

  const idleSeconds = state?.idleOverrideSeconds || (workspace?.idleMinutes ?? 5) * 60;
  const idle = useIdleLock({ enabled: active, seconds: idleSeconds, onIdle: () => lock('idle') });

  const updateWorkspace = useCallback(async (patch) => {
    const next = await live.setWorkspace({ ...workspace, ...patch });
    return apply(next);
  }, [workspace, apply]);

  const setLayout = useCallback((layout) => { setFullscreen(null); return updateWorkspace({ layout }); }, [updateWorkspace]);
  const assign = useCallback((index, id) => {
    const tiles = [...workspace.tiles];
    const existing = tiles.indexOf(id);
    if (existing >= 0) tiles[existing] = tiles[index];
    tiles[index] = id;
    return updateWorkspace({ tiles });
  }, [workspace, updateWorkspace]);
  // Tell the host which camera is full screen so it can use that camera's main stream.
  const focusId = fullscreen !== null ? workspace?.tiles?.[fullscreen] ?? null : null;
  useEffect(() => { if (session && session.state !== 'signed-out') live.setFocus(focusId).catch(() => {}); }, [focusId, session?.state]);

  const toggleFullscreen = useCallback((index) => setFullscreen((current) => (current === index ? null : index)), []);

  useEffect(() => {
    const onKey = (e) => {
      if (!active) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); lock('manual'); }
      else if (e.key === 'Escape' && fullscreen !== null) setFullscreen(null);
      else if (e.altKey && ['1', '2', '4'].includes(e.key)) { e.preventDefault(); setLayout(Number(e.key)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, fullscreen, lock, setLayout]);

  useEffect(() => {
    if (!state?.bench) return;
    startBench();
    setBenchHandlers({
      'start-demo': async () => { apply(await live.startDemoSession()); return { ok: true }; },
      layout: async ({ layout }) => {
        const t0 = performance.now();
        await setLayout(layout);
        const painted = await nextPaint();
        return { layoutMs: painted - t0 };
      },
      fullscreen: async ({ index }) => {
        const t0 = performance.now();
        flushSync(() => toggleFullscreen(index));
        const painted = await nextPaint();
        return { fullscreenMs: painted - t0 };
      },
      lock: () => lock('bench'),
      unlock: async () => { const t0 = performance.now(); await unlock(); return { unlockMs: (await nextPaint()) - t0 }; },
      tiles: () => ({ tiles: tileStates(), webglAvailable: webglAvailable(), canvases: document.querySelectorAll('canvas').length, lockVisible: Boolean(document.querySelector('.lock-screen')) }),
      renderer: async ({ renderer }) => { await updateWorkspace({ renderer }); return { ok: true }; },
      'save-cameras': async ({ cameras }) => { apply(await live.saveCameras(cameras)); return { ok: true }; },
      assign: async ({ index, camera }) => { await assign(index, camera); await nextPaint(); return { ok: true }; },
      theme: async ({ theme }) => { await updateWorkspace({ theme }); await nextPaint(); return { ok: true }; },
      'manage-cameras': async ({ open }) => { setManageOpen(Boolean(open)); await nextPaint(); return { ok: true }; },
      'idle-state': () => ({ ...idle.snapshot() }),
      'decoder-probe': () => probeDecoders(),
    });
  }, [state?.bench, apply, setLayout, toggleFullscreen, lock, unlock, updateWorkspace, idle]);

  if (!state) return <div className="boot" aria-busy="true" />;
  if (session.state === 'signed-out') return <StartScreen onStart={async () => apply(await live.startDemoSession())} edge={state.edge} />;

  const visibleCount = workspace.layout;
  const tiles = workspace.tiles.slice(0, visibleCount);
  const layoutClass = fullscreen !== null ? 'grid-1' : `grid-${visibleCount}`;
  const assigned = new Set(tiles.filter(Boolean));

  return (
    <div className="live-shell" data-collapsed={collapsed || undefined}>
      <aside className="shell-sidebar" aria-label="SentriFace Live">
        <div className="shell-brand">
          <img src="sentriface-icon-64.png" alt="" width="28" height="28" />
          <div className="shell-brand-copy"><strong>SentriFace Live</strong><small>Engineering prototype</small></div>
          <Tooltip label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} position="right">
            <ActionIcon variant="subtle" color="gray" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)} disabled={Boolean(narrow)}>
              <IconLayoutSidebar size={17} />
            </ActionIcon>
          </Tooltip>
        </div>
        <nav className="shell-groups" aria-label="Cameras">
          <div className="shell-group">
            <div className="shell-group-title">Cameras</div>
            {state.cameras.map((camera) => {
              const st = statuses[camera.id]?.state || (assigned.has(camera.id) ? 'connecting' : 'idle');
              const position = tiles.indexOf(camera.id);
              return (
                <Tooltip key={camera.id} label={camera.name} position="right" disabled={!collapsed}>
                  <UnstyledButton
                    className="shell-destination" aria-current={position >= 0 ? 'true' : undefined} disabled={!camera.enabled}
                    aria-label={`${camera.name}${position >= 0 ? `, in position ${position + 1}` : ', not shown'}`}
                    onClick={() => (position >= 0 ? setFullscreen(position) : assign(firstFreeTile(tiles), camera.id))}
                  >
                    <IconCamera size={18} stroke={1.7} aria-hidden="true" />
                    <span className="shell-nav-label">{camera.name}</span>
                    <span className="camera-dot" data-tone={STATUS_DOT[position >= 0 ? st : 'idle']} aria-hidden="true" />
                  </UnstyledButton>
                </Tooltip>
              );
            })}
          </div>
          <div className="shell-group">
            <div className="shell-group-title">SentriFace Edge</div>
            <Tooltip label="Profiles open from SentriFace Edge once Edge Live Link exists. Not available in this prototype." multiline w={240} position="right">
              <div className="shell-destination" aria-disabled="true" data-unavailable="true">
                <IconUsers size={18} stroke={1.7} aria-hidden="true" />
                <span className="shell-nav-label">Profiles</span>
                <span className="shell-soon">Not available</span>
              </div>
            </Tooltip>
          </div>
        </nav>
        <Menu position="top-start" width={248}>
          <Menu.Target>
            <UnstyledButton className="shell-account" aria-label="Session and settings">
              <IconUserCircle size={24} stroke={1.5} className="shell-account-icon" aria-hidden="true" />
              <div className="shell-account-copy"><strong>Demonstration administrator</strong><small>Synthetic session · not an Edge account</small></div>
              <IconChevronDown size={15} className="shell-account-chevron" aria-hidden="true" />
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>Administrator</Menu.Label>
            <Menu.Item leftSection={<IconSettings size={16} />} onClick={() => setManageOpen(true)}>Manage cameras</Menu.Item>
            <Menu.Divider />
            <Menu.Label>Appearance</Menu.Label>
            {[['auto', 'Match system', IconSunMoon], ['light', 'Light', IconSun], ['dark', 'Dark', IconMoon]].map(([value, label, Icon]) => (
              <Menu.Item key={value} leftSection={<Icon size={16} />} rightSection={workspace.theme === value ? '✓' : null} onClick={() => updateWorkspace({ theme: value })}>{label}</Menu.Item>
            ))}
            <Menu.Divider />
            <Menu.Label>Lock automatically after</Menu.Label>
            {[1, 5, 15].map((m) => (
              <Menu.Item key={m} leftSection={<IconClockHour4 size={16} />} rightSection={workspace.idleMinutes === m ? '✓' : null} onClick={() => updateWorkspace({ idleMinutes: m })}>{m} {m === 1 ? 'minute' : 'minutes'}</Menu.Item>
            ))}
            <Menu.Divider />
            <Menu.Item leftSection={<IconLock size={16} />} onClick={() => lock('manual')}>Lock now</Menu.Item>
            <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={async () => apply(await live.endSession())}>End demonstration session</Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </aside>
      <header className="shell-toolbar">
        <h1>{fullscreen !== null && camerasById[tiles[fullscreen]] ? camerasById[tiles[fullscreen]].name : 'Live view'}</h1>
        {state.bench && <Badge variant="light" color="yellow" radius="sm" tt="none">Measurement run</Badge>}
        <Badge variant="light" color="gray" radius="sm" tt="none" className="demo-badge">Synthetic cameras</Badge>
        <SegmentedControl
          size="xs" value={String(visibleCount)} onChange={(v) => setLayout(Number(v))} aria-label="Camera layout"
          data={LAYOUTS.map((l) => ({ value: l.value, label: <span aria-label={l.aria}>{l.label}</span> }))}
        />
        <Tooltip label="Lock (Ctrl+L)">
          <Button size="xs" variant="default" leftSection={<IconLock size={15} />} onClick={() => lock('manual')}>Lock</Button>
        </Tooltip>
      </header>
      <main className={`workspace ${layoutClass}`} aria-label="Camera workspace">
        {!locked && tiles.map((id, index) => {
          if (fullscreen !== null && fullscreen !== index) return null;
          return (
            <CameraTile
              key={`${index}:${id ?? 'empty'}`} index={index} camera={id ? camerasById[id] : null} status={id ? statuses[id] : null}
              cameras={state.cameras} fullscreen={fullscreen === index} onToggleFullscreen={toggleFullscreen} onAssign={assign}
              painter={workspace.renderer} presentation={workspace.presentation} epoch={id ? state.epochs?.[id] ?? 0 : 0} measure={state.bench} active={active} preference={state.decoderPreference}
            />
          );
        })}
        {!locked && tiles.every((t) => !t) && (
          <div className="workspace-empty"><IconCamera size={30} stroke={1.4} /><strong>No cameras in this layout</strong><p>Choose a camera for each position, or ask an administrator to add cameras.</p></div>
        )}
      </main>
      {locked && <LockScreen reason={localLock?.reason || session.lockReason} onUnlock={unlock} />}
      <ManageCameras opened={manageOpen} onClose={() => setManageOpen(false)} state={state} apply={apply} />
    </div>
  );
}

function firstFreeTile(tiles) {
  const free = tiles.indexOf(null);
  return free >= 0 ? free : 0;
}
