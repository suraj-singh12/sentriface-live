#!/usr/bin/env node
// Test-only stand-in for bench/run.mjs (selected with SFL_BENCH_SCRIPT) so that the
// unattended orchestration can be tested with compressed durations: it writes
// synthetic measurement records in the bench's own shapes within a second or two.
// Behaviour per suite from SFL_FAKE_BENCH, a comma list of suite=mode:
//   ok (default) · fail-transient (exits without records) · fail-measured (records that miss targets)
//   hang (waits for "cancel" on stdin) · interrupt (lock event in the records) · grow (memory rises in stability)
//   orphan (a process left after quitting) · <mode>-once / <mode>-twice (first one or two runs of that suite only)
//   main10-error (codecs: Main decodes, Main 10 fails without guidance) · no-stream (mjpeg: the 4-camera scenario never streams)
// The hardware suite writes synthetic decoder telemetry for its own windows on Windows (or with SFL_FAKE_TELEMETRY=1),
// so a fully successful synthetic run can reach PASS; never evidence.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values: o } = parseArgs({ strict: false, options: { suite: { type: "string" }, out: { type: "string" }, "stability-minutes": { type: "string" }, reps: { type: "string" }, "lab-mode": { type: "string" } } });
const modes = Object.fromEntries(String(process.env.SFL_FAKE_BENCH || "").split(",").filter(Boolean).map((x) => x.split("=")));
const counter = process.env.SFL_FAKE_BENCH_COUNTER;
// "-once" modes apply to a suite's first run only (a transient failure that a retry fixes),
// "-twice" to its first two runs. Each suite counts its own runs (<counter>.<suite>).
let mode = modes[o.suite] || "ok";
if (/-(once|twice)$/.test(mode) && counter) {
  const file = `${counter}.${o.suite}`;
  const n = fs.existsSync(file) ? Number(fs.readFileSync(file, "utf8")) : 0;
  fs.writeFileSync(file, String(n + 1));
  const limit = mode.endsWith("-twice") ? 2 : 1;
  mode = n < limit ? mode.replace(/-(once|twice)$/, "") : "ok";
}
fs.mkdirSync(o.out, { recursive: true });
const progress = (e) => console.log(`@progress ${JSON.stringify(e)}`);
// Synthetic addresses in the log and in every record: exports must never contain them (audit L1).
const ADDRESSES = "lab camera rtsp://[2001:db8::1234]:8554/cam1 from fe80::1%eth0 and 192.0.2.1";
console.log(ADDRESSES);
const env = { platform: process.platform, arch: process.arch, release: "test", cpus: 4, cpuModel: "fixture", totalMemGiB: 8, node: process.version, ci: true, runner: null, container: false, gitRevision: null };
const save = (name, data) => { fs.writeFileSync(path.join(o.out, `${name}.json`), JSON.stringify({ name, at: new Date().toISOString(), environment: env, labMode: o["lab-mode"] || "live", peer: ADDRESSES, ...data })); progress({ type: "saved", name, ok: data.ok !== false }); };
const bad = mode === "fail-measured";
const tile = (fps = 25) => ({ deliveredFps: bad ? 15 : fps, deliveredRatio: bad ? 0.6 : 1, droppedPct: 0, intervalP50: 40, intervalP95: bad ? 120 : 45, intervalP99: 50, latencyP50: 60, latencyP95: 80, latencyP99: 90, stampMissPct: 0, gaps: 0, sourceFps: fps });
const proc = { appTree: { cpuMean: 20, memMeanMiB: 380, memPeakMiB: 400 }, memoryBasis: "footprint", workers: { memMeanMiB: 12 }, byType: { Tab: { memMeanMiB: 90 } }, lab: { cpuMean: 50 } };
const grid = (cams) => ({ tiles: Object.fromEntries(Array.from({ length: cams }, (_, i) => [`cam${i + 1}`, tile()])), processes: proc, window: { from: Date.now() - 10_000, to: Date.now() }, appPids: [1], gpuPids: [2],
  hostEvents: mode === "interrupt" ? [{ kind: "lock-screen", wall: Date.now() - 5000 }] : [] });
// orphan: every launch of the suite leaves a process behind (a measured crash or orphan).
const end = { shutdownMs: 300, exit: { code: 0, signal: null }, survivingProcesses: mode === "orphan" ? 1 : 0 };

process.stdin.on("data", (d) => { if (String(d).includes("cancel")) { progress({ type: "cancelled" }); process.exit(130); } });
await new Promise((r) => setTimeout(r, Number(process.env.SFL_FAKE_BENCH_MS) || 150));
if (mode === "fail-transient") { save(`suite-error-${o.suite}`, { ok: false, error: "Error: the laboratory did not start (fixture)" }); process.exit(1); }
// Hang until cancelled, or until the engine that started it is gone (a killed engine
// must not leave this fixture running, on Windows too where there is no pkill).
if (mode === "hang") await new Promise(() => { setInterval(() => { try { process.kill(process.ppid, 0); } catch { process.exit(0); } }, 500); });

