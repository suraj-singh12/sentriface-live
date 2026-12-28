// Qualification kit: ZIP writer, sanitizer, acceptance rules, profiles and the
// engine's finalize, interrupted-run recovery, missing-dependency and
// simulated-failure paths. No application launch (see tests/e2e for that).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { crc32, zipBuffers } from "../../qualify/zip.mjs";
import { sanitizeJson, sanitizer } from "../../qualify/sanitize.mjs";
import { evaluate, capacityGroups } from "../../qualify/acceptance.mjs";
import { PROFILES, estimateSeconds, stepsFor } from "../../qualify/profiles.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const mode = buf.readUInt32LE(p + 38) >>> 16;
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString();
    const body = buf.subarray(local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28) + size);
    const data = method === 8 ? zlib.inflateRawSync(body) : body;
    out.push({ name, data, crcOk: crc32(data) === crc, mode: mode & 0o777 });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

test("ZIP entries round-trip with CRC and keep executable modes", () => {
  const zip = zipBuffers([{ name: "a/readme.txt", data: Buffer.from("hello ".repeat(100)) }, { name: "a/run.command", data: Buffer.from("#!/bin/bash\n"), mode: 0o755 }]);
  const files = unzip(zip);
  assert.equal(files.length, 2);
  assert.equal(files[0].data.toString(), "hello ".repeat(100));
  assert.ok(files.every((f) => f.crcOk));
  assert.equal(files[1].mode, 0o755);
  assert.equal(files[0].mode, 0o644);
});

test("the sanitizer removes personal paths, names, credentials and addresses", () => {
  const kit = path.resolve("/Users/alice/Downloads/kit");
  const clean = sanitizer({ kitRoot: kit });
  const home = os.homedir();
  const user = os.userInfo().username;
  const text = [
    `${kit}${path.sep}results${path.sep}x.json`, `${kit.replace(/\\/g, "/")}/results/y.json`, `${home}/private/file`, `user=${user}`, `host ${os.hostname()}`,
    "rtsp://admin:secret@192.168.1.20:554/stream", "password: hunter2", "loopback rtsp://127.0.0.1:8554/cam1",
    "mac 00:11:22:33:44:55", "uuid 123e4567-e89b-12d3-a456-426614174000", "driver 10.0.26100.1150",
  ].join("\n");
  const out = clean(text);
  assert.ok(out.includes(`<kit>${path.sep}results${path.sep}x.json`), out);
  assert.ok(out.includes("<kit>/results/y.json"), out);
  assert.ok(!out.includes(home) || home.length < 3);
  if (user.length >= 3) assert.ok(!out.includes(`user=${user}`));
  assert.ok(!out.includes("secret@") && !out.includes("hunter2") && !out.includes("192.168.1.20"));
  assert.ok(out.includes("127.0.0.1:8554"), "loopback addresses stay");
  assert.ok(!out.includes("00:11:22:33:44:55") && !out.includes("123e4567"));
  assert.ok(out.includes("10.0.26100.1150"), "version numbers are not addresses");
});

const tile = (o = {}) => ({ deliveredFps: 25, sourceFps: 25, deliveredRatio: 1, droppedPct: 0, intervalP50: 40, intervalP95: 45, intervalP99: 50, latencyP50: 60, latencyP95: 80, latencyP99: 90, stampMissPct: 0, ...o });
// One tile report per camera, as the bench writes them: the given tiles, repeated to fill the count.
const rec = (name, cams, preset, tiles, extra = {}) => ({ name, cams, preset, codec: "h264", labMode: "live", environment: {}, grid: { tiles: Object.fromEntries(Array.from({ length: cams }, (_, i) => [`cam${i + 1}`, tiles[i % tiles.length]])),
  processes: { appTree: { memMeanMiB: 500, cpuMean: 20 }, workers: { memMeanMiB: 10 }, lab: { cpuMean: 50 }, memoryBasis: "footprint", byType: {} } },
  timing: { lockToHiddenMs: 30, canvasesWhileLocked: 0 }, end: { shutdownMs: 200, survivingProcesses: 0, exit: { code: 0 } }, ...extra });

test("capacity states follow the documented targets without relaxing them", () => {
  const records = [
    rec("matrix-4x720p25-h264-retina-r1", 4, "720p25", [tile(), tile()]),
    rec("matrix-4x1080p25-h264-retina-r1", 4, "1080p25", [tile({ deliveredRatio: 0.96, deliveredFps: 24 })]),
    rec("matrix-4x1080p25-h264-retina-r2", 4, "1080p25", [tile({ deliveredRatio: 0.9, deliveredFps: 22.5 })]),
    rec("matrix-4x1080p25-h264-retina-r3", 4, "1080p25", [tile({ deliveredRatio: 0.97, intervalP95: 61 })]),
    rec("matrix-2x1080p25-h264-retina-r1", 2, "1080p25", [tile({ latencyP95: 520 })]),
  ];
  const caps = Object.fromEntries(capacityGroups(records).map((c) => [c.key, c]));
  assert.equal(caps["4x720p25"].overall, "PASS");
  assert.equal(caps["4x1080p25"].delivery, "PARTIAL", "median passes, one run below 95%");
  assert.equal(caps["4x1080p25"].interval, "PARTIAL", "61 ms against a 60 ms limit in one run");
  assert.equal(caps["2x1080p25"].latency, "FAIL");
  const ev = evaluate(records, { platform: "darwin", arch: "arm64", cpuModel: "Apple M3" });
  assert.equal(ev.verdict, "FAIL");
  assert.equal(ev.checks.find((c) => c.id === "lock").state, "PASS");
  assert.equal(ev.checks.find((c) => c.id === "m3-memory").state, "PASS");
  assert.match(ev.recommended, /4 cameras at 720p/);
  assert.match(ev.recommended, /configurations tested/);
});

