#!/usr/bin/env node
// SentriFace Live hosted qualification harness. Synthetic streams only.
//   node bench/run.mjs --suite smoke|matrix|engines|codecs|faults|compare|stability|all [--out DIR] [--quick]
// Results: one JSON file per scenario plus summary.json in the output directory.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { Lab, PRESETS, sleep } from "../lab/labctl.mjs";
import { AppDriver, quitAllApps, survivingProcesses, survivorCommands, tempDataDir } from "./driver.mjs";
import { labSampler } from "./procs.mjs";
import { mean, median, minuteDiagnostics, pct, round, summariseProcesses, summariseTiles } from "./stats.mjs";
import { ROOT } from "../scripts/paths.mjs";
import { createRequire } from "node:module";
const { summariseIoClients } = createRequire(import.meta.url)("../app/main/ioclients.cjs");

const { values: opt } = parseArgs({ options: {
  suite: { type: "string", default: "smoke" },
  out: { type: "string", default: path.join(ROOT, ".bench", new Date().toISOString().replace(/[:.]/g, "-")) },
  quick: { type: "boolean", default: false },
  reps: { type: "string", default: "" },
  seconds: { type: "string", default: "" },
  "stability-minutes": { type: "string", default: "15" },
  "stability-preset": { type: "string", default: "1080p25" },
  screenshots: { type: "boolean", default: true },
  // Frame presentation in the renderer: immediate (default) or vsync (see suite "pacing").
  presentation: { type: "string", default: "immediate" },
  // live: stamped generators encode in real time (latency measured). replay: looped
  // pre-encoded fixtures, almost no lab CPU, latency NOT measured. Never mixed in one result.
  "lab-mode": { type: "string", default: "live" },
  // Machine-readable progress lines ("@progress {...}") for the qualification console.
  progress: { type: "boolean", default: false },
} });
if (!["vsync", "immediate"].includes(opt.presentation)) throw new Error("--presentation must be vsync or immediate");
if (!["live", "replay"].includes(opt["lab-mode"])) throw new Error("--lab-mode must be live or replay");
const REPLAY = opt["lab-mode"] === "replay";
export function progress(event) {
  if (opt.progress) console.log(`@progress ${JSON.stringify({ at: Date.now(), ...event })}`);
}

fs.mkdirSync(opt.out, { recursive: true });
const SHOTS = path.join(opt.out, "screenshots");
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const finite = (v) => v.filter((x) => Number.isFinite(x));
const maxOf = (v) => (finite(v).length ? Math.max(...finite(v)) : null);
const minOf = (v) => (finite(v).length ? Math.min(...finite(v)) : null);
const results = [];
const environment = {
  platform: process.platform, arch: process.arch, release: os.release(), cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model,
  totalMemGiB: round(os.totalmem() / 2 ** 30), node: process.version, ci: Boolean(process.env.CI), runner: process.env.RUNNER_OS || null,
  container: process.env.SFL_CONTAINER_NO_OS_SANDBOX === "1", gitRevision: process.env.SFL_REVISION || null,
};

function save(name, data) {
  const record = { name, at: new Date().toISOString(), environment, labMode: opt["lab-mode"], ...data };
  progress({ type: "saved", name, ok: record.ok !== false });
  results.push(record);
  fs.writeFileSync(path.join(opt.out, `${name}.json`), JSON.stringify(record, null, 1));
  return record;
}

const activeLabs = new Set();
async function withLab(cams, fn, { auth = false } = {}) {
  const lab = new Lab({ auth });
  activeLabs.add(lab);
  await lab.start();
  try {
    for (const c of cams) lab.addCamera(c.id, { replay: REPLAY && c.codec !== "mjpeg", ...c });
    await lab.prepareReplay();
    for (const c of cams) lab.startCamera(c.id);
    for (const c of cams) await lab.waitReady(c.id, 30000);
    await sleep(500);
    return await fn(lab);
  } finally {
    activeLabs.delete(lab);
    await lab.stop();
  }
}

// Cancellation: "cancel" on stdin (the qualification console) or SIGINT/SIGTERM.
// Quits the application under test, stops the lab, keeps every record written so
// far and marks the run as cancelled.
let cancelling = false;
async function cancel(reason) {
  if (cancelling) return;
  cancelling = true;
  log(`cancelled: ${reason}`);
  progress({ type: "cancelled", reason });
  await quitAllApps();
  for (const lab of activeLabs) { try { await lab.stop(); } catch { /* gone */ } }
  fs.writeFileSync(path.join(opt.out, "summary.json"), JSON.stringify({ environment, suite: opt.suite, cancelled: reason, results: results.map((r) => r.name) }, null, 1));
  process.exit(130);
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => cancel(sig));
if (opt.progress) {
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (d) => { if (String(d).includes("cancel")) cancel("requested"); });
  process.stdin.on("end", () => cancel("console closed"));
}

function writeCameras(dataDir, lab, cams, engine, renderer = "2d", { presentation = opt.presentation, streamStrategy = "main" } = {}) {
  const data = cams.map((c, i) => ({ id: c.id, name: `Synthetic camera ${i + 1}`, url: lab.url(c.id), subUrl: c.substream ? lab.subUrl(c.id) : null, engine: c.engine || engine, enabled: true }));
  fs.writeFileSync(path.join(dataDir, "cameras.json"), JSON.stringify({ format: 1, data }));
  const ids = data.map((d) => d.id);
  const layout = ids.length >= 4 ? 4 : ids.length >= 2 ? 2 : 1;
  fs.writeFileSync(path.join(dataDir, "workspace.json"), JSON.stringify({ format: 1, data: { layout, tiles: [0, 1, 2, 3].map((i) => ids[i] ?? null), theme: "dark", idleMinutes: 5, renderer, presentation, streamStrategy } }));
}

