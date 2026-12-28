// Unattended qualification (campaign) with compressed durations: the real engine
// and orchestrator, with the bench replaced by tests/fixtures/fake-bench.mjs.
// Covers the whole sequence, retries, measured failures, the endurance gate,
// cancellation, interruption and resume, low storage, reuse and the final ZIP.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENGINE = path.join(ROOT, "qualify", "engine.mjs");
const FAKE = path.join(ROOT, "tests", "fixtures", "fake-bench.mjs");

function env(results, extra = {}) {
  return { ...process.env, SFL_RESULTS_DIR: results, SFL_QUALIFY_NO_GPU_PROBE: "1", SFL_BENCH_SCRIPT: FAKE, SFL_CAMPAIGN_ANY_PLATFORM: "1", SFL_CAMPAIGN_RETRY_DELAY_MS: "10",
    SFL_FAKE_BENCH_COUNTER: path.join(results, "counter"), SFL_QUALIFY_GUARD_MS: "200", ...extra };
}
function campaign(results, args, extra = {}) {
  return spawnSync(process.execPath, [ENGINE, "campaign", ...args], { cwd: ROOT, encoding: "utf8", timeout: 900_000, env: env(results, extra) });
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "sfl-campaign-"));
const state = (results) => {
  const d = fs.readdirSync(results).find((x) => x.includes("-campaign-"));
  return JSON.parse(fs.readFileSync(path.join(results, d, "campaign.json"), "utf8"));
};
const stage = (c, id) => c.stages.find((s) => s.id === id);
const finalZip = (results) => fs.readdirSync(results).find((x) => /^SentriFace-Live-(Windows-Complete|Mac-Essential)-.*\.zip$/.test(x));

test("Windows Complete runs every stage in order and ends with one verified ZIP", async () => {
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete", "--yes"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  assert.deepEqual(c.stages.map((s) => s.status), Array(8).fill("completed"));
  assert.equal(stage(c, "gate").result, "PASS");
  assert.ok(stage(c, "day").sessions.length === 1, "the 24-hour stage ran after the gate");
  assert.ok(c.verification.ok);
  assert.match(r.stdout, /Stage 7 of 8: 24-hour endurance/);
  assert.match(r.stdout, /estimated finish/);
  const zip = finalZip(results);
  const v = spawnSync(process.execPath, [ENGINE, "verify", "--zip", path.join(results, zip)], { encoding: "utf8" });
  assert.equal(v.status, 0, v.stdout);
  const { readZip } = await import("../../qualify/zip.mjs");
  const names = readZip(fs.readFileSync(path.join(results, zip))).map((e) => e.name.split("/").slice(1).join("/"));
  for (const f of ["dashboard.html", "results.json", "environment.json", "acceptance-matrix.csv", "SHA256SUMS", "stages/quick/report.html", "stages/full/results.json", "stages/hour/stability.csv", "stages/day/system.jsonl"]) assert.ok(names.includes(f), f);
  const html = fs.readFileSync(path.join(results, fs.readdirSync(results).find((x) => x.includes("-campaign-")), "export", "dashboard.html"), "utf8");
  for (const s of ["Stage-by-stage matrix", "Renderer comparison", "Hardware decoder evidence", "Camera capacity and recommendation", "Not verified by this run", "Revision and configuration"]) assert.match(html, new RegExp(s));
  assert.doesNotMatch(html, new RegExp(os.userInfo().username === "root" ? "\\/root\\/" : os.userInfo().username), "no personal paths");
  // Audit L1 in the consolidated ZIP: every entry, every format (the fixture writes addresses into logs and records).
  for (const e of readZip(fs.readFileSync(path.join(results, zip)))) {
    const t = e.data.toString("latin1");
    for (const leak of ["2001:db8", "fe80::1", "192.0.2.1"]) assert.ok(!t.includes(leak), `${leak} in ${e.name}`);
  }
});