test("replay results never count for latency and substreams never count as 1080p grid playback", () => {
  const records = [rec("capacity-4x1080p25-r1", 4, "1080p25", [tile({ latencyP95: null })], { labMode: "replay" }), rec("substream-4x1080p25-grid360p-r1", 4, "1080p25", [tile()], { substream: true })];
  assert.equal(capacityGroups(records).length, 0);
  assert.equal(evaluate(records, {}).checks.find((c) => c.id === "latency").state, "NOT TESTED");
});

test("memory, endurance and codec rules", () => {
  const four = rec("matrix-4x1080p25-h264-retina-r1", 4, "1080p25", [tile()]);
  const ws = { ...four, grid: { ...four.grid, processes: { ...four.grid.processes, memoryBasis: "workingSet", appTree: { memMeanMiB: 700 } } } };
  assert.equal(evaluate([ws], { platform: "darwin", arch: "arm64", cpuModel: "Apple M3" }).checks.find((c) => c.id === "m3-memory").state, "BLOCKED", "working set is not the footprint definition");
  assert.equal(evaluate([four], { platform: "win32", arch: "x64" }).checks.find((c) => c.id === "m3-memory").state, "NOT TESTED");
  const windows = (n, mem) => Array.from({ length: n }, (_, i) => ({ minute: i + 1, workersMemMiB: mem(i), deliveredFpsMean: 25, minDeliveredFps: 25 }));
  const stab = (n, pct) => ({ name: `stability-4x1080p25-${n}min`, environment: {}, windows: windows(n, () => 10), workerGrowth: { growthPct: pct }, diagnostics: { stallsOver2s: 1, minutesWithoutVideo: 0 }, restarts: {}, end: { survivingProcesses: 0, shutdownMs: 100 } });
  assert.equal(evaluate([stab(15, 1)]).checks.find((c) => c.id === "worker-growth").state, "PARTIAL");
  assert.equal(evaluate([stab(60, 5.1)]).checks.find((c) => c.id === "worker-growth").state, "FAIL");
  assert.equal(evaluate([stab(60, 4.9)]).checks.find((c) => c.id === "worker-growth").state, "PASS");
  assert.equal(evaluate([stab(60, 4.9)]).checks.find((c) => c.id === "stalls").state, "PASS");
  // Windows trims working sets: a falling acceptance basis with rising private memory is not a pass.
  const trimmed = stab(60, -47);
  trimmed.diagnostics = { ...trimmed.diagnostics, workerPrivateGrowth: { growthPct: 64 } };
  assert.equal(evaluate([trimmed]).checks.find((c) => c.id === "worker-growth").state, "PARTIAL");
  const h265 = { name: "codec-h265-main-retina", engine: "retina", environment: {}, decoded: false, state: "unsupported", reason: "decoder_unsupported" };
  assert.equal(evaluate([h265]).checks.find((c) => c.id === "h265").state, "UNSUPPORTED");
  const orphan = { ...four, end: { ...four.end, survivingProcesses: 1 } };
  assert.equal(evaluate([orphan]).checks.find((c) => c.id === "orphans").state, "FAIL");
});

test("profiles use existing bench suites and the quick test stays within ten minutes", () => {
  const run = fs.readFileSync(path.join(ROOT, "bench", "run.mjs"), "utf8");
  const suites = new Set([...run.slice(run.indexOf("const suites = {")).matchAll(/(\w+): \[suite/g)].map((m) => m[1]));
  for (const [name] of Object.entries(PROFILES)) {
    for (const step of stepsFor(name, { webgl: true })) {
      for (const s of step.args[step.args.indexOf("--suite") + 1].split(",")) assert.ok(suites.has(s), `${name}/${step.id} uses unknown suite ${s}`);
    }
  }
  assert.ok(estimateSeconds("quick") <= 600);
  assert.ok(estimateSeconds("hour") >= 3600);
});

// Engine paths, each in its own results folder.
function engine(args, env = {}) {
  return spawnSync(process.execPath, [path.join(ROOT, "qualify", "engine.mjs"), ...args], { cwd: ROOT, encoding: "utf8", timeout: 120_000, env: { ...process.env, SFL_QUALIFY_NO_GPU_PROBE: "1", ...env } });
}

test("finalize builds a sanitized report, CSV, checksums and a ZIP from partial records", () => {
  const results = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-q-"));
  const dir = path.join(results, "2026-01-01T00-00-00-quick");
  fs.mkdirSync(path.join(dir, "raw", "quick"), { recursive: true });
  fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify({ profile: "quick", title: "Quick qualification", status: "cancelled", revision: "abc", startedAt: "2026-01-01T00:00:00Z", finishedAt: "2026-01-01T00:03:00Z", steps: [] }));
  const r = rec("quick-4x720p25", 4, "720p25", [tile()]);
  r.end.dataFiles = [{ file: path.join(os.homedir(), "secret.txt") }];
  fs.writeFileSync(path.join(dir, "raw", "quick", "quick-4x720p25.json"), JSON.stringify(r));
  fs.writeFileSync(path.join(dir, "raw", "computer.json"), JSON.stringify({ facts: { platform: "darwin", arch: "arm64", cpuModel: "Apple M3" }, items: [] }));
  const out = engine(["finalize", "--session", dir], { SFL_RESULTS_DIR: results });
  assert.equal(out.status, 0, out.stderr);
  const exp = path.join(dir, "export");
  for (const f of ["report.html", "results.json", "capacity.csv", "scenarios.csv", "SHA256SUMS", "README.txt"]) assert.ok(fs.existsSync(path.join(exp, f)), f);
  const all = fs.readdirSync(exp, { recursive: true }).filter((f) => fs.statSync(path.join(exp, f)).isFile()).map((f) => fs.readFileSync(path.join(exp, f), "utf8")).join("\n");
  assert.ok(!all.includes(os.homedir()), "home path removed");
  assert.match(fs.readFileSync(path.join(exp, "report.html"), "utf8"), /ended early/);
  for (const line of fs.readFileSync(path.join(exp, "SHA256SUMS"), "utf8").trim().split("\n")) {
    const [sum, file] = line.split(/\s+/);
    assert.equal(execFileSync(process.execPath, ["-e", `process.stdout.write(require("crypto").createHash("sha256").update(require("fs").readFileSync(${JSON.stringify(path.join(exp, file))})).digest("hex"))`]).toString(), sum, file);
  }
  const zip = fs.readdirSync(results).find((f) => f.endsWith(".zip"));
  assert.ok(zip);
  assert.ok(unzip(fs.readFileSync(path.join(results, zip))).every((f) => f.crcOk));
});