async function launch(lab, cams, { engine = "retina", renderer = "2d", presentation = opt.presentation, streamStrategy = "main", dataDir = null, window = "1440x900", extraArgs = [], env = {} } = {}) {
  dataDir = dataDir || tempDataDir("bench");
  if (!fs.existsSync(path.join(dataDir, "cameras.json"))) writeCameras(dataDir, lab, cams, engine, renderer, { presentation, streamStrategy });
  const app = new AppDriver({ dataDir, labPort: lab.port, ffmpeg: lab.runtime.ffmpeg, window, extraArgs, env }).start();
  const ready = await app.waitMark("ready-to-show", 60000);
  const loaded = await app.waitMark("loaded", 60000);
  const rendererWait = await app.send("wait-renderer");
  return { app, dataDir, startup: { readyToShowMs: ready.sinceSpawn, loadedMs: loaded.sinceSpawn, rendererReadyMs: Date.now() - app.spawnedAt, rendererWaitMs: rendererWait.waitedMs } };
}

async function startAndStream(app, cams, timeoutMs = 30000) {
  const t0 = Date.now();
  await app.send("start-demo");
  const s = await app.send("wait-streaming", { cameras: cams.map((c) => c.id), timeoutMs });
  const first = s.ok ? Object.fromEntries(Object.entries(s.firstPresented).map(([id, t]) => [id, round(t - t0)])) : null;
  return { ok: s.ok, sessionToFirstFrameMs: first, sessionToAllFramesMs: s.ok ? Date.now() - t0 : null };
}

// Where frames go missing: generator lag, worker queue drops, host credit drops,
// renderer receipts. Counters are cumulative; the window delta is reported.
async function pipelineCounters(app, lab) {
  const statuses = await app.send("statuses");
  const out = {};
  for (const [id, st] of Object.entries(statuses)) {
    const gen = lab.cameras.get(id)?.events.filter((e) => e.event === "stats").at(-1) || null;
    out[id] = { host: st.counters, worker: st.workerStats, generator: gen && { frames: gen.frames, lagMaxMs: gen.lagMaxMs, blocked: gen.blocked, at: gen.receivedAt ?? null } };
  }
  return out;
}

function counterDelta(before, after) {
  const out = {};
  for (const [id, a] of Object.entries(after)) {
    const b = before[id] || {};
    const d = (x, y) => (typeof x === "number" && typeof y === "number" ? x - y : x);
    out[id] = {
      hostReceived: d(a.host?.received, b.host?.received), hostForwarded: d(a.host?.forwarded, b.host?.forwarded),
      hostDroppedBackpressure: d(a.host?.droppedBackpressure, b.host?.droppedBackpressure), hostDroppedPaused: d(a.host?.droppedPaused, b.host?.droppedPaused),
      workerFramesIn: d(a.worker?.framesIn, b.worker?.framesIn), workerDropped: d(a.worker?.dropped, b.worker?.dropped),
      generatorFrames: d(a.generator?.frames, b.generator?.frames), generatorLagMaxMs: a.generator?.lagMaxMs ?? null, generatorBlocked: d(a.generator?.blocked, b.generator?.blocked),
      // The generator reports every 5 s, so its rate is taken between its own reports.
      generatorFps: a.generator?.at && b.generator?.at && a.generator.at > b.generator.at ? Math.round((1000 * (a.generator.frames - b.generator.frames) / (a.generator.at - b.generator.at)) * 100) / 100 : null,
    };
  }
  return out;
}

async function collect(app, lab, seconds, fps) {
  const sampler = labSampler(lab);
  const before = await pipelineCounters(app, lab);
  const from = Date.now();
  const c = await app.send("collect", { seconds }, (seconds + 30) * 1000);
  const to = Date.now();
  const labSamples = sampler.stop();
  const pipeline = counterDelta(before, await pipelineCounters(app, lab));
  // The window and the application's process ids let OS decoder telemetry be attributed
  // to this measurement and this application (qualify/acceptance.mjs).
  const appPids = [...new Set(c.samples.flatMap((x) => x.metrics.map((m) => m.pid)))];
  const gpuPids = [...new Set(c.samples.flatMap((x) => x.metrics.filter((m) => m.type === "GPU").map((m) => m.pid)))];
  const ioc = c.samples.map((x) => x.ioClients).filter(Boolean);
  const ioClients = ioc.length ? summariseIoClients(ioc) : null;
  // Renderer JavaScript heap (separates script-side retention from native and GPU memory).
  const heaps = c.tiles.map((t) => t.heap?.used).filter((v) => Number.isFinite(v));
  const rendererHeapMiB = heaps.length ? round(heaps.reduce((a, b) => a + b, 0) / heaps.length / 1048576) : null;
  // Sleep, lock, display, power and graphics events inside this window (none expected).
  let hostEvents = [];
  try { const e = await app.send("events", { since: from }); hostEvents = Array.isArray(e) ? e.filter((x) => x.wall <= to + 1000) : []; } catch { /* older host */ }
  return { tiles: summariseTiles(c.tiles, seconds, fps), pipeline, rendererHeapMiB, hostEvents, processes: summariseProcesses(c.samples, labSamples), rawSamples: c.samples.length, ioBytes: ioDelta(c.samples), window: { from, to }, appPids, gpuPids, ioClients };
}

function ioDelta(samples) {
  if (!samples.length || !Object.keys(samples[0].io || {}).length) return null;
  const first = samples[0].io;
  const last = samples.at(-1).io;
  let total = 0;
  for (const [pid, v] of Object.entries(last)) total += v - (first[pid] ?? v);
  return total;
}

async function finish(app, dataDir) {
  const tiles = await app.send("tiles");
  const quit = await app.quit();
  // Allow up to three seconds for the operating system to reap exiting processes.
  let surviving = [];
  for (let i = 0; i < 6; i++) { await sleep(500); surviving = survivingProcesses(); if (!surviving.length) break; }
  const survivorDetails = surviving.length ? survivorCommands(surviving) : [];
  const files = listFiles(dataDir);
  return { shutdownMs: quit.shutdownMs, exit: quit.exit, survivingProcesses: surviving.length, survivorDetails, dataFiles: files, canvasesAtEnd: tiles.canvases };
}

