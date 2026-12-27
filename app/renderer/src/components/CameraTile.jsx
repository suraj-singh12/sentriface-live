import { useEffect, useRef, useState } from 'react';
import { ActionIcon, Button, Loader, Select, Tooltip } from '@mantine/core';
import { IconAlertTriangle, IconArrowsMaximize, IconArrowsMinimize, IconPlugConnectedX, IconRefresh, IconVideoOff } from '@tabler/icons-react';
import { live, openCameraPort } from '../live.js';
import { TileDecoder } from '../media/tile-decoder.js';
import { registerTile, unregisterTile } from '../bench.js';

const STATE_COPY = {
  idle: 'Not connected',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  offline: 'Camera offline',
  streaming: 'Live',
  unsupported: 'Cannot show this stream',
};

function reasonCopy(reason) {
  switch (reason) {
    case 'connection_refused':
    case 'connection_lost':
    case 'stalled':
    case 'timeout':
    case 'watchdog':
    case 'worker_exited':
      return 'The camera stopped sending video. SentriFace Live keeps trying every few seconds.';
    case 'not_found':
      return 'The camera did not offer the configured stream. Check the stream address.';
    case 'auth_failed':
      return 'The camera refused the sign-in details. An administrator needs to check them.';
    case 'decoder_unsupported':
    case 'unsupported_codec':
      return null;
    default:
      return reason ? 'The camera connection failed. SentriFace Live keeps trying.' : null;
  }
}

export function CameraTile({ index, camera, status, cameras, fullscreen, onToggleFullscreen, onAssign, painter, presentation, epoch, measure, active, preference }) {
  const canvasRef = useRef(null);
  const decoderRef = useRef(null);
  const [tileState, setTileState] = useState({ streaming: false, config: null, unsupported: null });
  const cameraId = camera?.id ?? null;

  useEffect(() => {
    if (!cameraId || !active || !canvasRef.current) return undefined;
    let cancelled = false;
    const decoder = new TileDecoder({
      canvas: canvasRef.current, cameraId, measure, painter, presentation, preference,
      onState: (msg) => {
        if (cancelled) return;
        if (msg.state === 'streaming' && msg.firstFrameMs !== undefined) setTileState((s) => ({ ...s, streaming: true }));
        else if (msg.state && msg.state !== 'streaming') setTileState((s) => ({ ...s, streaming: false }));
      },
      onConfig: (cfg) => !cancelled && setTileState((s) => ({ ...s, config: cfg, unsupported: cfg.supported ? null : cfg })),
      onUnsupported: () => live.decoderUnsupported(cameraId),
    });
    decoderRef.current = decoder;
    registerTile(cameraId, decoder);
    const observer = new ResizeObserver(([entry]) => decoder.resize(entry.contentRect.width, entry.contentRect.height));
    observer.observe(canvasRef.current);
    openCameraPort(cameraId).then((port) => {
      if (!port) return;
      if (cancelled) { port.close(); return; }
      decoder.attach(port);
    }).catch(() => {});
    return () => {
      cancelled = true;
      observer.disconnect();
      unregisterTile(cameraId, decoder);
      decoder.dispose();
      decoderRef.current = null;
      setTileState({ streaming: false, config: null, unsupported: null });
    };
    // epoch: the host recreated this camera's session, so open a new port.
  }, [cameraId, active, painter, presentation, measure, preference, epoch]);

  if (!camera) {
    return (
      <div className="tile tile-empty" role="group" aria-label={`Empty tile ${index + 1}`}>
        <IconVideoOff size={28} stroke={1.5} aria-hidden="true" />
        <p>No camera in this position</p>
        <Select
          size="xs" w={220} placeholder="Choose a camera" aria-label={`Camera for tile ${index + 1}`} comboboxProps={{ withinPortal: true }}
          data={cameras.filter((c) => c.enabled).map((c) => ({ value: c.id, label: c.name }))} onChange={(value) => value && onAssign(index, value)}
        />
      </div>
    );
  }

  const state = tileState.unsupported ? 'unsupported' : status?.state === 'streaming' && !tileState.streaming ? 'connecting' : status?.state || 'connecting';
  const showVideo = state === 'streaming' && tileState.streaming;
  const busy = state === 'connecting' || state === 'reconnecting';
  const codec = tileState.config?.codec || status?.config?.codec;
  const message = state === 'unsupported' ? unsupportedCopy(tileState.unsupported || status?.config, status?.reason) : reasonCopy(status?.reason);

  return (
    <div
      className="tile" data-state={state} data-fullscreen={fullscreen || undefined} tabIndex={0} role="group"
      aria-label={`${camera.name}. ${STATE_COPY[state] || state}`}
      onDoubleClick={() => onToggleFullscreen(index)}
      onKeyDown={(e) => { if (e.key === 'f' || e.key === 'F' || e.key === 'Enter') { e.preventDefault(); onToggleFullscreen(index); } }}
    >
      {/* A canvas keeps its first context type, so a painter change needs a new element. */}
      <canvas key={painter} ref={canvasRef} className="tile-canvas" data-visible={showVideo || undefined} aria-hidden="true" />
      <div className="tile-bar">
        <span className="tile-name">{camera.name}</span>
        <span className="tile-status" data-state={state}>
          <span className="status-dot" aria-hidden="true" />
          {STATE_COPY[state] || state}
        </span>
        <Tooltip label={fullscreen ? 'Exit full screen (Esc)' : 'Full screen (F)'} openDelay={300}>
          <ActionIcon variant="subtle" color="gray" size="sm" className="tile-action" aria-label={fullscreen ? `Exit full screen for ${camera.name}` : `Show ${camera.name} full screen`} onClick={() => onToggleFullscreen(index)}>
            {fullscreen ? <IconArrowsMinimize size={15} /> : <IconArrowsMaximize size={15} />}
          </ActionIcon>
        </Tooltip>
      </div>
      {!showVideo && (
        <div className="tile-overlay" aria-live="polite">
          {busy && <Loader size="sm" color="gray" />}
          {state === 'offline' && <IconPlugConnectedX size={26} stroke={1.5} aria-hidden="true" />}
          {state === 'unsupported' && <IconAlertTriangle size={26} stroke={1.5} aria-hidden="true" />}
          <strong>{STATE_COPY[state] || state}</strong>
          {message && <p>{message}</p>}
          {codec && state !== 'streaming' && <small>Stream {codec}</small>}
          {(state === 'unsupported' || state === 'offline') && (
            <Button size="xs" variant="default" leftSection={<IconRefresh size={14} />} onClick={() => live.retryCamera(camera.id)}>Try again</Button>
          )}
        </div>
      )}
    </div>
  );
}

function unsupportedCopy(config, reason) {
  if (config?.kind === 'h265' || /^hvc1|^hev1/.test(config?.codec || '')) {
    return 'This camera sends H.265 video, which this computer cannot decode. Ask an administrator to choose the camera’s H.264 stream.';
  }
  if (reason === 'unsupported_codec') return 'This camera uses a video format SentriFace Live does not support. Ask an administrator to choose an H.264 stream.';
  return 'This stream cannot be decoded here. Ask an administrator to choose an H.264 stream.';
}