test("an interrupted run is recovered: stale lock removed, partial results kept and reported", () => {
  const results = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-q-"));
  const dir = path.join(results, "2026-01-02T00-00-00-hour");
  fs.mkdirSync(path.join(dir, "raw"), { recursive: true });
  fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify({ profile: "hour", title: "One-hour stability test", status: "running", revision: "abc", startedAt: "2026-01-02T00:00:00Z", steps: [] }));
  // A process id that cannot be alive.
  fs.writeFileSync(path.join(results, ".qualify.lock"), JSON.stringify({ pid: 2 ** 22 + 12345, profile: "hour", session: dir, startedAt: Date.now() - 1000 }));
  const out = engine(["cleanup"], { SFL_RESULTS_DIR: results });
  assert.equal(out.status, 0, out.stderr);
  assert.ok(!fs.existsSync(path.join(results, ".qualify.lock")));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "session.json"), "utf8")).status, "interrupted");
  assert.ok(fs.existsSync(path.join(dir, "export", "report.html")));
});

test("a missing camera worker blocks the run with a plain explanation, before anything starts", () => {
  const results = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-q-"));
  const out = engine(["run", "--profile", "quick"], { SFL_RESULTS_DIR: results, SFL_WORKER: path.join(results, "missing-worker") });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /BLOCKED/);
  const dir = fs.readdirSync(results).find((f) => f.endsWith("-quick"));
  const s = JSON.parse(fs.readFileSync(path.join(results, dir, "session.json"), "utf8"));
  assert.equal(s.status, "blocked");
  assert.ok(s.blockedBy.some((b) => b.startsWith("Camera worker")));
  assert.ok(!fs.existsSync(path.join(results, ".qualify.lock")), "lock released");
});

test("a failing step is recorded, the run continues to a report, and the lock is released", () => {
  const results = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-q-"));
  const out = engine(["run", "--profile", "quick", "--simulate", "fail-step"], { SFL_RESULTS_DIR: results });
  assert.equal(out.status, 0, out.stderr);
  const dir = fs.readdirSync(results).find((f) => f.endsWith("-quick"));
  const s = JSON.parse(fs.readFileSync(path.join(results, dir, "session.json"), "utf8"));
  assert.equal(s.steps[0].status, "failed");
  assert.equal(s.status, "completed with errors");
  assert.ok(fs.existsSync(path.join(results, dir, "export", "report.html")));
  assert.ok(!fs.existsSync(path.join(results, ".qualify.lock")));
});

test("a second run refuses to start while one is running", () => {
  const results = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-q-"));
  fs.writeFileSync(path.join(results, ".qualify.lock"), JSON.stringify({ pid: process.pid, profile: "full", session: path.join(results, "x"), startedAt: Date.now() }));
  const out = engine(["run", "--profile", "quick"], { SFL_RESULTS_DIR: results });
  assert.notEqual(out.status, 0);
  assert.match(out.stderr + out.stdout, /already running/);
});

// Regression (SL-A01b final correction): decoding with prefer-hardware alone was
// reported as a hardware-decoding PASS, and the overall verdict could be PASS
// with that evidence missing.
const hwRec = (codec, from, to, { ok = true, gpuPids = [500], preference = "prefer-hardware", advertised = undefined } = {}) => ({
  name: `hw-1x1080p25-${codec}`, codec, cams: 1, preset: "1080p25", environment: {}, ok,
  diagnostics: { decoderPreference: preference, ...(advertised === undefined ? {} : { decoderSupport: { [codec === "h264" ? "h264-high-1080p" : "h265-main"]: { "prefer-hardware": advertised } } }) },
  grid: ok ? { tiles: { cam1: tile() }, window: { from, to }, gpuPids, appPids: [400, ...gpuPids], processes: { appTree: {}, workers: {}, byType: {} } } : undefined,
});
const telemetry = (samples) => ({ files: 1, available: true, samples });