function listFiles(dir) {
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push({ file: path.relative(dir, p), bytes: fs.statSync(p).size }); } };
  try { walk(dir); } catch { /* gone */ }
  return out;
}

const camsFor = (n, preset, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: `cam${i + 1}`, number: i + 1, preset, codec: "h264", profile: "high", ...extra }));

// One measured configuration: launch, stream, measure grid, optionally fullscreen and layout/lock timings.
async function scenario(name, { cams, engine = "retina", seconds = 15, fullscreen = true, timings = true, renderer = null, shot = null, randomStartMs = 0, presentation = opt.presentation, substream = false }) {
  const fps = PRESETS[cams[0].preset].fps;
  progress({ type: "scenario", name, cams: cams.length, preset: cams[0].preset, seconds });
  if (substream) cams = cams.map((c) => ({ ...c, substream: true }));
  return withLab(cams, async (lab) => {
    // The painter is part of the saved workspace, so it applies from the first frame.
    // (The host refuses workspace changes before a session starts.)
    const { app, dataDir, startup } = await launch(lab, cams, { engine, renderer: renderer || "2d", presentation, streamStrategy: substream ? "grid-substream" : "main" });
    try {
      // Sample the GOP phase: first frame depends on when the next key frame arrives.
      const startDelayMs = Math.round(Math.random() * randomStartMs);
      if (startDelayMs) await sleep(startDelayMs);
      const stream = await startAndStream(app, cams);
      if (!stream.ok) {
        const diag = await app.send("statuses");
        const diagnostics = await app.send("diagnostics");
        const end = await finish(app, dataDir);
        return save(name, { ok: false, cams: cams.length, preset: cams[0].preset, codec: cams[0].codec, profile: cams[0].profile, engine, presentation, substream, startup, stream, diag, diagnostics, end });
      }
      await sleep(1500);
      const grid = await collect(app, lab, seconds, fps);
      if (shot && opt.screenshots) await app.send("screenshot", { file: path.join(SHOTS, `${shot}.png`) });
      let fs1 = null;
      let timing = {};
      if (fullscreen && cams.length > 1) {
        const enter = await app.send("fullscreen", { index: 0 });
        await sleep(substream ? 4000 : 2500);
        const switchIn = substream ? (await app.send("statuses")).cam1 : null;
        fs1 = { enterMs: enter.fullscreenMs, ...(await collect(app, lab, Math.max(5, Math.round(seconds / 2)), fps)) };
        const exit = await app.send("fullscreen", { index: 0 });
        fs1.exitMs = exit.fullscreenMs;
        await sleep(substream ? 4000 : 2500);
        if (substream) {
          const back = (await app.send("statuses")).cam1;
          // Time from the focus change to the first forwarded key frame of the other stream.
          fs1.substream = { toMainMs: switchIn?.lastSwitchMs ?? null, variantInFullscreen: switchIn?.variant ?? null, toSubMs: back?.lastSwitchMs ?? null, variantAfter: back?.variant ?? null };
        }
      }
      if (timings) {
        const lock = await app.send("lock");
        const tilesLocked = await app.send("tiles");
        const t0 = Date.now();
        await app.send("unlock");
        const back = await app.send("wait-streaming", { cameras: cams.map((c) => c.id), timeoutMs: 20000 });
        timing = { lockToHiddenMs: round(lock.lockToHiddenMs), canvasesWhileLocked: tilesLocked.canvases, lockScreenVisible: tilesLocked.lockVisible, unlockToVideoMs: back.ok ? Date.now() - t0 : null };
        if (cams.length >= 2) {
          const l1 = await app.send("layout", { layout: 1 });
          const l2 = await app.send("layout", { layout: cams.length >= 4 ? 4 : 2 });
          timing.layoutToOneMs = round(l1.layoutMs);
          timing.layoutBackMs = round(l2.layoutMs);
        }
      }
      const diagnostics = await app.send("diagnostics");
      const end = await finish(app, dataDir);
      // The painter each tile actually used: WebGL falls back to 2D where it is unavailable.
      const painterInUse = [...new Set(Object.values(grid.tiles).map((t) => t.painter))].join(",");
      // Replay fixtures carry the wall-clock stamps of when they were made: latency is not measured.
      if (REPLAY) for (const g of [grid, fs1]) for (const t of Object.values(g?.tiles || {})) Object.assign(t, { latencyP50: null, latencyP95: null, latencyP99: null, latencyValid: false });
      if (renderer && painterInUse !== renderer) log(`${name}: requested painter ${renderer}, in use ${painterInUse}`);
      return save(name, { ok: true, startDelayMs, gopSeconds: cams[0].gop ?? 2, cams: cams.length, preset: cams[0].preset, codec: cams[0].codec, profile: cams[0].profile, engine, renderer: renderer || "2d", painterInUse, presentation, substream, startup, stream, grid, fullscreen: fs1, timing, diagnostics, end });
    } catch (error) {
      try { await app.quit(); } catch { /* gone */ }
      return save(name, { ok: false, error: String(error.message || error), stderr: app.stderr.slice(-1500) });
    }
  });
}

async function suiteSmoke() {
  return scenario("smoke-2x720p-h264-retina", { cams: camsFor(2, "720p25"), seconds: 8, shot: "smoke-grid" });
}

