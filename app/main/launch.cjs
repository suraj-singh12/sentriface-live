'use strict';
// Launch options for the unpackaged prototype. Pure so it can be unit tested.
const path = require('node:path');
const os = require('node:os');

function defaultDataDir(platform = process.platform, env = process.env) {
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || os.homedir(), 'SentriFace Live Prototype');
  if (platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'SentriFace Live Prototype');
  return path.join(env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'sentriface-live-prototype');
}

function value(argv, name) {
  const prefix = `--${name}=`;
  const hit = argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
}

function parseLaunch(argv, { packaged, env }) {
  if (packaged) throw new Error('Packaged distribution is not part of this prototype.');
  const rawDataDir = value(argv, 'data-dir') || env.SFL_DATA_DIR || defaultDataDir();
  if (/^(\\\\|\/\/)/.test(rawDataDir)) throw new Error('A network data directory is refused.');
  const dataDir = path.resolve(rawDataDir);
  const scope = value(argv, 'scope') || 'loopback';
  if (!['loopback', 'private'].includes(scope)) throw new Error('Scope must be loopback or private.');
  const workerPath = env.SFL_WORKER;
  if (!workerPath) throw new Error('SFL_WORKER must name the built camera worker. Use ./run.sh dev.');
  const labPort = Number(value(argv, 'lab-port') || env.SFL_LAB_PORT || 8554);
  const size = (value(argv, 'window') || '1440x900').split('x').map(Number);
  const idleSeconds = value(argv, 'idle-seconds');
  const decoderPreference = value(argv, 'decoder-preference') || 'no-preference';
  if (!['no-preference', 'prefer-hardware', 'prefer-software'].includes(decoderPreference)) throw new Error('Unknown decoder preference.');
  let credentials = null;
  // Test-only: the bench passes synthetic lab credentials through the environment
  // of this unpackaged process. They are forwarded to workers on stdin only.
  if (env.SFL_LAB_USERNAME && env.SFL_LAB_PASSWORD) credentials = { username: env.SFL_LAB_USERNAME, password: env.SFL_LAB_PASSWORD };
  return {
    dataDir, scope, workerPath, labPort,
    ffmpegPath: env.SFL_FFMPEG_ENGINE || null,
    width: Math.max(720, size[0] || 1440), height: Math.max(480, size[1] || 900),
    bench: value(argv, 'bench'),
    hidden: argv.includes('--hidden'),
    allowDebug: env.SFL_ALLOW_DEVTOOLS === '1',
    // Unpackaged test override of the inactivity limit, up to 48 hours so a
    // 24-hour endurance run is not cut short by the lock it is not measuring.
    idleSeconds: idleSeconds ? Math.max(1, Math.min(172800, Number(idleSeconds))) : null,
    lockedDisconnectMs: value(argv, 'locked-disconnect-ms') ? Number(value(argv, 'locked-disconnect-ms')) : null,
    credentials,
    decoderPreference,
  };
}

module.exports = { defaultDataDir, parseLaunch };
