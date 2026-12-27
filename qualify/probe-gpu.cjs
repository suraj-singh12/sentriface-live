'use strict';
// Electron probe for the compatibility check: GPU, Chromium feature status and
// WebCodecs decoder support per codec and preference. Prints one JSON line and
// exits. Opens no network connection and shows no window.
const { app, BrowserWindow, session } = require('electron');

app.commandLine.appendSwitch('disable-features', 'MediaRouter');
// Profile data stays inside the kit folder.
app.setPath('userData', require('node:path').join(__dirname, '..', '.kit', 'probe-data'));
app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  const out = { featureStatus: null, gpu: null, decoders: null };
  try {
    const info = await app.getGPUInfo('basic');
    out.gpu = (info.gpuDevice || []).map((d) => ({ vendorId: d.vendorId, deviceId: d.deviceId, active: d.active, driverVendor: d.driverVendor || null, driverVersion: d.driverVersion || null }));
  } catch { out.gpu = []; }
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    // A local page is a secure context, which WebCodecs requires.
    await win.loadFile(require('node:path').join(__dirname, 'probe.html'));
    out.decoders = await win.webContents.executeJavaScript(`(async () => {
      const codecs = { 'H.264 High 1080p': 'avc1.640028', 'H.265 Main': 'hvc1.1.6.L93.B0', 'H.265 Main 10': 'hvc1.2.4.L93.B0', 'VP9': 'vp09.00.40.08', 'AV1': 'av01.0.08M.08' };
      const res = {};
      for (const [name, codec] of Object.entries(codecs)) {
        res[name] = {};
        for (const pref of ['no-preference', 'prefer-hardware', 'prefer-software']) {
          try { res[name][pref] = (await VideoDecoder.isConfigSupported({ codec, hardwareAcceleration: pref, codedWidth: 1920, codedHeight: 1080 })).supported; }
          catch { res[name][pref] = null; }
        }
      }
      return res;
    })()`);
  } catch (error) {
    out.decodersError = String(error.message || error).slice(0, 200);
  }
  // Read after a page has loaded: before the GPU process starts, Chromium reports software defaults.
  out.featureStatus = app.getGPUFeatureStatus();
  // Exit only after the line is written: on Windows a pipe write is asynchronous,
  // and exiting at once lost the result in the hosted Windows kit self-test.
  process.stdout.write(`@gpu ${JSON.stringify(out)}\n`, () => app.exit(0));
});