async function suiteMatrix() {
  const reps = Number(opt.reps) || (opt.quick ? 2 : 5);
  const secs = Number(opt.seconds) || (opt.quick ? 10 : 20);
  for (const [n, preset] of [[1, "720p25"], [4, "720p25"], [4, "1080p25"]]) {
    for (let r = 1; r <= reps; r++) {
      log(`matrix ${n}x${preset} rep ${r}/${reps}`);
      await scenario(`matrix-${n}x${preset}-h264-retina-r${r}`, { cams: camsFor(n, preset), seconds: secs, shot: r === 1 ? `grid-${n}x${preset}` : null });
    }
  }
  for (const [n, preset] of [[2, "720p25"], [1, "1080p25"], [2, "1080p25"], [1, "720p30"], [4, "720p15"], [2, "1080p30"]]) {
    log(`matrix secondary ${n}x${preset}`);
    await scenario(`matrix-${n}x${preset}-h264-retina-r1`, { cams: camsFor(n, preset), seconds: opt.quick ? 8 : 12, shot: null });
  }
}

async function suiteEngines() {
  const secs = opt.quick ? 8 : 15;
  for (const engine of ["retina", "ffmpeg"]) {
    for (const [n, preset, extra, tag] of [
      [1, "720p25", {}, "h264-high-gop2"], [4, "720p25", {}, "h264-high-gop2"], [4, "1080p25", {}, "h264-high-gop2"],
      [1, "720p25", { profile: "baseline" }, "h264-baseline"], [1, "720p25", { profile: "main" }, "h264-main"],
      [1, "720p25", { profile: "main", bframes: 2 }, "h264-main-bframes2"], [1, "720p25", { gop: 1 }, "h264-high-gop1"], [1, "720p25", { gop: 4 }, "h264-high-gop4"],
      [1, "720p15", {}, "h264-high-15fps"], [1, "720p30", {}, "h264-high-30fps"],
    ]) {
      const reps = tag === "h264-high-gop2" && !opt.quick ? 3 : 1;
      for (let r = 1; r <= reps; r++) {
      log(`engine ${engine} ${n}x${preset} ${tag} rep ${r}`);
      await scenario(`engine-${engine}-${n}x${preset}-${tag}-r${r}`, { cams: camsFor(n, preset, extra), engine, seconds: secs, fullscreen: false, timings: false, randomStartMs: 1000 * (extra.gop ?? 2) });
      }
    }
  }
}

// Resource comparison with worker child processes counted (FFmpeg engine runs ffmpeg under the worker).
async function suiteEngineCore() {
  for (const engine of ["retina", "ffmpeg"]) {
    for (const [n, preset] of [[1, "720p25"], [4, "720p25"], [4, "1080p25"]]) {
      log(`engine-core ${engine} ${n}x${preset}`);
      await scenario(`enginecore-${engine}-${n}x${preset}-h264-high`, { cams: camsFor(n, preset), engine, seconds: opt.quick ? 8 : 15, fullscreen: false, timings: false });
    }
  }
}

// Codec coverage beyond H.264, including the unsupported path and its guidance.
async function suiteCodecs() {
  for (const [codec, profile] of [["h265", "main"], ["h265", "main10"]]) {
    for (const engine of ["retina", "ffmpeg"]) {
      const cams = camsFor(1, "720p25", { codec, profile });
      await withLab(cams, async (lab) => {
        const { app, dataDir, startup } = await launch(lab, cams, { engine });
        await app.send("start-demo");
        const s = await app.send("wait-streaming", { cameras: ["cam1"], timeoutMs: 12000 });
        let grid = null;
        if (s.ok) { await sleep(1500); grid = await collect(app, lab, 10, 25); }
        await sleep(1000);
        const statuses = await app.send("statuses");
        if (opt.screenshots) await app.send("screenshot", { file: path.join(SHOTS, `codec-${codec}-${profile}-${engine}.png`) });
        const end = await finish(app, dataDir);
        save(`codec-${codec}-${profile}-${engine}`, { ok: true, codec, profile, engine, decoded: s.ok, startup, grid, state: statuses.cam1?.state, reason: statuses.cam1?.reason, config: statuses.cam1?.config, end });
      });
    }
  }
}

