#!/usr/bin/env node
// End-to-end smoke test: real Electron window, real RTSP over TCP from the
// synthetic lab, real WebCodecs decode. Asserts the core contracts quickly.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Lab, sleep } from "../../lab/labctl.mjs";
import { AppDriver, survivingProcesses, tempDataDir } from "../../bench/driver.mjs";

const lab = new Lab({ auth: true });
await lab.start();
const failures = [];
const check = (name, fn) => { try { fn(); console.log(`ok   ${name}`); } catch (e) { failures.push(name); console.log(`FAIL ${name}: ${e.message}`); } };
let app;
try {
  for (const id of ["cam1", "cam2"]) { lab.addCamera(id, { preset: "720p25" }); lab.startCamera(id); }
  for (const id of ["cam1", "cam2"]) await lab.waitReady(id);
  const dataDir = tempDataDir("smoke");
  fs.writeFileSync(path.join(dataDir, "cameras.json"), JSON.stringify({ format: 1, data: ["cam1", "cam2"].map((id, i) => ({ id, name: `Synthetic camera ${i + 1}`, url: lab.url(id), engine: "retina", enabled: true })) }));
  fs.writeFileSync(path.join(dataDir, "workspace.json"), JSON.stringify({ format: 1, data: { layout: 2, tiles: ["cam1", "cam2", null, null], theme: "dark", idleMinutes: 5, renderer: "2d" } }));
  // Authenticated synthetic cameras: the credentials must reach the worker on stdin only.
  app = new AppDriver({ dataDir, labPort: lab.port, ffmpeg: lab.runtime.ffmpeg, env: { SFL_LAB_USERNAME: lab.credentials.username, SFL_LAB_PASSWORD: lab.credentials.password } }).start();
  await app.waitMark("loaded", 60000);
  await app.send("wait-renderer");
  await app.send("start-demo");
  const streaming = await app.send("wait-streaming", { cameras: ["cam1", "cam2"], timeoutMs: 30000 });
  check("both synthetic cameras render moving video", () => assert.equal(streaming.ok, true));
  await sleep(1500);
  const window = await app.send("collect", { seconds: 4 });
  const last = window.tiles.at(-1).tiles;
  check("frames keep arriving and the stamp decodes", () => { for (const t of last) { assert.ok(t.presented > 50, `${t.cameraId} presented ${t.presented}`); assert.equal(t.stampMisses, 0); } });
  check("every decoded frame is closed", () => { for (const t of last) assert.ok(t.openFrames <= 2, `open ${t.openFrames}`); });
  const statuses = await app.send("statuses");
  check("workers report their restrictions", () => assert.ok(statuses.cam1.worker.sandbox.length >= 1));
  check("worker command lines carry no secret", () => {
    if (process.platform === "win32") return;
    const pid = statuses.cam1.worker.pid;
    const cmdline = fs.existsSync(`/proc/${pid}/cmdline`) ? fs.readFileSync(`/proc/${pid}/cmdline`, "utf8") : "";
    assert.ok(!cmdline.includes(lab.credentials.password));
    // The worker marks itself non-dumpable, so other processes of the same
    // (non-root) user cannot read its environment at all. That is stronger.
    let env = "";
    try { env = fs.readFileSync(`/proc/${pid}/environ`, "utf8"); } catch (error) { if (error.code !== "EACCES" && error.code !== "ENOENT") throw error; }
    assert.ok(!env.includes(lab.credentials.password));
  });
  const lock = await app.send("lock");
  const locked = await app.send("tiles");
  check("lock hides video within 100 ms and removes every canvas", () => { assert.ok(lock.lockToHiddenMs <= 100, `${lock.lockToHiddenMs} ms`); assert.equal(locked.canvases, 0); assert.equal(locked.lockVisible, true); });
  await app.send("unlock");
  const back = await app.send("wait-streaming", { cameras: ["cam1", "cam2"], timeoutMs: 20000 });
  check("unlock restores the configured cameras", () => assert.equal(back.ok, true));
  // Regression: saving the camera list (a rename) restarted every session and left
  // unchanged tiles without a port, frozen until the layout changed.
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, "cameras.json"), "utf8")).data;
  await app.send("save-cameras", { cameras: saved.map((c) => ({ ...c, name: `${c.name} (renamed)` })) });
  const presentedNow = async () => Math.min(...(await app.send("tiles")).tiles.filter((t) => ["cam1", "cam2"].includes(t.cameraId)).map((t) => t.presented));
  const base = await presentedNow();
  await sleep(2000);
  const later = await presentedNow();
  check("renaming cameras keeps their video playing", () => assert.ok(later > base + 20, `presented ${base} -> ${later}`));
  // Switching painter at run time must give each tile a fresh canvas. A reused
  // canvas keeps its 2D context and WebGL silently falls back to 2D.
  await app.send("renderer", { renderer: "webgl" });
  let switched = null;
  for (let i = 0; i < 100 && !switched; i++) {
    const r = await app.send("tiles");
    const tiles = r.tiles.filter((t) => t.cameraId === "cam1" || t.cameraId === "cam2");
    if (tiles.length === 2 && tiles.every((t) => t.requestedPainter === "webgl" && t.firstPresentedAt)) switched = r;
    else await sleep(200);
  }
  check("a painter switch uses WebGL wherever a fresh canvas can", () => {
    assert.ok(switched, "tiles did not restart with the WebGL painter");
    const expected = switched.webglAvailable ? "webgl" : "2d";
    for (const t of switched.tiles) assert.equal(t.painter, expected, `${t.cameraId} painter ${t.painter}, WebGL available ${switched.webglAvailable}`);
  });
  console.log(`painter check: WebGL available ${switched?.webglAvailable}`);
  const quit = await app.quit();
  await sleep(1000);
  check("shutdown leaves no worker or Electron process", () => assert.deepEqual(survivingProcesses(), []));
  check("shutdown is prompt", () => assert.ok(quit.shutdownMs < 5000, `${quit.shutdownMs} ms`));
  const files = fs.readdirSync(dataDir).filter((f) => f !== "chromium");
  check("only configuration files are written", () => assert.deepEqual(files.sort(), ["cameras.json", "workspace.json"]));
  const logs = JSON.stringify(app.stderr) + JSON.stringify(app.marks);
  check("no credential appears in host output", () => assert.ok(!logs.includes(lab.credentials.password)));
} catch (error) {
  failures.push(`unexpected: ${error.message}`);
  console.log(error.stack);
  if (app) console.log(app.stderr.slice(-1500));
} finally {
  try { await app?.quit(); } catch { /* gone */ }
  await lab.stop();
}
if (failures.length) { console.log(`${failures.length} smoke check(s) failed`); process.exit(1); }
console.log("smoke passed");