test("prefer-hardware decoding alone never gives a hardware-decoding PASS", () => {
  const recs = [hwRec("h264", 1000, 11000), hwRec("h265", 20000, 30000)];
  const mac = evaluate(recs, { platform: "darwin", arch: "arm64" });
  for (const id of ["hw-h264", "hw-h265"]) {
    const c = mac.checks.find((x) => x.id === id);
    assert.equal(c.state, "PARTIAL", id);
    assert.match(c.value, /inconclusive/);
    assert.match(c.detail, /administrator/);
  }
  const notPreferred = evaluate([hwRec("h264", 1000, 11000, { preference: "no-preference" })], { platform: "win32", arch: "x64", telemetry: telemetry([{ at: 5000, pid: 500, value: 30 }]) });
  assert.equal(notPreferred.checks.find((x) => x.id === "hw-h264").state, "PARTIAL", "default decoder choice is not hardware evidence");
  const win = evaluate(recs, { platform: "win32", arch: "x64", telemetry: { files: 1, available: false, samples: [] } });
  assert.match(win.checks.find((x) => x.id === "hw-h264").value, /unavailable/);
});

test("decoder telemetry from SentriFace Live's own GPU process during the window is required, per codec", () => {
  const recs = [hwRec("h264", 1000, 11000), hwRec("h265", 20000, 30000)];
  const busyH264 = telemetry([{ at: 5000, pid: 500, value: 23 }, { at: 25000, pid: 500, value: 0 }]);
  const ev = evaluate(recs, { platform: "win32", arch: "x64", telemetry: busyH264 });
  assert.equal(ev.checks.find((c) => c.id === "hw-h264").state, "PASS");
  assert.equal(ev.checks.find((c) => c.id === "hw-h265").state, "PARTIAL", "H.265 judged on its own window");
  assert.match(ev.checks.find((c) => c.id === "hw-h265").value, /idle/);
  const otherProcess = telemetry([{ at: 5000, pid: 999, value: 40 }, { at: 25000, pid: 999, value: 40 }]);
  assert.equal(evaluate(recs, { platform: "win32", arch: "x64", telemetry: otherProcess }).checks.find((c) => c.id === "hw-h264").state, "PARTIAL", "another program's decoding does not count");
  const outside = telemetry([{ at: 50000, pid: 500, value: 40 }]);
  assert.match(evaluate(recs, { platform: "win32", arch: "x64", telemetry: outside }).checks.find((c) => c.id === "hw-h264").value, /did not cover/);
});

test("no hardware decoder: H.264 fails the baseline, H.265 is unsupported", () => {
  const recs = [hwRec("h264", 0, 1, { ok: false, advertised: false }), hwRec("h265", 0, 1, { ok: false, advertised: false })];
  const ev = evaluate(recs, { platform: "win32", arch: "x64" });
  assert.equal(ev.checks.find((c) => c.id === "hw-h264").state, "FAIL");
  assert.equal(ev.checks.find((c) => c.id === "hw-h265").state, "UNSUPPORTED");
  // A run that did not stream although a decoder was advertised, or without the probe, is not a decoder verdict.
  for (const advertised of [true, undefined]) {
    const e = evaluate([hwRec("h264", 0, 1, { ok: false, advertised })], { platform: "win32", arch: "x64" });
    assert.equal(e.checks.find((c) => c.id === "hw-h264").state, "PARTIAL", String(advertised));
  }
});

test("the overall verdict is never PASS while mandatory evidence is missing or inconclusive", () => {
  const good = rec("quick-4x720p25", 4, "720p25", [tile()]);
  const quick = evaluate([good], { platform: "darwin", arch: "arm64", cpuModel: "Apple M3" });
  assert.equal(quick.checks.filter((c) => c.state !== "NOT TESTED").every((c) => c.state === "PASS"), true, "everything tested passed");
  assert.equal(quick.verdict, "PARTIAL", "but a quick test is not a qualification");
  assert.ok(quick.incomplete.some((c) => c.id === "hw-h264") && quick.incomplete.some((c) => c.id === "worker-growth"));
  // Everything conclusive except hardware decoding evidence on a Mac.
  const all = [
    rec("matrix-4x1080p25-h264-retina-r1", 4, "1080p25", [tile()]),
    { name: "faults-2x720p", environment: {}, interrupt5s: { recoveryAfterSourceMs: 2000 }, workerKill: { recoveryMs: 2000 }, lockCycles: { lockToHiddenMax: 30, canvasesWhileLockedTotal: 0 }, rendererCrash: { lockedAfterReload: true }, end: { shutdownMs: 200, survivingProcesses: 0, exit: { code: 0 } } },
    { name: "stability-4x1080p25-60min", environment: {}, windows: Array.from({ length: 60 }, (_, i) => ({ minute: i + 1, workersMemMiB: 10 })), workerGrowth: { growthPct: 1 }, diagnostics: { stallsOver2s: 0, minutesWithoutVideo: 0, workerPrivateGrowth: { growthPct: 1 } }, restarts: {}, end: { shutdownMs: 100, survivingProcesses: 0 } },
    { name: "codec-h265-main-retina", engine: "retina", environment: {}, decoded: false, state: "unsupported" },
    hwRec("h264", 1000, 11000),
  ];
  const mac = evaluate(all, { platform: "darwin", arch: "arm64", cpuModel: "Apple M3", monitoring: { console: true } });
  assert.equal(mac.checks.find((c) => c.id === "hw-h264").state, "PARTIAL");
  assert.equal(mac.verdict, "PARTIAL");
  assert.deepEqual(mac.incomplete.map((c) => c.id), ["hw-h264"]);
  // With credible telemetry on Windows the same evidence set is a PASS.
  const win = evaluate(all, { platform: "win32", arch: "x64", telemetry: telemetry([{ at: 6000, pid: 500, value: 12 }]), monitoring: { console: true } });
  assert.equal(win.verdict, "PASS", JSON.stringify(win.incomplete));
  // The same evidence without any sleep or lock monitoring is not a PASS (audit L2).
  const unwatched = evaluate(all, { platform: "win32", arch: "x64", telemetry: telemetry([{ at: 6000, pid: 500, value: 12 }]) });
  assert.equal(unwatched.checks.find((c) => c.id === "uninterrupted").state, "NOT TESTED");
  assert.equal(unwatched.verdict, "PARTIAL");
});