async function suiteFaults() {
  const cams = camsFor(2, "720p25");
  await withLab(cams, async (lab) => {
    const { app, dataDir } = await launch(lab, cams);
    await startAndStream(app, cams);
    const presented = async (id) => (await app.send("tiles")).tiles.find((t) => t.cameraId === id)?.presented ?? 0;
    const waitMore = async (id, since, timeoutMs) => {
      const base = await presented(id);
      const t = Date.now();
      while (Date.now() - t < timeoutMs) { if ((await presented(id)) > base) return Date.now() - since; await sleep(50); }
      return null;
    };
    const faults = {};
    for (const seconds of [5, 60]) {
      log(`fault: interrupt ${seconds}s`);
      const other = await presented("cam2");
      const r = await lab.interrupt("cam1", seconds);
      faults[`interrupt${seconds}s`] = {
        outageSeconds: seconds, sourceBackAfterMs: r.restartedAt - r.stoppedAt,
        recoveryAfterSourceMs: await waitMore("cam1", r.restartedAt, 30000),
        otherTileKeptPlaying: (await presented("cam2")) > other,
        states: (await app.send("transitions", { since: r.stoppedAt })).filter((t) => t.id === "cam1").map((t) => t.state),
      };
    }
    log("fault: source restart");
    lab.stopCamera("cam1");
    lab.startCamera("cam1");
    await lab.waitReady("cam1");
    const restarted = Date.now();
    faults.sourceRestart = { recoveryAfterSourceMs: await waitMore("cam1", restarted, 30000) };
    log("fault: worker kill");
    faults.workerKill = await app.send("kill-worker", { camera: "cam1" });
    log("fault: renderer crash");
    const crash = await app.send("crash-renderer");
    await sleep(500);
    const afterCrash = await app.send("session");
    await app.send("wait-renderer");
    const t0 = Date.now();
    await app.send("unlock");
    const back = await app.send("wait-streaming", { cameras: ["cam1", "cam2"], timeoutMs: 20000 });
    faults.rendererCrash = { ...crash, sessionAfter: afterCrash.state, videoBackAfterUnlockMs: back.ok ? Date.now() - t0 : null };
    log("fault: lock cycles, layout and fullscreen churn");
    const lockTimes = [];
    let canvasesLocked = 0;
    for (let i = 0; i < 10; i++) {
      lockTimes.push((await app.send("lock")).lockToHiddenMs);
      canvasesLocked += (await app.send("tiles")).canvases;
      await app.send("unlock");
      await sleep(300);
    }
    faults.lockCycles = { cycles: 10, lockToHiddenP50: median(lockTimes), lockToHiddenMax: round(Math.max(...lockTimes)), canvasesWhileLockedTotal: canvasesLocked };
    const layoutTimes = [];
    for (let i = 0; i < 20; i++) layoutTimes.push((await app.send("layout", { layout: [1, 2, 4][i % 3] })).layoutMs);
    await app.send("layout", { layout: 2 });
    const fsTimes = [];
    for (let i = 0; i < 10; i++) fsTimes.push((await app.send("fullscreen", { index: i % 2 })).fullscreenMs, (await app.send("fullscreen", { index: i % 2 })).fullscreenMs);
    const settle = await app.send("wait-streaming", { cameras: ["cam1", "cam2"], timeoutMs: 20000 });
    const tiles = await app.send("tiles");
    faults.churn = { layoutChanges: 20, layoutP50: median(layoutTimes), layoutMax: round(Math.max(...layoutTimes)), fullscreenTransitions: 20, fullscreenP50: median(fsTimes), fullscreenMax: round(Math.max(...fsTimes)), streamingAfter: settle.ok, tilesAfter: tiles.tiles.length };
    const statuses = await app.send("statuses");
    faults.restarts = Object.fromEntries(Object.entries(statuses).map(([id, s]) => [id, s.counters.restarts]));
    faults.end = await finish(app, dataDir);
    save("faults-2x720p-h264-retina", { ok: true, faults });
  });
  // Inactivity lock while frames keep arriving and no input happens.
  await withLab(cams, async (lab) => {
    const { app, dataDir } = await launch(lab, cams, { extraArgs: ["--idle-seconds=6"] });
    await startAndStream(app, cams);
    const t0 = Date.now();
    let lockedAt = null;
    while (Date.now() - t0 < 20000) {
      const s = await app.send("session");
      if (s.state === "locked") { lockedAt = Date.now(); break; }
      await sleep(200);
    }
    const tiles = await app.send("tiles");
    if (opt.screenshots) await app.send("screenshot", { file: path.join(SHOTS, "locked-idle.png") });
    const end = await finish(app, dataDir);
    save("idle-lock-2x720p", { ok: true, idleLimitSeconds: 6, lockedAfterMs: lockedAt ? lockedAt - t0 : null, canvasesWhileLocked: tiles.canvases, lockScreenVisible: tiles.lockVisible, end });
  });
  // Unsupported stream address: misconfigured path behaves as offline with guidance and keeps retrying.
  await withLab(camsFor(1, "720p25"), async (lab) => {
    const cams = [{ id: "cam1", preset: "720p25" }, { id: "missing", preset: "720p25" }];
    const dataDir = tempDataDir("bench");
    fs.writeFileSync(path.join(dataDir, "cameras.json"), JSON.stringify({ format: 1, data: [
      { id: "cam1", name: "Synthetic camera 1", url: lab.url("cam1"), engine: "retina", enabled: true },
      { id: "missing", name: "Missing stream", url: lab.url("nothing-here"), engine: "retina", enabled: true }] }));
    fs.writeFileSync(path.join(dataDir, "workspace.json"), JSON.stringify({ format: 1, data: { layout: 2, tiles: ["cam1", "missing", null, null], theme: "dark", idleMinutes: 5, renderer: "2d" } }));
    const { app } = await launch(lab, cams, { dataDir });
    await app.send("start-demo");
    await app.send("wait-streaming", { cameras: ["cam1"], timeoutMs: 15000 });
    await sleep(9000);
    const statuses = await app.send("statuses");
    if (opt.screenshots) await app.send("screenshot", { file: path.join(SHOTS, "offline-tile.png") });
    const end = await finish(app, dataDir);
    save("missing-stream", { ok: true, state: statuses.missing?.state, reason: statuses.missing?.reason, restarts: statuses.missing?.counters.restarts, goodTile: statuses.cam1?.state, end });
  });
  // Repeated launch and shutdown: cold then warm starts, shutdown time, survivors.
  await withLab(camsFor(1, "720p25"), async (lab) => {
    const cams = camsFor(1, "720p25");
    const dataDir = tempDataDir("bench");
    const runs = [];
    for (let i = 0; i < (opt.quick ? 3 : 6); i++) {
      const { app, startup } = await launch(lab, cams, { dataDir });
      const stream = await startAndStream(app, cams);
      const end = await finish(app, dataDir);
      runs.push({ run: i + 1, kind: i === 0 ? "cold" : "warm", ...startup, sessionToFirstFrameMs: stream.sessionToFirstFrameMs?.cam1 ?? null, shutdownMs: end.shutdownMs, survivingProcesses: end.survivingProcesses, exit: end.exit });
    }
    save("launch-cycles", { ok: true, runs, dataFiles: listFiles(dataDir).filter((f) => !f.file.startsWith("chromium")) });
  });
}

async function suiteCompare() {
  for (const renderer of ["2d", "webgl"]) {
    for (let r = 1; r <= (opt.quick ? 1 : 3); r++) {
      log(`renderer ${renderer} rep ${r}`);
      await scenario(`renderer-${renderer}-4x1080p25-r${r}`, { cams: camsFor(4, "1080p25"), renderer, seconds: opt.quick ? 8 : 15, fullscreen: false, timings: false });
    }
  }
}