test("a stage that stops before measuring is retried once; a measured failure is never retried", () => {
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: "quick=fail-transient-once,matrix=fail-measured" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  assert.equal(stage(c, "quick").attempts, 2);
  assert.match(r.stdout, /Retrying quick once/);
  assert.equal(stage(c, "full").attempts, 1, "no retry until pass");
  assert.equal(stage(c, "full").result, "FAIL");
  assert.equal(c.verdict, "FAIL");
  assert.equal(stage(c, "hour").status, "completed", "independent stages still run after a measured failure");
});

test("a retried step never hides a measured failure in the same stage (readiness audit R1)", () => {
  const results = tmp();
  // In the full stage, codecs stops before measuring once and is retried alone; matrix measured a failure.
  const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: "codecs=fail-transient-once,matrix=fail-measured" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  const full = stage(c, "full");
  assert.equal(full.attempts, 2, "codecs was retried");
  assert.match(r.stdout, /Retrying codecs once/);
  assert.equal(full.result, "FAIL", "the stage keeps the matrix failure measured before the retry");
  assert.equal(c.verdict, "FAIL");
  // A clean retry keeps the first attempt's steps: the stage is judged on all planned steps.
  const results2 = tmp();
  const r2 = campaign(results2, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: "codecs=fail-transient-once" });
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
  const full2 = stage(state(results2), "full");
  assert.equal(full2.attempts, 2);
  assert.ok(full2.evaluatedSteps.includes("matrix") && full2.evaluatedSteps.includes("codecs"), full2.evaluatedSteps?.join(","));
});

test("the run's verdict follows the consolidated evaluation, not the per-profile partial verdicts (readiness audit R3)", async () => {
  const { campaignVerdict } = await import("../../qualify/campaign.mjs");
  const run = (results) => ({ stages: [...results.map((r, k) => ({ id: `s${k}`, kind: "profile", result: r })), { id: "final", kind: "final", result: "PASS" }] });
  // Quick, full and one hour are PARTIAL alone by design (D-L30); together they can qualify.
  assert.equal(campaignVerdict(run(["PASS", "PASS", "PARTIAL", "PARTIAL", "PARTIAL", "PASS", "PARTIAL"]), { verdict: "PASS" }), "PASS");
  assert.equal(campaignVerdict(run(["PASS", "PASS", "PARTIAL", "PARTIAL", "PARTIAL", "PASS", "PARTIAL"]), { verdict: "PARTIAL" }), "PARTIAL");
  assert.equal(campaignVerdict(run(["PASS", "PASS", "PARTIAL", "INTERRUPTED"]), { verdict: "PASS" }), "PARTIAL", "an interrupted stage");
  assert.equal(campaignVerdict(run(["PASS", "PASS", "PARTIAL", "NOT TESTED"]), { verdict: "PASS" }), "PARTIAL", "a stage that did not run");
  assert.equal(campaignVerdict(run(["PASS", "BLOCKED", "PARTIAL"]), { verdict: "PASS" }), "PARTIAL", "a blocked stage");
  assert.equal(campaignVerdict(run(["PASS", "PASS", "FAIL"]), { verdict: "PASS" }), "FAIL");
  assert.equal(campaignVerdict(run(["PASS", "PASS", "PARTIAL"]), { verdict: "FAIL" }), "FAIL");
  assert.equal(campaignVerdict({ ...run(["PASS"]), rehearsal: true }, { verdict: "PASS" }), "REHEARSAL");
  // The consolidated evaluation judges a retried step on its retry: the first attempt's error
  // record no longer leaves shutdown and orphans incomplete.
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: "codecs=fail-transient-once" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const d = fs.readdirSync(results).find((x) => x.includes("-campaign-"));
  const res = JSON.parse(fs.readFileSync(path.join(results, d, "export", "results.json"), "utf8"));
  const combined = Object.fromEntries(res.evaluation.combined.checks.map((x) => [x.id, x.state]));
  assert.equal(combined.orphans, "PASS");
  assert.equal(combined.shutdown, "PASS");
  assert.equal(combined.h265, "PASS");
  assert.equal(res.stages.find((s) => s.id === "full").sessions.length, 2, "both attempts stay in the ZIP");
});