// Regression (SL-A01b final audit): a short user name was replaced inside words, which
// altered field names in exported JSON (for example "max" inside "maxOpenFrames").
test("short user and host names are removed as words only", () => {
  const clean = sanitizer({ user: "max", host: "Maxs-MacBook-Air.local", home: "/Users/max", kitRoot: "/Users/max/kit" });
  const json = JSON.stringify({ maxOpenFrames: 1, intervalMax: 2, note: "user max on Maxs-MacBook-Air.local", file: "/Users/max/kit/results/a.json", other: "/Users/max/Desktop/b" });
  const out = JSON.parse(clean(json));
  assert.equal(out.maxOpenFrames, 1);
  assert.equal(out.intervalMax, 2);
  assert.equal(out.note, "user <user> on <host>");
  assert.equal(out.file, "<kit>/results/a.json");
  assert.equal(out.other, "<home>/Desktop/b");
});

// Regression (SL-A01b final audit): if the console closed or crashed, the engine kept
// running the test unattended and held the single-test lock.
test("a closed console pipe cancels the run, keeps partial results and releases the lock", async () => {
  const { spawn } = await import("node:child_process");
  const results = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-q-"));
  const child = spawn(process.execPath, [path.join(ROOT, "qualify", "engine.mjs"), "run", "--profile", "quick", "--json", "--simulate", "slow-step"],
    { cwd: ROOT, env: { ...process.env, SFL_RESULTS_DIR: results, SFL_QUALIFY_NO_GPU_PROBE: "1" }, stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (c) => { out += c; });
  const until = async (pred, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (pred()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  assert.ok(await until(() => out.includes('"type":"step"'), 20000), out);
  child.stdin.write("power suspend\n");
  await new Promise((r) => setTimeout(r, 300));
  child.stdin.end(); // the console went away
  const code = await new Promise((r) => child.on("exit", r));
  assert.equal(code, 0);
  const dir = fs.readdirSync(results).find((f) => f.endsWith("-quick"));
  const s = JSON.parse(fs.readFileSync(path.join(results, dir, "session.json"), "utf8"));
  assert.equal(s.status, "cancelled");
  assert.equal(s.cancelReason, "console closed");
  assert.equal(s.powerEvents?.[0]?.kind, "suspend");
  const r = JSON.parse(fs.readFileSync(path.join(results, dir, "export", "results.json"), "utf8"));
  assert.equal(r.evaluation.checks.find((c) => c.id === "uninterrupted").state, "BLOCKED", "sleep recorded against the run");
  assert.match(fs.readFileSync(path.join(results, dir, "export", "report.html"), "utf8"), /went to sleep or locked/);
  assert.ok(!fs.existsSync(path.join(results, ".qualify.lock")));
});

test("results ZIPs verify, and any change to their contents is detected", async () => {
  const { verifyResultsZip } = await import("../../qualify/engine.mjs");
  const { readZip, zipBuffers } = await import("../../qualify/zip.mjs");
  const results = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-q-"));
  const dir = path.join(results, "2026-01-03T00-00-00-quick");
  fs.mkdirSync(path.join(dir, "raw", "quick"), { recursive: true });
  fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify({ profile: "quick", title: "Quick qualification", status: "completed", revision: "abc", startedAt: "2026-01-03T00:00:00Z", steps: [] }));
  fs.writeFileSync(path.join(dir, "raw", "quick", "quick-4x720p25.json"), JSON.stringify(rec("quick-4x720p25", 4, "720p25", [tile()])));
  assert.equal(engine(["finalize", "--session", dir], { SFL_RESULTS_DIR: results }).status, 0);
  const zip = path.join(results, fs.readdirSync(results).find((f) => f.endsWith(".zip")));
  const good = verifyResultsZip(zip);
  assert.equal(good.ok, true, JSON.stringify(good.problems));
  assert.equal(good.zipChecksum, "matches");
  assert.equal(good.revision, "abc");
  // Tamper with one record and rebuild the ZIP: the inner checksums catch it.
  const entries = readZip(fs.readFileSync(zip)).map((e) => (e.name.endsWith("results.json") ? { ...e, data: Buffer.from(e.data.toString().replace('"completed"', '"edited"')) } : e));
  const tampered = path.join(results, "tampered.zip");
  fs.writeFileSync(tampered, zipBuffers(entries));
  const bad = verifyResultsZip(tampered);
  assert.equal(bad.ok, false);
  assert.ok(bad.problems.some((p) => p.includes("results.json")), JSON.stringify(bad.problems));
});

test("a macOS decoder-connection observation is reported but never turns into a PASS", () => {
  const r = hwRec("h265", 1000, 11000);
  r.grid.ioClients = { samples: 5, errors: 0, classes: { AppleAVDUserClient: 5 }, decoderClasses: ["AppleAVDUserClient"] };
  const c = evaluate([r], { platform: "darwin", arch: "arm64", cpuModel: "Apple M3" }).checks.find((x) => x.id === "hw-h265");
  assert.equal(c.state, "PARTIAL");
  assert.match(c.detail, /Observation, not proof: decoder driver connections \(AppleAVDUserClient\)/);
});


// ---------------------------------------------------------------- independent Linux audit (27 Dec 2026)

test("L1: IPv6 addresses are replaced in every form, loopback and lookalikes are kept", () => {
  const clean = sanitizer({ kitRoot: "/kit", user: "zed", host: "box", home: "/home/zed" });
  const cases = {
    "peer 2001:db8::1234 left": "peer <address> left",
    "rtsp://[2001:db8::1234]:8554/cam1": "rtsp://[<address>]:8554/cam1",
    "2001:0db8:0000:0000:0000:ff00:0042:8329.": "<address>.",
    "link fe80::1%eth0 and fe80::abcd:1%12": "link <address> and <address>",
    "mapped ::ffff:192.0.2.1": "mapped ::ffff:<address>",
    "unique fd00::1": "unique <address>",
    "192.0.2.1 and 2001:db8::1234": "<address> and <address>",
  };
  for (const [input, want] of Object.entries(cases)) assert.equal(clean(input), want, input);
  for (const keep of ["::1", "[::1]:80", "0:0:0:0:0:0:0:1", "17:58:39.992Z", "2026-12-27T17:58:40Z", "std::string", "10.0.26100.1150"]) assert.equal(clean(keep), keep, keep);
  assert.equal(clean("aa:bb:cc:dd:ee:ff"), "<mac>");
  assert.deepEqual(sanitizeJson({ peers: ["2001:db8::1", "fe80::2%en0"], ok: 1 }, clean), { peers: ["<address>", "<address>"], ok: 1 });
});

test("L1: no IPv6 or IPv4 address survives in any exported file or the results ZIP", async () => {
  const results = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-l1-"));
  const dir = path.join(results, "2026-12-27T10-00-00-quick");
  fs.mkdirSync(path.join(dir, "raw", "quick"), { recursive: true });
  fs.mkdirSync(path.join(dir, "logs"), { recursive: true });
  const addr = "camera 2001:db8::1234 via [fe80::1%eth0]:554 and 192.0.2.1";
  fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify({ profile: "quick", title: "Quick", status: "completed", revision: "test", steps: [{ id: "quick", status: "completed" }], note: addr }));
  fs.writeFileSync(path.join(dir, "raw", "computer.json"), JSON.stringify({ facts: { platform: "win32", arch: "x64", adapter: addr }, items: [] }));
  fs.writeFileSync(path.join(dir, "raw", "quick", "quick-1x720p25.json"), JSON.stringify({ ...rec("quick-1x720p25", 1, "720p25", [tile()]), peer: addr }));
  fs.writeFileSync(path.join(dir, "raw", "system.jsonl"), JSON.stringify({ type: "event", kind: "display-change", wall: 1, displays: addr }) + "\n");
  fs.writeFileSync(path.join(dir, "logs", "quick.log"), `${addr}\n`);
  const out = engine(["finalize", "--session", dir], { SFL_RESULTS_DIR: results });
  assert.equal(out.status, 0, out.stderr);
  const { readZip } = await import("../../qualify/zip.mjs");
  const zip = fs.readdirSync(results).find((f) => f.endsWith(".zip"));
  const texts = [...listAll(path.join(dir, "export")).map((f) => fs.readFileSync(f, "latin1")), ...readZip(fs.readFileSync(path.join(results, zip))).map((e) => e.data.toString("latin1"))];
  for (const t of texts) for (const leak of ["2001:db8", "fe80::1", "192.0.2.1"]) assert.ok(!t.includes(leak), `${leak} survived`);
  assert.ok(texts.some((t) => t.includes("<address>")), "addresses were replaced, not dropped");
});

function listAll(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listAll(path.join(d, e.name)) : [path.join(d, e.name)])); }