async function suiteStability() {
  const minutes = Number(opt["stability-minutes"]);
  const preset = opt["stability-preset"];
  const fps = PRESETS[preset].fps;
  const cams = camsFor(4, preset);
  await withLab(cams, async (lab) => {
    // No operator input during an endurance run, so keep the inactivity lock out of
    // it: twice the planned duration plus an hour, because windows can overrun.
    const { app, dataDir } = await launch(lab, cams, { extraArgs: [`--idle-seconds=${minutes * 120 + 3600}`] });
    await startAndStream(app, cams);
    await sleep(3000);
    const windows = [];
    const growth = (key) => {
      const first = windows.slice(0, Math.min(3, windows.length)).map((w) => w[key]).filter((v) => v != null);
      const last = windows.slice(-3).map((w) => w[key]).filter((v) => v != null);
      if (!first.length || !last.length) return null;
      const a = mean(first);
      const b = mean(last);
      return { firstMiB: a, lastMiB: b, growthPct: a ? round((100 * (b - a)) / a, 2) : null };
    };
    for (let m = 0; m < minutes; m++) {
      const w = await collect(app, lab, 60, fps);
      const tiles = Object.values(w.tiles);
      windows.push({ minute: m + 1, deliveredFpsMean: mean(tiles.map((t) => t.deliveredFps)), latencyP95Max: Math.max(...tiles.map((t) => t.latencyP95 ?? 0)),
        gaps: tiles.reduce((a, t) => a + t.gaps, 0), appTreeMemMiB: w.processes.appTree.memMeanMiB, workersMemMiB: w.processes.workers.memMeanMiB,
        rendererMemMiB: w.processes.byType.Tab?.memMeanMiB ?? null, gpuMemMiB: w.processes.byType.GPU?.memMeanMiB ?? null, appTreeCpu: w.processes.appTree.cpuMean, labCpu: w.processes.lab?.cpuMean ?? null,
        workersPrivateMiB: w.processes.workersPrivateMiB, workersHeapLiveMiB: w.processes.workersHeapLiveMiB, appTreeWorkingSetMiB: w.processes.appTreeWorkingSetMiB,
        memoryBasis: w.processes.memoryBasis, intervalP95Max: Math.max(...tiles.map((t) => t.intervalP95 ?? 0)), intervalMax: Math.max(...tiles.map((t) => t.intervalMax ?? 0)),
        // A minute without any tile report showed no video: 0, not Math.min() of nothing
        // (Infinity, saved as null), which the stall count used to read as video.
        stallsOver2s: tiles.reduce((a, t) => a + (t.stallsOver2s || 0), 0), minDeliveredFps: tiles.length < cams.length ? 0 : Math.min(...tiles.map((t) => t.deliveredFps ?? 0)),
        latencyP99Max: Math.max(...tiles.map((t) => t.latencyP99 ?? 0)),
        // Diagnostics (SL-A01b physical review): when the minute was measured, how far the
        // source advanced on screen (catch-up), how much of the source was shown, the lab's
        // own pacing, renderer heap and any event that invalidates the minute.
        at: new Date(w.window.from).toISOString(), seconds: round((w.window.to - w.window.from) / 1000),
        sourceAdvanceFpsMax: maxOf(tiles.map((t) => t.sourceAdvanceFps)), catchUpFrames: tiles.reduce((a, t) => a + (t.catchUpFrames || 0), 0),
        minShownOfSource: minOf(tiles.map((t) => t.shownOfSource)), generatorLagMaxMs: maxOf(Object.values(w.pipeline || {}).map((p) => p.generatorLagMaxMs)),
        generatorFpsMin: minOf(Object.values(w.pipeline || {}).map((p) => p.generatorFps)),
        rendererHeapMiB: w.rendererHeapMiB, events: (w.hostEvents || []).filter((e) => e.kind !== "displays").map((e) => e.kind) });
      log(`stability minute ${m + 1}/${minutes}`, JSON.stringify(windows.at(-1)));
      progress({ type: "minute", minute: m + 1, of: minutes, window: windows.at(-1) });
      // Keep what has been measured if a later window fails or the job is stopped.
      save(`stability-4x${preset}-${minutes}min`, { ok: false, partial: true, preset, minutes, windowsCompleted: windows.length, windows, workerGrowth: growth("workersMemMiB"), treeGrowth: growth("appTreeMemMiB") });
    }
    const statuses = await app.send("statuses");
    const end = await finish(app, dataDir);
    // The acceptance figure compares the first and last three minutes (unchanged since SL-A01a).
    // Warm-up-adjusted growth (minutes 10 to 12 against the last three) and the
    // self-reported private memory and live heap are diagnostics, reported separately.
    const after = (key) => {
      if (windows.length < 15) return null;
      const x = windows.slice(9, 12).map((w) => w[key]).filter((v) => v != null);
      const y = windows.slice(-3).map((w) => w[key]).filter((v) => v != null);
      if (!x.length || !y.length) return null;
      const a = mean(x);
      const b = mean(y);
      return a ? { firstMiB: a, lastMiB: b, growthPct: round((100 * (b - a)) / a, 2), from: "minutes 10-12" } : null;
    };
    const diagnostics = { workerGrowthAfterWarmup: after("workersMemMiB"), workerPrivateGrowth: growth("workersPrivateMiB"), workerPrivateGrowthAfterWarmup: after("workersPrivateMiB"),
      workerHeapGrowth: growth("workersHeapLiveMiB"), workerHeapGrowthAfterWarmup: after("workersHeapLiveMiB"),
      stallsOver2s: windows.reduce((a, w) => a + (w.stallsOver2s || 0), 0), minutesWithoutVideo: windows.filter((w) => !w.minDeliveredFps).length,
      ...minuteDiagnostics(windows, fps) };
    save(`stability-4x${preset}-${minutes}min`, { ok: true, preset, minutes, windows, diagnostics, workerGrowth: growth("workersMemMiB"), treeGrowth: growth("appTreeMemMiB"), restarts: Object.fromEntries(Object.entries(statuses).map(([id, s]) => [id, s.counters.restarts])), end });
  });
}

