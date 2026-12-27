'use strict';
// Validation for every value the renderer can send. The renderer is treated as
// untrusted: unknown keys, wrong types, oversize values and unexpected ranges
// are refused, never repaired silently.

const LAYOUTS = new Set([1, 2, 4]);
const ENGINES = new Set(['retina', 'ffmpeg']);
const THEMES = new Set(['auto', 'light', 'dark']);
const LOCK_REASONS = new Set(['manual', 'idle', 'os-lock', 'suspend', 'bench']);
const RENDERERS = new Set(['2d', 'webgl']);
// Frame presentation and grid stream strategy (see docs/DECISIONS.md D-L21, D-L22).
const PRESENTATIONS = new Set(['immediate', 'vsync']);
const STRATEGIES = new Set(['main', 'grid-substream']);
const DEFAULTS = { presentation: 'immediate', streamStrategy: 'main' };
const MAX_CAMERAS = 8;
const ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
const IDLE_MINUTES = new Set([1, 2, 5, 10, 15, 30]);

class ValidationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function fail(code) {
  throw new ValidationError(code);
}

function plainObject(value, allowed, code) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) fail(code);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${code}_unknown_${key.slice(0, 24)}`);
  return value;
}

function text(value, max, code) {
  if (typeof value !== 'string') fail(code);
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max || /[\u0000-\u001f\u007f]/.test(trimmed)) fail(code);
  return trimmed;
}

// Same rule the worker applies. Loopback only in this prototype unless the
// launch explicitly allowed private ranges for a hardware trial.
function cameraUrl(value, scope) {
  const raw = text(value, 512, 'camera_url');
  let url;
  try { url = new URL(raw); } catch { fail('camera_url'); }
  if (url.protocol !== 'rtsp:') fail('camera_url_scheme');
  if (url.username || url.password) fail('camera_url_credentials');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!ipAllowed(host, scope)) fail('camera_url_destination');
  return raw;
}

function ipAllowed(host, scope) {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (v4.slice(1).some((n) => Number(n) > 255)) return false;
    if (a === 127) return true;
    if (scope !== 'private') return false;
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  if (host === '::1') return true;
  if (scope !== 'private' || !host.includes(':')) return false;
  return /^f[cd]/i.test(host) || /^fe[89ab]/i.test(host);
}

function cameras(list, scope) {
  if (!Array.isArray(list) || list.length > MAX_CAMERAS) fail('cameras');
  const seen = new Set();
  return list.map((item) => {
    plainObject(item, ['id', 'name', 'url', 'subUrl', 'engine', 'enabled'], 'camera');
    if (typeof item.id !== 'string' || !ID.test(item.id) || seen.has(item.id)) fail('camera_id');
    seen.add(item.id);
    if (!ENGINES.has(item.engine)) fail('camera_engine');
    if (typeof item.enabled !== 'boolean') fail('camera_enabled');
    // Optional lower-resolution substream for the grid; the main stream is always required.
    const subUrl = item.subUrl === undefined || item.subUrl === null || item.subUrl === '' ? null : cameraUrl(item.subUrl, scope);
    return { id: item.id, name: text(item.name, 48, 'camera_name'), url: cameraUrl(item.url, scope), subUrl, engine: item.engine, enabled: item.enabled };
  });
}

function workspace(value, knownIds) {
  plainObject(value, ['layout', 'tiles', 'theme', 'idleMinutes', 'renderer', 'presentation', 'streamStrategy'], 'workspace');
  if (!LAYOUTS.has(value.layout)) fail('workspace_layout');
  if (!Array.isArray(value.tiles) || value.tiles.length !== 4) fail('workspace_tiles');
  const tiles = value.tiles.map((id) => {
    if (id === null) return null;
    if (typeof id !== 'string' || !knownIds.has(id)) fail('workspace_tile');
    return id;
  });
  if (!THEMES.has(value.theme)) fail('workspace_theme');
  if (!IDLE_MINUTES.has(value.idleMinutes)) fail('workspace_idle');
  if (!RENDERERS.has(value.renderer)) fail('workspace_renderer');
  const presentation = value.presentation ?? DEFAULTS.presentation;
  if (!PRESENTATIONS.has(presentation)) fail('workspace_presentation');
  const streamStrategy = value.streamStrategy ?? DEFAULTS.streamStrategy;
  if (!STRATEGIES.has(streamStrategy)) fail('workspace_stream_strategy');
  return { layout: value.layout, tiles, theme: value.theme, idleMinutes: value.idleMinutes, renderer: value.renderer, presentation, streamStrategy };
}

// The camera shown full screen, or null. Used to choose main or substream.
function focus(value, knownIds) {
  if (value === null) return null;
  return cameraId(value, knownIds);
}

function cameraId(value, knownIds) {
  if (typeof value !== 'string' || !knownIds.has(value)) fail('camera_id');
  return value;
}

function lockReason(value) {
  if (!LOCK_REASONS.has(value)) fail('lock_reason');
  return value;
}

// Bench reports are accepted only in an unpackaged bench launch and are size-limited.
function benchReport(value) {
  const json = JSON.stringify(value);
  if (json.length > 256 * 1024) fail('bench_report_size');
  plainObject(value, ['kind', 'payload'], 'bench_report');
  if (typeof value.kind !== 'string' || !/^[a-z-]{1,32}$/.test(value.kind)) fail('bench_report_kind');
  return value;
}

module.exports = { DEFAULTS, MAX_CAMERAS, ValidationError, benchReport, cameraId, cameraUrl, cameras, focus, ipAllowed, lockReason, workspace };