test("L2: no sleep or lock events is a PASS only when monitoring was active and locks are reported", () => {
  const recs = [rec("quick-1x720p25", 1, "720p25", [tile()])];
  const state = (o) => evaluate(recs, o).checks.find((c) => c.id === "uninterrupted");
  assert.equal(state({ platform: "linux", arch: "x64" }).state, "NOT TESTED", "absent monitoring (audit case)");
  assert.equal(state({ platform: "win32", arch: "x64", powerEvents: [] }).state, "NOT TESTED", "an empty list without a monitor is absent, not clean");
  assert.equal(state({ platform: "win32", arch: "x64", monitoring: { console: true } }).state, "PASS", "monitored and empty");
  assert.equal(state({ platform: "win32", arch: "x64", monitoring: { systemSamples: 40 } }).state, "NOT TESTED", "sleep watched, locks not");
  assert.equal(state({ platform: "linux", arch: "x64", monitoring: { console: true, systemSamples: 40 } }).state, "NOT TESTED", "Linux does not report locks");
  const watched = [{ ...recs[0], grid: { ...recs[0].grid, hostEvents: [] } }];
  assert.equal(evaluate(watched, { platform: "darwin", arch: "arm64" }).checks.find((c) => c.id === "uninterrupted").state, "PASS", "SentriFace Live's own monitor");
  assert.equal(state({ platform: "linux", arch: "x64", powerEvents: [{ kind: "lock-screen", at: "2026-12-27T10:00:00Z" }] }).state, "BLOCKED", "an observed interruption always blocks");
  assert.equal(state({ platform: "win32", arch: "x64", monitoring: { systemSamples: 5 }, powerEvents: [{ kind: "suspend-gap", at: "2026-12-27T10:00:00Z" }] }).state, "BLOCKED");
});