// Presentation comparison at the hardest load: immediate painting against painting
// the newest frame once per display refresh. Interleaved so drift affects both.
async function suitePacing() {
  const reps = Number(opt.reps) || (opt.quick ? 1 : 3);
  for (let r = 1; r <= reps; r++) {
    for (const presentation of ["immediate", "vsync"]) {
      log(`pacing ${presentation} rep ${r}/${reps}`);
      await scenario(`pacing-${presentation}-4x1080p25-r${r}`, { cams: camsFor(4, "1080p25"), presentation, seconds: opt.quick ? 10 : 15, fullscreen: false, timings: false });
    }
  }
}

// Grid substream strategy: the grid decodes 640x360 substreams, the camera shown
// full screen switches to its 1080p main stream and back. Reported separately from
// main-stream results; it never counts as 1080p grid playback.
async function suiteSubstream() {
  const reps = Number(opt.reps) || (opt.quick ? 1 : 3);
  for (let r = 1; r <= reps; r++) {
    log(`substream 4x1080p25 rep ${r}/${reps}`);
    await scenario(`substream-4x1080p25-grid360p-r${r}`, { cams: camsFor(4, "1080p25"), substream: true, seconds: opt.quick ? 10 : 15, fullscreen: true, timings: false });
  }
}

// Quick qualification: the essentials in about five to ten minutes.
async function suiteQuick() {
  for (const [n, preset] of [[1, "720p25"], [2, "720p25"], [4, "720p25"], [1, "1080p25"], [4, "1080p25"]]) {
    log(`quick ${n}x${preset}`);
    await scenario(`quick-${n}x${preset}`, { cams: camsFor(n, preset), seconds: 10, fullscreen: n > 1, timings: n > 1, shot: n === 4 ? `grid-${n}x${preset}` : null });
  }
  const cams = camsFor(2, "720p25");
  await withLab(cams, async (lab) => {
    const { app, dataDir } = await launch(lab, cams);
    await startAndStream(app, cams);
    progress({ type: "scenario", name: "quick-recovery", seconds: 20 });
    const presentedOf = async (id) => (await app.send("tiles")).tiles.find((t) => t.cameraId === id)?.presented ?? 0;
    const r = await lab.interrupt("cam1", 5);
    const base = await presentedOf("cam1");
    let recoveryAfterSourceMs = null;
    for (const t = Date.now(); Date.now() - t < 30000;) { if ((await presentedOf("cam1")) > base) { recoveryAfterSourceMs = Date.now() - r.restartedAt; break; } await sleep(50); }
    const kill = await app.send("kill-worker", { camera: "cam2" });
    const lock = await app.send("lock");
    const tilesLocked = await app.send("tiles");
    await app.send("unlock");
    const end = await finish(app, dataDir);
    save("quick-recovery", { ok: true, interrupt5s: { recoveryAfterSourceMs }, workerKill: kill, lock: { lockToHiddenMs: round(lock.lockToHiddenMs), canvasesWhileLocked: tilesLocked.canvases }, end });
  });
}

// Resilience beyond the SL-A01a fault set: repeated and concurrent outages, camera
// removal and return, minimise and restore, rapid switching, and quitting while a
// camera is reconnecting.
async function suiteResilience() {
  const cams = camsFor(2, "720p25");
  await withLab(cams, async (lab) => {
    const { app, dataDir } = await launch(lab, cams);
    await startAndStream(app, cams);
    progress({ type: "scenario", name: "resilience", seconds: 120 });
    const presentedOf = async (id) => (await app.send("tiles")).tiles.find((t) => t.cameraId === id)?.presented ?? 0;
    const waitMore = async (id, since, timeoutMs = 30000) => {
      const base = await presentedOf(id);
      for (const t = Date.now(); Date.now() - t < timeoutMs;) { if ((await presentedOf(id)) > base) return Date.now() - since; await sleep(50); }
      return null;
    };
    const out = {};
    log("resilience: repeated interruptions");
    out.repeated = [];
    for (let i = 0; i < 5; i++) {
      const other = await presentedOf("cam2");
      const r = await lab.interrupt("cam1", 3);
      out.repeated.push({ recoveryAfterSourceMs: await waitMore("cam1", r.restartedAt), otherTileKeptPlaying: (await presentedOf("cam2")) > other });
    }
    log("resilience: concurrent outage");
    lab.stopCamera("cam1"); lab.stopCamera("cam2");
    await sleep(5000);
    lab.startCamera("cam1"); lab.startCamera("cam2");
    await lab.waitReady("cam1"); await lab.waitReady("cam2");
    const back = Date.now();
    const [c1, c2] = await Promise.all([waitMore("cam1", back), waitMore("cam2", back)]);
    out.concurrent = { cam1RecoveryMs: c1, cam2RecoveryMs: c2 };
    log("resilience: camera removed and returned");
    const state = await app.send("statuses");
    const workerBefore = state.cam2?.worker?.pid ?? null;
    const all = JSON.parse(fs.readFileSync(path.join(dataDir, "cameras.json"), "utf8")).data;
    await app.send("save-cameras", { cameras: all.filter((c) => c.id !== "cam2") });
    await sleep(2000);
    const removed = await app.send("statuses");
    const survivors = survivingProcesses();
    await app.send("save-cameras", { cameras: all });
    // Saving without cam2 cleared its tile; put it back in the second position.
    await app.send("assign", { index: 1, camera: "cam2" });
    const returned = Date.now();
    const backTogether = await app.send("wait-streaming", { cameras: ["cam1", "cam2"], timeoutMs: 20000 });
    out.removal = { workerBefore, sessionGone: !removed.cam2, workerStillRunning: workerBefore ? survivors.includes(workerBefore) : null };
    out.removal.returnedStreamingMs = backTogether.ok ? Date.now() - returned : null;
    log("resilience: minimise and restore");
    await app.send("wait-streaming", { cameras: ["cam1", "cam2"], timeoutMs: 15000 });
    const snap = async (label) => {
      const host = await app.send("statuses");
      const t = (await app.send("tiles")).tiles?.find((x) => x.cameraId === "cam1");
      const ts = (await app.send("tile-stats")).tiles?.find((x) => x.cameraId === "cam1");
      return { label, at: Date.now(), presented: t?.presented ?? null, received: ts?.received ?? null, decodeErrors: ts?.decodeErrors ?? null, droppedQueue: ts?.droppedQueue ?? null,
        droppedWaitingKey: ts?.droppedWaitingKey ?? null, decodeQueueSize: ts?.decodeQueueSize ?? null, decoderState: ts?.decoderState ?? null, visibility: ts?.visibility ?? null, revives: ts?.revives ?? null,
        state: host.cam1?.state ?? null, hostForwarded: host.cam1?.counters?.forwarded ?? null, hostDroppedBackpressure: host.cam1?.counters?.droppedBackpressure ?? null, hostDroppedPaused: host.cam1?.counters?.droppedPaused ?? null };
    };
    const trace = [await snap("before")];
    const minimized = await app.send("window", { action: "minimize" });
    for (let i = 0; i < 5; i++) { await sleep(1000); trace.push(await snap(`minimized ${i + 1} s`)); }
    const restoreAt = Date.now();
    const restored = await app.send("window", { action: "restore" });
    const backAfterRestore = waitMore("cam1", restoreAt, 15000);
    for (let i = 0; i < 4; i++) { await sleep(1000); trace.push(await snap(`restored ${i + 1} s`)); }
    out.minimize = { videoBackAfterRestoreMs: await backAfterRestore, minimized, restored, trace };
    log("resilience: rapid switching");
    for (let i = 0; i < 30; i++) { app.send("fullscreen", { index: i % 2 }).catch(() => {}); await sleep(50); }
    for (let i = 0; i < 20; i++) { app.send("layout", { layout: [1, 2, 4][i % 3] }).catch(() => {}); await sleep(50); }
    await app.send("layout", { layout: 2 });
    await sleep(3000);
    const tilesAfter = await app.send("tiles");
    out.rapid = { streamingAfter: (await waitMore("cam1", Date.now(), 10000)) !== null, maxOpenFrames: Math.max(0, ...(tilesAfter.tiles || []).map((t) => t.openFrames ?? 0)), canvases: tilesAfter.canvases };
    log("resilience: quit while reconnecting");
    lab.stopCamera("cam1");
    for (const t = Date.now(); Date.now() - t < 15000;) { const st = await app.send("statuses"); if (["reconnecting", "offline"].includes(st.cam1?.state)) break; await sleep(200); }
    const end = await finish(app, dataDir);
    out.quitWhileReconnecting = { shutdownMs: end.shutdownMs, survivingProcesses: end.survivingProcesses };
    save("resilience-2x720p", { ok: true, ...out, end });
  });
}