test("fully successful synthetic evidence reaches PASS; every other outcome keeps its state (readiness acceptance)", () => {
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_TELEMETRY: "1" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  const d = fs.readdirSync(results).find((x) => x.includes("-campaign-"));
  const res = JSON.parse(fs.readFileSync(path.join(results, d, "export", "results.json"), "utf8"));
  const combined = res.evaluation.combined;
  // Screen locks are reported on Windows and macOS only; elsewhere that one check stays NOT TESTED.
  const locks = ["win32", "darwin"].includes(process.platform);
  assert.deepEqual(combined.incomplete.map((x) => x.id), locks ? [] : ["uninterrupted"], JSON.stringify(combined.incomplete));
  assert.equal(combined.verdict, locks ? "PASS" : "PARTIAL");
  assert.equal(c.verdict, locks ? "PASS" : "PARTIAL", "the run's verdict follows the combined evaluation");
  for (const id of ["delivery", "interval", "latency", "lock", "reconnect", "orphans", "shutdown", "worker-growth", "stalls", "long-growth", "h265", "mjpeg", "hw-h264", "hw-h265"]) {
    assert.equal(combined.checks.find((x) => x.id === id).state, "PASS", id);
  }
  assert.equal(combined.checks.find((x) => x.id === "m3-memory").state, "NOT TESTED", "not an M3: untested, not passed");
});

test("packaged R2 cases: a Main 10 failure or an MJPEG scenario that never streamed fails the run", () => {
  for (const [mode, id] of [["codecs=main10-error", "h265"], ["mjpeg=no-stream", "mjpeg"]]) {
    const results = tmp();
    const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: mode, SFL_FAKE_TELEMETRY: "1" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const c = state(results);
    assert.equal(stage(c, "full").result, "FAIL", mode);
    assert.equal(c.verdict, "FAIL", mode);
    const d = fs.readdirSync(results).find((x) => x.includes("-campaign-"));
    const res = JSON.parse(fs.readFileSync(path.join(results, d, "export", "results.json"), "utf8"));
    assert.equal(res.evaluation.combined.checks.find((x) => x.id === id).state, "FAIL", mode);
    assert.equal(stage(c, "day").status, "completed", "independent stages still run");
  }
});

test("after a retry the endurance gate still sees a crash measured in the first attempt (readiness R1b)", () => {
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: "codecs=fail-transient-once,matrix=orphan", SFL_FAKE_TELEMETRY: "1" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  assert.equal(stage(c, "full").attempts, 2);
  assert.equal(stage(c, "full").result, "FAIL");
  assert.equal(stage(c, "gate").result, "BLOCKED");
  assert.match(stage(c, "gate").detail.join(" "), /left processes behind in the full stage/);
  assert.equal(stage(c, "day").status, "not run");
  assert.equal(c.verdict, "FAIL");
});