const scenario = (name, cams, preset, extra = {}) => { progress({ type: "scenario", name, cams, preset, seconds: 1 }); save(name, { ok: true, cams, preset, codec: "h264", profile: "high", engine: "retina", presentation: "immediate", substream: false, grid: grid(cams), end, ...extra }); };
const suite = o.suite;
if (suite === "quick") {
  for (const [n, p] of [[1, "720p25"], [2, "720p25"], [4, "720p25"], [1, "1080p25"], [4, "1080p25"]]) scenario(`quick-${n}x${p}`, n, p, { timing: { lockToHiddenMs: 40, canvasesWhileLocked: 0 }, fullscreen: { tiles: { cam1: tile() } } });
  save("quick-recovery", { ok: true, lock: { lockToHiddenMs: 35, canvasesWhileLocked: 0 }, interrupt5s: { recoveryAfterSourceMs: 2500 }, workerKill: { recoveryMs: 1800 }, end });
} else if (suite === "matrix") {
  for (const [n, p] of [[1, "720p25"], [4, "720p25"], [4, "1080p25"], [2, "720p25"], [1, "1080p25"], [2, "1080p25"], [1, "720p30"], [4, "720p15"], [2, "1080p30"]]) scenario(`matrix-${n}x${p}-r1`, n, p, { timing: { lockToHiddenMs: 30, canvasesWhileLocked: 0 } });
} else if (suite === "codecs") {
  // The bench's codec records: Main and Main 10 through both engines.
  for (const p of ["main", "main10"]) for (const e of ["retina", "ffmpeg"]) {
    const broken = mode === "main10-error" && p === "main10";
    save(`codec-h265-${p}-${e}`, { ok: true, codec: "h265", profile: p, engine: e, decoded: !broken, grid: broken ? null : grid(1), state: broken ? "error" : "playing", reason: broken ? "decode_error (fixture)" : undefined, end });
  }
} else if (suite === "mjpeg") {
  for (const [n, p] of [[1, "720p25"], [4, "720p15"]]) {
    if (mode === "no-stream" && n === 4) save(`mjpeg-${n}x${p}`, { ok: false, cams: n, preset: p, codec: "mjpeg", stream: { ok: false }, end });
    else scenario(`mjpeg-${n}x${p}`, n, p, { codec: "mjpeg" });
  }
} else if (suite === "hardware") {
  for (const [n, p, c] of [[1, "1080p25", "h264"], [4, "1080p25", "h264"], [1, "720p25", "h265"]]) scenario(`hw-${n}x${p}-${c}`, n, p, { codec: c, diagnostics: { decoderPreference: "prefer-hardware" } });
  if (process.platform === "win32" || process.env.SFL_FAKE_TELEMETRY === "1") {
    // Video Decode engine samples for the fixture's own GPU process (pid 2) inside each window.
    const samples = [0, 3, 6].map((s) => ({ time: new Date(Date.now() - 9000 + s * 1000).toISOString(), instance: "pid_2_luid_0x0_phys_0_eng_1_engtype_VideoDecode", value: 12 }));
    fs.writeFileSync(path.join(o.out, "fixture-windows-gpu-telemetry.json"), JSON.stringify({ available: true, adapters: ["fixture adapter"], samples }));
  }
} else if (suite === "faults") {
  save("faults-2x720p25", { ok: true, lockCycles: { lockToHiddenMax: 50, canvasesWhileLockedTotal: 0 }, interrupt5s: { recoveryAfterSourceMs: 3000 }, workerKill: { recoveryMs: 2000 }, rendererCrash: { lockedAfterReload: true }, end });
} else if (suite === "compare") {
  for (const r of ["2d", "webgl"]) scenario(`renderer-${r}-4x1080p25`, 4, "1080p25", { painterInUse: r });
} else if (suite === "stability") {
  const minutes = Number(o["stability-minutes"]) || 2;
  const windows = [];
  for (let m = 1; m <= minutes; m++) {
    const memory = mode === "grow" ? 12 * (1 + m / 10) : 12;
    windows.push({ minute: m, at: new Date(Date.now() - (minutes - m) * 60_000).toISOString(), seconds: 60, deliveredFpsMean: 25, minDeliveredFps: 25, latencyP95Max: 80, intervalP95Max: 45, gaps: 0,
      appTreeMemMiB: 380 + (mode === "grow" ? m * 50 : 0), workersMemMiB: memory, workersPrivateMiB: memory, workersHeapLiveMiB: 1, rendererMemMiB: 90, rendererHeapMiB: 20, appTreeCpu: 20, labCpu: 50,
      memoryBasis: "footprint", stallsOver2s: 0, minShownOfSource: 1, catchUpFrames: 0, generatorFpsMin: 25, events: mode === "interrupt" && m === 1 ? ["lock-screen"] : [] });
    progress({ type: "minute", minute: m, of: minutes, window: windows.at(-1) });
  }
  const g = (k) => ({ firstMiB: windows[0][k], lastMiB: windows.at(-1)[k], growthPct: Math.round((10_000 * (windows.at(-1)[k] - windows[0][k])) / windows[0][k]) / 100 });
  save(`stability-4x1080p25-${minutes}min`, { ok: true, preset: "1080p25", minutes, windows, workerGrowth: g("workersMemMiB"), treeGrowth: g("appTreeMemMiB"),
    diagnostics: { stallsOver2s: 0, minutesWithoutVideo: 0, workerPrivateGrowth: g("workersPrivateMiB"), belowMinimumCauses: {}, intervalOverCauses: {}, aboveSourceCauses: {} }, restarts: { cam1: 0 }, end });
} else {
  scenario(`${suite}-1x720p25`, 1, "720p25");
}
fs.writeFileSync(path.join(o.out, "summary.json"), JSON.stringify({ suite }));
process.exit(0);
