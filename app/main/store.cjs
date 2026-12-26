'use strict';
// Persistent prototype configuration: the camera list and the workspace layout.
// Nothing else is written. No frames, thumbnails, credentials or history.
const fs = require('node:fs');
const path = require('node:path');
const validate = require('./validate.cjs');

const FORMAT = 1;

function defaultCameras(labPort) {
  const port = Number(labPort) || 8554;
  return [1, 2, 3, 4].map((n) => ({
    id: `cam${n}`, name: `Synthetic camera ${n}`, url: `rtsp://127.0.0.1:${port}/cam${n}`, engine: 'retina', enabled: true,
  }));
}

function defaultWorkspace(cameras) {
  const ids = cameras.map((c) => c.id);
  return { layout: Math.min(4, ids.length) >= 4 ? 4 : ids.length >= 2 ? 2 : 1, tiles: [0, 1, 2, 3].map((i) => ids[i] ?? null), theme: 'auto', idleMinutes: 5, renderer: '2d' };
}

class Store {
  constructor(dir, { scope = 'loopback', labPort = null } = {}) {
    this.dir = dir;
    this.scope = scope;
    this.labPort = labPort;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  file(name) {
    return path.join(this.dir, name);
  }

  read(name) {
    try {
      const value = JSON.parse(fs.readFileSync(this.file(name), 'utf8'));
      return value && value.format === FORMAT ? value.data : null;
    } catch {
      return null;
    }
  }

  write(name, data) {
    const target = this.file(name);
    const temp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ format: FORMAT, data }, null, 2), { mode: 0o600 });
    fs.renameSync(temp, target);
  }

  loadCameras() {
    const stored = this.read('cameras.json');
    if (stored) {
      try { return validate.cameras(stored, this.scope); } catch { /* fall through to defaults */ }
    }
    const cams = defaultCameras(this.labPort);
    this.write('cameras.json', cams);
    return cams;
  }

  saveCameras(list) {
    const cams = validate.cameras(list, this.scope);
    this.write('cameras.json', cams);
    return cams;
  }

  loadWorkspace(cameras) {
    const ids = new Set(cameras.map((c) => c.id));
    const stored = this.read('workspace.json');
    if (stored) {
      try {
        const ws = validate.workspace({ ...defaultWorkspace(cameras), ...stored, tiles: (stored.tiles || []).map((id) => (ids.has(id) ? id : null)) }, ids);
        return ws;
      } catch { /* defaults */ }
    }
    return defaultWorkspace(cameras);
  }

  saveWorkspace(value, cameras) {
    const ws = validate.workspace(value, new Set(cameras.map((c) => c.id)));
    this.write('workspace.json', ws);
    return ws;
  }
}

module.exports = { Store, defaultCameras, defaultWorkspace };