// MJPEG through the lab's RFC 2435 fixture (live stamped frames).
async function suiteMjpeg() {
  for (const [n, preset] of [[1, "720p25"], [4, "720p15"]]) {
    log(`mjpeg ${n}x${preset}`);
    await scenario(`mjpeg-${n}x${preset}`, { cams: camsFor(n, preset, { codec: "mjpeg", profile: "" }), seconds: opt.quick ? 8 : 12, fullscreen: false, timings: false });
  }
}

// Decoding with the preference chosen by SFL_DECODER_PREFERENCE (the full
// qualification runs this with prefer-hardware: frames then decode only if a
// hardware decoder is used, which is evidence beyond advertised support).
async function suiteHardware() {
  for (const [n, preset, codec, profile] of [[1, "1080p25", "h264", "high"], [4, "1080p25", "h264", "high"], [1, "720p25", "h265", "main"]]) {
    log(`hardware ${n}x${preset} ${codec}`);
    await scenario(`hw-${n}x${preset}-${codec}`, { cams: camsFor(n, preset, { codec, profile }), seconds: 10, fullscreen: false, timings: false });
  }
}

// Four 1080p cameras, grid only, three repetitions (used with --lab-mode replay).
async function suiteCapacity() {
  const reps = Number(opt.reps) || 3;
  for (let r = 1; r <= reps; r++) {
    log(`capacity 4x1080p25 rep ${r}/${reps}`);
    await scenario(`capacity-4x1080p25-r${r}`, { cams: camsFor(4, "1080p25"), seconds: 15, fullscreen: false, timings: false });
  }
}

const suites = { smoke: [suiteSmoke], matrix: [suiteMatrix], engines: [suiteEngines], enginecore: [suiteEngineCore], codecs: [suiteCodecs], faults: [suiteFaults], compare: [suiteCompare], stability: [suiteStability], pacing: [suitePacing], substream: [suiteSubstream], quick: [suiteQuick], resilience: [suiteResilience], mjpeg: [suiteMjpeg], hardware: [suiteHardware], capacity: [suiteCapacity],
  all: [suiteMatrix, suiteEngines, suiteCodecs, suiteFaults, suiteCompare, suiteStability] };
const chosen = opt.suite.split(",").flatMap((s) => suites[s] || (() => { throw new Error(`Unknown suite ${s}`); })());
log(`SentriFace Live bench · ${opt.suite} · output ${opt.out}`);
for (const fn of chosen) {
  progress({ type: "suite", name: fn.name.replace(/^suite/, "").toLowerCase() });
  try { await fn(); } catch (error) { log(`suite error: ${error.stack}`); save(`suite-error-${fn.name}`, { ok: false, error: String(error.stack || error) }); }
}
fs.writeFileSync(path.join(opt.out, "summary.json"), JSON.stringify({ environment, suite: opt.suite, results: results.map((r) => r.name) }, null, 1));
// A suite that failed part-way may have left its application running.
await quitAllApps();
log("done");
// Suite errors are recorded in the output; do not let a stray handle keep the job alive.
process.exit(0);