test("a first attempt stopped by low storage is never retried or passed (readiness R1b)", () => {
  const results = tmp();
  const r = spawnSync(process.execPath, [path.join(ROOT, "tests", "fixtures", "cancel-then-retry.mjs"), results], { cwd: ROOT, encoding: "utf8", timeout: 600_000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const o = JSON.parse(r.stdout.trim().split("\n").at(-1));
  assert.deepEqual(o.first, { status: "cancelled", cancelReason: "storage low" }, "the storage guard cancelled the first attempt");
  assert.equal(o.full.result, "INTERRUPTED");
  assert.equal(o.full.attempts, 1, "no retry after a cancellation");
  assert.equal(o.stopRequested, "free storage too low");
  assert.equal(o.status, "stopped");
  assert.deepEqual(o.later, ["not run", "not run"]);
  assert.notEqual(o.verdict, "PASS");
  assert.ok(o.verified);
});

test("a stage interrupted twice is judged on its last attempt only; superseded attempts stay in the ZIP (readiness R3b)", async () => {
  const results = tmp();
  const e = env(results, { SFL_FAKE_BENCH: "matrix=fail-measured-once,codecs=hang-twice", SFL_FAKE_TELEMETRY: "1" });
  for (let k = 1; k <= 2; k++) {
    const child = spawn(process.execPath, [ENGINE, "campaign", "--preset", "windows-complete", "--yes"], { cwd: ROOT, env: e, stdio: ["ignore", "pipe", "pipe"] });
    const f = path.join(results, "counter.codecs");
    for (let i = 0; i < 600 && !(fs.existsSync(f) && Number(fs.readFileSync(f, "utf8")) >= k); i++) await new Promise((res) => setTimeout(res, 100));
    await new Promise((res) => setTimeout(res, 800));
    child.kill("SIGKILL");
    await new Promise((res) => child.on("exit", res));
    await new Promise((res) => setTimeout(res, 1500));
  }
  const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: "matrix=fail-measured-once,codecs=hang-twice", SFL_FAKE_TELEMETRY: "1" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  const full = stage(c, "full");
  assert.equal(full.result, "INTERRUPTED");
  assert.equal(full.sessions.length, 2);
  assert.deepEqual(full.effective, [{ i: 1, exclude: [] }]);
  const d = fs.readdirSync(results).find((x) => x.includes("-campaign-"));
  const res = JSON.parse(fs.readFileSync(path.join(results, d, "export", "results.json"), "utf8"));
  assert.notEqual(res.evaluation.combined.checks.find((x) => x.id === "delivery").state, "FAIL", "the superseded attempt's failure is not judged");
  assert.equal(c.verdict, "PARTIAL");
  const { readZip } = await import("../../qualify/zip.mjs");
  const names = readZip(fs.readFileSync(c.zip)).map((x) => x.name.split("/").slice(1).join("/"));
  assert.ok(names.includes("stages/full-1/results.json") && names.includes("stages/full-2/results.json"), "both attempts are in the ZIP");
});

test("the full stage records both H.265 variants through the fixture bench", () => {
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete", "--yes"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const full = stage(state(results), "full");
  const res = JSON.parse(fs.readFileSync(path.join(full.sessions.at(-1), "export", "results.json"), "utf8"));
  assert.equal(res.evaluation.checks.find((c) => c.id === "h265").state, "PASS");
});

test("the 24-hour stage runs only when the earlier stages show it is reasonable", () => {
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: "stability=interrupt" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  assert.equal(stage(c, "gate").result, "BLOCKED");
  assert.match(stage(c, "gate").detail.join(" "), /slept or locked/);
  assert.equal(stage(c, "day").status, "not run");
  assert.equal(stage(c, "day").result, "NOT TESTED");
  assert.notEqual(c.verdict, "PASS", "an interrupted endurance stage never becomes a pass");
  assert.ok(c.verification.ok);
});

test("stop from another window: the stage keeps what it measured, later stages are not run, the ZIP is still made", async () => {
  const results = tmp();
  const child = spawn(process.execPath, [ENGINE, "campaign", "--preset", "windows-complete", "--yes"], { cwd: ROOT, env: env(results, { SFL_FAKE_BENCH: "matrix=hang" }), stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  for (let i = 0; i < 300 && !/Stage 4 of 8/.test(out); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 800));
  const stop = campaign(results, ["--stop"]);
  assert.equal(stop.status, 0);
  const code = await new Promise((r) => child.on("exit", r));
  assert.equal(code, 0, out);
  const c = state(results);
  assert.equal(c.status, "stopped");
  assert.equal(stage(c, "full").result, "INTERRUPTED");
  assert.equal(stage(c, "hour").status, "not run");
  assert.equal(stage(c, "final").result, "PASS");
  assert.ok(c.verification.ok);
  assert.ok(finalZip(results));
});

test("after a crash or power loss the next start continues where it stopped", async () => {
  const results = tmp();
  const child = spawn(process.execPath, [ENGINE, "campaign", "--preset", "windows-complete", "--yes"], { cwd: ROOT, env: env(results, { SFL_FAKE_BENCH: "matrix=hang" }), stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  for (let i = 0; i < 300 && !/Stage 4 of 8/.test(out); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 800));
  child.kill("SIGKILL");
  await new Promise((r) => child.on("exit", r));
  // The fake bench left behind by the killed engine.
  await new Promise((r) => setTimeout(r, 1500)); // the fixture notices its engine is gone and exits
  const status = campaign(results, ["--status"]);
  assert.match(status.stdout, /interrupted/);
  const r = campaign(results, ["--preset", "windows-complete", "--yes"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /Continuing the Windows Complete run/);
  const c = state(results);
  assert.equal(c.resumes, 1);
  assert.equal(stage(c, "quick").attempts, 1, "a finished stage is not repeated");
  assert.equal(stage(c, "full").interruptions, 1);
  assert.equal(stage(c, "full").sessions.length, 2, "the interrupted stage's partial results are kept and it ran again");
  assert.equal(stage(c, "day").status, "completed");
  assert.ok(c.verification.ok);
});

test("low storage stops safely and still delivers a verified ZIP", () => {
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete", "--yes"], { SFL_FAKE_BENCH: "quick=hang", SFL_QUALIFY_SIMULATE_FREE_MIB: "100" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  assert.equal(stage(c, "quick").cancelReason, "storage low");
  assert.equal(stage(c, "full").status, "not run");
  assert.equal(c.status, "stopped");
  assert.ok(c.verification.ok);
});

test("Mac Essential stays within 20 minutes of active testing and reuses verified earlier results", async () => {
  const { presetEstimate, PRESETS } = await import("../../qualify/campaign.mjs");
  assert.ok(presetEstimate("mac-essential") <= PRESETS["mac-essential"].maxActiveS, `${presetEstimate("mac-essential")} s`);
  assert.ok(!PRESETS["mac-essential"].stages.some((s) => s.profile === "hour" || s.profile === "day"), "no endurance stage");
  const results = tmp();
  // An earlier quick result in the kit's results folder.
  const q = spawnSync(process.execPath, [ENGINE, "run", "--profile", "quick"], { cwd: ROOT, encoding: "utf8", env: env(results) });
  assert.equal(q.status, 0, q.stdout + q.stderr);
  const r = campaign(results, ["--preset", "mac-essential", "--yes"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = state(results);
  assert.equal(c.reused.length, 1);
  assert.equal(c.reused[0].profile, "quick");
  assert.match(r.stdout, /Reusing earlier verified results: quick/);
  const { readZip } = await import("../../qualify/zip.mjs");
  const names = readZip(fs.readFileSync(path.join(results, finalZip(results)))).map((e) => e.name);
  assert.ok(names.some((n) => n.includes("/reused/SentriFace-Live-results-")), "reused ZIP included unchanged");
});

test("without --yes and without a terminal the plan is shown and nothing starts", () => {
  const results = tmp();
  const r = campaign(results, ["--preset", "windows-complete"]);
  assert.equal(r.status, 2);
  assert.match(r.stdout, /Windows Complete/);
  assert.match(r.stdout, /24-hour endurance/);
  assert.ok(!fs.readdirSync(results).some((x) => x.includes("-campaign-")));
});

test("transient-failure detection only counts steps that produced no measurement", async () => {
  const { transientFailures } = await import("../../qualify/campaign.mjs");
  const d = tmp();
  fs.mkdirSync(path.join(d, "raw", "a"), { recursive: true });
  fs.mkdirSync(path.join(d, "raw", "b"), { recursive: true });
  fs.writeFileSync(path.join(d, "raw", "a", "suite-error-x.json"), "{}");
  fs.writeFileSync(path.join(d, "raw", "b", "matrix-1x720p25-r1.json"), "{}");
  fs.writeFileSync(path.join(d, "session.json"), JSON.stringify({ steps: [{ id: "a", status: "failed" }, { id: "b", status: "failed" }, { id: "c", status: "failed" }, { id: "d", status: "completed" }] }));
  assert.deepEqual(transientFailures(d), ["a", "c"]);
});

test("the integrity stage finds the kit's binaries under the names its manifest lists, on every platform", async () => {
  const { stageIntegrity } = await import("../../qualify/campaign.mjs");
  const { createHash } = await import("node:crypto");
  const root = tmp();
  const plat = `${process.platform}-${process.arch}`;
  const exe = process.platform === "win32" ? ".exe" : "";
  const bin = path.join(root, "kit", "bin", plat);
  fs.mkdirSync(bin, { recursive: true });
  const binaries = {};
  for (const n of ["sentriface-live-camera", "sentriface-live-probe"]) {
    fs.writeFileSync(path.join(bin, n + exe), n);
    binaries[n + exe] = createHash("sha256").update(n).digest("hex"); // as build-kit.mjs writes it (from SHA256SUMS)
  }
  fs.writeFileSync(path.join(root, "kit", "manifest.json"), JSON.stringify({ revision: "test", binaries }));
  fs.copyFileSync(path.join(ROOT, "package-lock.json"), path.join(root, "package-lock.json"));
  fs.copyFileSync(path.join(ROOT, "package.json"), path.join(root, "package.json"));
  fs.mkdirSync(path.join(root, "node_modules", "electron"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "node_modules", "electron", "package.json"), path.join(root, "node_modules", "electron", "package.json"));
  fs.mkdirSync(path.join(root, "dist", "renderer"), { recursive: true });
  fs.writeFileSync(path.join(root, "dist", "renderer", "index.html"), "");
  const stage = {};
  assert.equal(stageIntegrity({ root }, stage), true, stage.detail?.join("; "));
  assert.ok(!stage.detail.some((d) => /missing|does not match/.test(d)), stage.detail.join("; "));
  // Windows names (".exe" already in the manifest), checked on any platform.
  const real = process.platform;
  const winBin = path.join(root, "kit", "bin", `win32-${process.arch}`);
  fs.mkdirSync(winBin, { recursive: true });
  const winBinaries = {};
  for (const n of ["sentriface-live-camera.exe", "sentriface-live-probe.exe"]) { fs.writeFileSync(path.join(winBin, n), n); winBinaries[n] = createHash("sha256").update(n).digest("hex"); }
  fs.writeFileSync(path.join(root, "kit", "manifest.json"), JSON.stringify({ revision: "test", binaries: winBinaries }));
  Object.defineProperty(process, "platform", { value: "win32" });
  const win = {};
  try { assert.equal(stageIntegrity({ root }, win), true, win.detail?.join("; ")); } finally { Object.defineProperty(process, "platform", { value: real }); }
  fs.writeFileSync(path.join(root, "kit", "manifest.json"), JSON.stringify({ revision: "test", binaries }));
  // A damaged binary is still refused.
  fs.appendFileSync(path.join(bin, `sentriface-live-probe${exe}`), "x");
  const bad = {};
  assert.equal(stageIntegrity({ root }, bad), false);
  assert.match(bad.detail.join("; "), /sentriface-live-probe.* does not match the kit manifest/);
});

test("a lock left from before a restart never blocks the next start, even if its process id is in use again", () => {
  const results = tmp();
  // The process id of a live process (this test), but written during an earlier boot.
  const old = { pid: process.pid, boot: Math.round(Date.now() / 1000 - os.uptime()) - 86_400, title: "Windows Complete", at: Date.now() - 3_600_000 };
  fs.writeFileSync(path.join(results, ".campaign.lock"), JSON.stringify(old));
  fs.writeFileSync(path.join(results, ".qualify.lock"), JSON.stringify({ ...old, profile: "quick", session: path.join(results, "none") }));
  const r = campaign(results, ["--preset", "windows-complete", "--yes"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(state(results).verification.ok);
  // The same lock from this boot (a run still going) is respected.
  const results2 = tmp();
  fs.writeFileSync(path.join(results2, ".campaign.lock"), JSON.stringify({ ...old, boot: Math.round(Date.now() / 1000 - os.uptime()) }));
  const busy = campaign(results2, ["--preset", "windows-complete", "--yes"]);
  assert.notEqual(busy.status, 0);
  assert.match(busy.stdout + busy.stderr, /already in progress/);
});
