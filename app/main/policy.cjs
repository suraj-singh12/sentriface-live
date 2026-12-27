'use strict';
// Pure window, request and launch policy. Every decision fails closed.
// Adapted from SentriFace Edge PR #240 desktop/lib/policy.cjs at
// 6cc9c3c46003360e8bc741bef231b9ff2177fc23 (same owner). Live has no HTTP
// backend, so only its own app:// origin is ever loaded.

const APP_ORIGIN = 'app://live';
const ALLOWED_RESOURCES = new Set(['mainFrame', 'stylesheet', 'script', 'image', 'font', 'other']);
const DEBUG_SWITCHES = [
  '--inspect', '--inspect-brk', '--inspect-port', '--inspect-publish-uid', '--remote-debugging-port',
  '--remote-debugging-pipe', '--remote-allow-origins', '--js-flags',
];
// The renderer may only ask for these. Everything else (camera, microphone,
// notifications, geolocation, HID, serial, USB, clipboard read) is denied.
const ALLOWED_PERMISSIONS = new Set(['fullscreen']);

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function parse(url) {
  try { return new URL(url); } catch { return null; }
}

function isAppUrl(url) {
  const parsed = parse(url);
  return Boolean(parsed && parsed.protocol === 'app:' && parsed.host === 'live' && !parsed.username && !parsed.password);
}

function requestAllowed(details) {
  if (!ALLOWED_RESOURCES.has(details.resourceType)) return false;
  if (details.method !== 'GET') return false;
  const url = String(details.url || '');
  if (url.startsWith('data:') && details.resourceType === 'image') return true;
  if (url.startsWith('blob:app://live/')) return details.resourceType === 'image';
  if (!isAppUrl(url)) return false;
  if (details.resourceType === 'mainFrame') return parse(url).pathname === '/index.html';
  return true;
}

function navigationAllowed(url) {
  const parsed = parse(url);
  return Boolean(parsed) && isAppUrl(url) && parsed.pathname === '/index.html';
}

function permissionAllowed(permission, requestingUrl) {
  return ALLOWED_PERMISSIONS.has(permission) && isAppUrl(requestingUrl || '');
}

// Map an app:// request to a file below the renderer build. Returns null on any traversal.
function assetPath(url, root, pathModule) {
  const parsed = parse(url);
  if (!parsed || !isAppUrl(url)) return null;
  // Refuse encoded dots or separators outright instead of relying on normalisation.
  const raw = String(url).split(/[?#]/)[0];
  if (/%2e|%2f|%5c|%00/i.test(raw) || /\/\.\.?(\/|$)/.test(raw.slice('app://live'.length))) return null;
  let pathname;
  try { pathname = decodeURIComponent(parsed.pathname); } catch { return null; }
  if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').includes('..')) return null;
  const resolved = pathModule.resolve(root, '.' + pathname);
  const rel = pathModule.relative(root, resolved);
  if (!rel || rel.startsWith('..') || pathModule.isAbsolute(rel)) return null;
  return resolved;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json',
};

function debugSwitches(argv) {
  return argv.filter((arg) => DEBUG_SWITCHES.some((flag) => arg === flag || arg.startsWith(flag + '=')));
}

module.exports = { APP_ORIGIN, CSP, MIME, assetPath, debugSwitches, isAppUrl, navigationAllowed, permissionAllowed, requestAllowed };