test("L2: a lock timing without its surface count is not a pass; counts and timings are both judged", () => {
  const lock = (timing) => evaluate([rec("quick-4x720p25", 4, "720p25", [tile()], { timing })], { platform: "linux", arch: "x64" }).checks.find((c) => c.id === "lock");
  assert.equal(lock({ lockToHiddenMs: 20 }).state, "NOT TESTED", "audit case: canvasesWhileLocked omitted");
  assert.match(lock({ lockToHiddenMs: 20 }).detail, /without a surface count/);
  assert.equal(lock({ lockToHiddenMs: 20, canvasesWhileLocked: 0 }).state, "PASS");
  assert.equal(lock({ lockToHiddenMs: 20, canvasesWhileLocked: 1 }).state, "FAIL");
  assert.equal(lock({ lockToHiddenMs: 150 }).state, "FAIL", "a measured slow lock fails even without its count");
  const mixed = evaluate([rec("quick-4x720p25", 4, "720p25", [tile()], { timing: { lockToHiddenMs: 20, canvasesWhileLocked: 0 } }), rec("quick-2x720p25", 2, "720p25", [tile()], { timing: { lockToHiddenMs: 25 } })], { platform: "linux", arch: "x64" });
  assert.equal(mixed.checks.find((c) => c.id === "lock").state, "PARTIAL");
});

test("L2 equivalents: missing configurations, failed streams, missing tiles and suite errors never pass silently", () => {
  const quick = ["1x720p25", "2x720p25", "4x720p25", "1x1080p25", "4x1080p25"];
  const all = quick.map((k) => { const [n, p] = k.split("x"); return rec(`quick-${k}`, Number(n), p, [tile()]); });
  const ev = (recs) => evaluate(recs, { platform: "win32", arch: "x64", plannedSteps: ["quick"], monitoring: { console: true } });
  const get = (e, id) => e.checks.find((c) => c.id === id);
  assert.equal(get(ev(all), "delivery").state, "PASS");
  const missing = ev(all.slice(0, 4));
  assert.equal(get(missing, "delivery").state, "PARTIAL", "4 × 1080p planned but never measured");
  assert.match(get(missing, "delivery").detail, /Not measured: 4 × 1080p25/);
  assert.equal(get(missing, "interval").state, "PARTIAL");
  const failed = ev([...all.slice(0, 4), { name: "quick-4x1080p25", cams: 4, preset: "1080p25", codec: "h264", environment: {}, ok: false, stream: { ok: false } }]);
  assert.equal(get(failed, "delivery").state, "FAIL", "a configuration that never streamed fails");
  assert.match(get(failed, "delivery").detail, /never streamed/);
  const threeTiles = { ...all[4], grid: { ...all[4].grid, tiles: { cam1: tile(), cam2: tile(), cam3: tile() } } };
  const tiles = ev([...all.slice(0, 4), threeTiles]);
  assert.equal(get(tiles, "delivery").state, "FAIL", "a camera without a tile report delivered nothing");
  const crashed = ev([...all, { name: "suite-error-suiteQuick", environment: {}, ok: false, error: "x" }]);
  assert.equal(get(crashed, "orphans").state, "PARTIAL", "launches without a shutdown record are unaccounted for");
  assert.equal(get(crashed, "shutdown").state, "PARTIAL");
  // Endurance: an interrupted run without its final record is judged on its minutes, never passed.
  const partial = { name: "stability-4x1080p25-60min", environment: {}, ok: false, partial: true, windows: Array.from({ length: 20 }, (_, i) => ({ minute: i + 1, minDeliveredFps: 25, workersMemMiB: 10 })), workerGrowth: { growthPct: 0 } };
  const p = evaluate([partial], { platform: "win32", arch: "x64" });
  assert.equal(get(p, "stalls").state, "PARTIAL");
  assert.equal(get(p, "worker-growth").state, "PARTIAL");
  const dark = { ...partial, windows: partial.windows.map((w, i) => (i === 5 ? { ...w, minDeliveredFps: 0 } : w)) };
  assert.equal(get(evaluate([dark], { platform: "win32", arch: "x64" }), "stalls").state, "FAIL");
  const noMem = { ...partial, diagnostics: { minutesWithoutVideo: 0, stallsOver2s: 0 }, workerGrowth: null };
  assert.equal(get(evaluate([noMem], { platform: "win32", arch: "x64" }), "worker-growth").state, "NOT TESTED", "missing figures are not an interruption");
});

test("H.265 and MJPEG: one good result never passes a variant that failed or was not measured (readiness audit R2)", () => {
  const grid = { tiles: { cam1: { deliveredFps: 25, deliveredRatio: 1, latencyP95: 60, intervalP95: 45 } } };
  const main = { name: "codec-h265-main-retina", engine: "retina", environment: {}, decoded: true, grid, state: "playing" };
  const main10Err = { name: "codec-h265-main10-retina", engine: "retina", environment: {}, decoded: false, grid: null, state: "error", reason: "decode_error" };
  const main10Unsup = { ...main10Err, state: "unsupported", reason: "decoder_unsupported" };
  const h = (recs, opts) => evaluate(recs, opts).checks.find((c) => c.id === "h265");
  assert.equal(h([main, main10Err]).state, "FAIL", "Main decoded, Main 10 failed without guidance");
  assert.match(h([main, main10Err]).value, /main10-retina: error decode_error/);
  assert.equal(h([main, main10Unsup]).state, "PASS", "each variant decodes or shows guidance");
  assert.equal(h([main], { plannedSteps: ["codecs"] }).state, "PARTIAL", "a planned variant without a record");
  assert.equal(h([], { plannedSteps: ["codecs"] }).state, "PARTIAL", "the planned step produced no codec record");
  assert.equal(h([main10Unsup, { ...main10Unsup, name: "codec-h265-main-retina" }], { plannedSteps: ["codecs"] }).state, "UNSUPPORTED");
  const mj = (name, withGrid) => ({ name, environment: {}, cams: 1, preset: "720p25", codec: "mjpeg", grid: withGrid ? grid : null, ok: withGrid });
  const m = (recs, opts) => evaluate(recs, opts).checks.find((c) => c.id === "mjpeg").state;
  assert.equal(m([mj("mjpeg-1x720p25", true), mj("mjpeg-4x720p15", false)]), "FAIL", "a scenario that never streamed");
  assert.equal(m([mj("mjpeg-1x720p25", true)]), "PASS");
  assert.equal(m([], { plannedSteps: ["mjpeg"] }), "PARTIAL");
});

test("hardware-only runs and MJPEG scenarios: decoded runs never pass for one that did not stream or was not measured (readiness follow-up R2b)", () => {
  const win = (from, to) => ({ from, to });
  const hw = (name, ok) => ({ name, environment: {}, codec: "h264", ok, cams: 1, preset: "1080p25", diagnostics: { decoderPreference: "prefer-hardware", decoderSupport: { "h264-high-1080p": { "prefer-hardware": true } } },
    grid: ok ? { tiles: { cam1: { deliveredFps: 25, deliveredRatio: 1 } }, window: win(1000, 11000), gpuPids: [500], appPids: [400] } : null });
  const tel = { files: 1, available: true, decodeSamples: 3, decodeActive: true, decodePeakPct: 12, adapters: [], samples: [{ at: 5000, pid: 500, value: 12 }] };
  const h = (recs) => evaluate(recs, { platform: "win32", arch: "x64", telemetry: tel }).checks.find((c) => c.id === "hw-h264");
  assert.equal(h([hw("hw-1x1080p25-h264", true)]).state, "PASS");
  assert.equal(h([hw("hw-1x1080p25-h264", true), hw("hw-4x1080p25-h264", false)]).state, "PARTIAL", "the 4-camera hardware run did not stream");
  assert.match(h([hw("hw-1x1080p25-h264", true), hw("hw-4x1080p25-h264", false)]).value, /1 hardware-only H.264 run did not stream/);
  const grid = { tiles: { cam1: { deliveredFps: 25, deliveredRatio: 1, intervalP95: 45 } } };
  const mj = { name: "mjpeg-1x720p25", environment: {}, cams: 1, preset: "720p25", codec: "mjpeg", grid };
  const m = (recs, opts) => evaluate(recs, opts).checks.find((c) => c.id === "mjpeg");
  assert.equal(m([mj], { plannedSteps: ["mjpeg"] }).state, "PARTIAL", "the 4-camera scenario has no record");
  assert.match(m([mj], { plannedSteps: ["mjpeg"] }).value, /not measured: 4x720p15/);
  assert.equal(m([mj, { ...mj, name: "mjpeg-4x720p15", cams: 4, preset: "720p15", grid: { tiles: Object.fromEntries([1, 2, 3, 4].map((i) => [`cam${i}`, grid.tiles.cam1])) } }], { plannedSteps: ["mjpeg"] }).state, "PASS");
});

test("a planned hardware-only run without any record cannot pass (readiness R2b)", () => {
  const hw = (name, codec) => ({ name, environment: {}, codec, ok: true, cams: 1, preset: "1080p25", diagnostics: { decoderPreference: "prefer-hardware" },
    grid: { tiles: { cam1: { deliveredFps: 25, deliveredRatio: 1 } }, window: { from: 1000, to: 11000 }, gpuPids: [500], appPids: [400] } });
  const tel = { files: 1, available: true, decodeSamples: 3, decodeActive: true, decodePeakPct: 12, adapters: [], samples: [{ at: 5000, pid: 500, value: 12 }] };
  const ev = (recs, planned) => evaluate(recs, { platform: "win32", arch: "x64", telemetry: tel, plannedSteps: planned }).checks;
  const one = [hw("hw-1x1080p25-h264", "h264")];
  assert.equal(ev(one, ["hardware"]).find((c) => c.id === "hw-h264").state, "PARTIAL", "hw-4x1080p25-h264 planned, not recorded");
  assert.equal(ev(one, ["hardware"]).find((c) => c.id === "hw-h265").state, "PARTIAL", "hw-1x720p25-h265 planned, not recorded");
  assert.equal(ev(one, null).find((c) => c.id === "hw-h265").state, "NOT TESTED", "not planned: untested, not partial");
  const all = [...one, hw("hw-4x1080p25-h264", "h264"), hw("hw-1x720p25-h265", "h265")];
  assert.equal(ev(all, ["hardware"]).find((c) => c.id === "hw-h264").state, "PASS");
  assert.equal(ev(all, ["hardware"]).find((c) => c.id === "hw-h265").state, "PASS");
});
