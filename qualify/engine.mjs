#!/usr/bin/env node
// SentriFace Live qualification engine. Used by the qualification console and
// usable on its own:
//   node qualify/engine.mjs check [--json]
//   node qualify/engine.mjs run --profile quick|full|hour|day [--webgl] [--json]
//   node qualify/engine.mjs finalize --session DIR      (rebuild report and ZIP)
//   node qualify/engine.mjs list | cleanup | demo
// Results stay in results/ inside this folder. Nothing is uploaded.
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { evaluate, recordMetrics } from "./acceptance.mjs";
import { PROFILES, estimateSeconds, formatDuration, stepsFor } from "./profiles.mjs";
import { renderReport } from "./report.mjs";
import { sanitizeJson, sanitizer } from "./sanitize.mjs";
import { listFiles, readZip, zipDirectory } from "./zip.mjs";
import { electronCommand } from "../scripts/electron-cmd.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RESULTS = process.env.SFL_RESULTS_DIR ? path.resolve(process.env.SFL_RESULTS_DIR) : path.join(ROOT, "results");
const KIT = path.join(ROOT, ".kit");
const LOCK = path.join(RESULTS, ".qualify.lock");
const EXE = process.platform === "win32" ? ".exe" : "";

let JSON_OUT = false;
export function emit(event) {
  if (JSON_OUT) process.stdout.write(`@q ${JSON.stringify({ at: Date.now(), ...event })}\n`);
  else if (event.type === "step") console.log(`\n[${event.index}/${event.of}] ${event.label} (about ${formatDuration(event.estimateS)})`);
  else if (event.type === "bench" && event.event?.type === "scenario") console.log(`  · ${event.event.name}`);
  else if (event.type === "bench" && event.event?.type === "minute") console.log(`  · minute ${event.event.minute} of ${event.event.of}`);
  else if (event.type === "message") console.log(event.text);
  else if (event.type === "done") console.log(`\n${event.status === "completed" ? "Finished" : `Stopped (${event.status})`}. Verdict: ${event.verdict}\nReport: ${event.report}\nResults ZIP: ${event.zip}`);
}

// ---------------------------------------------------------------- paths

export function workerPath() {
  const kitBin = path.join(ROOT, "kit", "bin", `${process.platform}-${process.arch}`, `sentriface-live-camera${EXE}`);
  // An explicit SFL_WORKER is authoritative: if it is missing, the worker is missing.
  if (process.env.SFL_WORKER) return fs.existsSync(process.env.SFL_WORKER) ? process.env.SFL_WORKER : null;
  const candidates = [kitBin, path.join(ROOT, "worker", "target", "release", `sentriface-live-camera${EXE}`)];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function electronBinary() {
  const pathFile = path.join(ROOT, "node_modules", "electron", "path.txt");
  if (!fs.existsSync(pathFile)) return null;
  const p = path.join(ROOT, "node_modules", "electron", "dist", fs.readFileSync(pathFile, "utf8").trim());
  return fs.existsSync(p) ? p : null;
}

export function revision() {
  try { return execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* not a checkout */ }
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, "kit", "manifest.json"), "utf8")).revision; } catch { return "unknown"; }
}

function sha256(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

// ---------------------------------------------------------------- compatibility

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

export function readLock() {
  try {
    const lock = JSON.parse(fs.readFileSync(LOCK, "utf8"));
    return { ...lock, alive: pidAlive(lock.pid) };
  } catch { return null; }
}

function freeDiskGiB(dir) {
  try { const s = fs.statfsSync(dir); return (s.bavail * s.bsize) / 2 ** 30; } catch { return null; }
}

function onBattery() {
  if (process.platform !== "darwin") return null;
  try { return /Battery Power/.test(execFileSync("pmset", ["-g", "batt"], { encoding: "utf8" })); } catch { return null; }
}

export async function probeGpu() {
  const electron = electronBinary();
  if (!electron) return null;
  return new Promise((resolve) => {
    const { binary, extra } = electronCommand();
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    execFile(binary, [...extra, path.join(ROOT, "qualify", "probe-gpu.cjs")], { timeout: 30_000, cwd: ROOT, env, windowsHide: true }, (_e, stdout) => {
      const line = String(stdout || "").split("\n").find((l) => l.startsWith("@gpu "));
      try { resolve(line ? JSON.parse(line.slice(5)) : null); } catch { resolve(null); }
    });
  });
}

export async function checkComputer({ gpu = true } = {}) {
  const items = [];
  const add = (id, label, state, detail, help = "") => items.push({ id, label, state, detail, help: state === "ok" ? "" : help });
  const plat = `${process.platform}-${process.arch}`;
  const supported = { "darwin-arm64": "macOS on Apple Silicon", "win32-x64": "Windows x64", "darwin-x64": "macOS on Intel (not a qualification target)", "linux-x64": "Linux x64 (engineering only)" };
  add("os", "Operating system", plat === "darwin-arm64" || plat === "win32-x64" ? "ok" : supported[plat] ? "warn" : "fail",
    `${supported[plat] || plat}, version ${os.release()}`, supported[plat] ? "" : "This computer is not supported.");
  const memGiB = os.totalmem() / 2 ** 30;
  add("memory", "Memory", memGiB >= 7.5 ? "ok" : memGiB >= 3.5 ? "warn" : "fail", `${memGiB.toFixed(1)} GB installed, ${(os.freemem() / 2 ** 30).toFixed(1)} GB free now`,
    memGiB < 7.5 ? "Four 1080p cameras may not fit. Close other applications." : "");
  const disk = freeDiskGiB(ROOT);
  add("disk", "Free storage", disk === null ? "warn" : disk >= 3 ? "ok" : disk >= 1.5 ? "warn" : "fail", disk === null ? "Could not be measured" : `${disk.toFixed(1)} GB free in this folder's drive`,
    disk !== null && disk < 3 ? "The first setup needs about 1.5 GB; long tests need another 0.5 GB." : "");
  add("cpu", "Processor", "ok", `${os.cpus()[0]?.model?.trim() || "unknown"}, ${os.cpus().length} cores`);
  const [maj, min] = process.versions.node.split(".").map(Number);
  add("node", "Node.js runtime", maj > 22 || (maj === 22 && min >= 12) ? "ok" : "fail", `version ${process.versions.node}`, "The kit downloads its own Node.js. Start the kit again with the launcher.");
  const electron = electronBinary();
  add("electron", "Electron runtime", electron ? "ok" : "fail", electron ? "installed in this folder" : "missing", "Start the kit again with the launcher; it installs Electron into this folder.");
  const worker = workerPath();
  const probe = worker ? path.join(path.dirname(worker), `sentriface-live-probe${EXE}`) : null;
  let workerDetail = worker ? (worker.includes(`${path.sep}kit${path.sep}`) ? "prebuilt camera worker from the kit" : "camera worker built from source") : "missing";
  let workerState = worker ? "ok" : "fail";
  if (worker && worker.includes(`${path.sep}kit${path.sep}`)) {
    const sums = path.join(path.dirname(worker), "SHA256SUMS");
    if (fs.existsSync(sums)) {
      const want = Object.fromEntries(fs.readFileSync(sums, "utf8").trim().split("\n").map((l) => l.trim().split(/\s+/)).map(([h, f]) => [f.replace(/^\*/, ""), h]));
      const bad = [worker, probe].filter((f) => f && fs.existsSync(f) && want[path.basename(f)] && want[path.basename(f)] !== sha256(f));
      if (bad.length) { workerState = "fail"; workerDetail = `checksum mismatch: ${bad.map((f) => path.basename(f)).join(", ")}`; } else workerDetail += ", checksums verified";
    }
  }
  add("worker", "Camera worker", workerState, workerDetail, workerState === "fail" ? "Download the kit again, or build from source with Rust (see the guide)." : "");
  add("probe", "Memory probe", probe && fs.existsSync(probe) ? "ok" : "warn", probe && fs.existsSync(probe) ? "present" : "missing: macOS physical footprint will not be measured");
  add("ui", "Application interface", fs.existsSync(path.join(ROOT, "dist", "renderer", "index.html")) ? "ok" : "fail", fs.existsSync(path.join(ROOT, "dist", "renderer", "index.html")) ? "built" : "not built", "Start the kit again with the launcher.");
  const labOk = ["ffmpeg", "mediamtx"].every((t) => fs.existsSync(path.join(ROOT, ".lab-runtime", t)));
  add("lab", "Synthetic camera laboratory", labOk ? "ok" : "warn", labOk ? "FFmpeg and MediaMTX present (test-only, checksum-verified)" : "will be downloaded on first use (about 120 MB, checksum-verified)");
  const lock = readLock();
  const other = lock?.alive && lock.pid !== process.pid;
  add("instance", "Other test running", other ? "fail" : "ok", other ? `a ${lock.profile} test started ${new Date(lock.startedAt).toLocaleString()} is still running` : "none", other ? "Wait for it to finish or stop it from the menu." : "");
  const battery = onBattery();
  if (battery !== null) add("power", "Power", battery ? "warn" : "ok", battery ? "running on battery" : "on mains power", battery ? "Connect the charger: battery saving changes performance." : "");
  let gpuInfo = null;
  if (gpu && electron && process.env.SFL_QUALIFY_NO_GPU_PROBE !== "1") {
    gpuInfo = await probeGpu();
    const vd = gpuInfo?.featureStatus?.video_decode;
    add("gpu", "Graphics and video decoding", gpuInfo ? (String(vd).startsWith("enabled") ? "ok" : "warn") : "warn",
      gpuInfo ? `Chromium video decoding: ${vd || "unknown"}; WebGL: ${gpuInfo.featureStatus?.webgl || "unknown"}` : "could not be queried",
      gpuInfo && !String(vd).startsWith("enabled") ? "Video will be decoded in software, which limits how many 1080p cameras play smoothly." : "");
    const d = gpuInfo?.decoders || {};
    const line = (name) => (d[name] ? `${d[name]["prefer-hardware"] ? "hardware" : d[name]["no-preference"] ? "software only" : "not supported"}` : "unknown");
    add("decoders", "Advertised decoders (not proof of use)", "ok", `H.264: ${line("H.264 High 1080p")}; H.265: ${line("H.265 Main")}; H.265 Main 10: ${line("H.265 Main 10")}`);
  }
  const facts = { platform: process.platform, arch: process.arch, osRelease: os.release(), cpuModel: os.cpus()[0]?.model?.trim() || null, cores: os.cpus().length,
    memGiB: Math.round(memGiB * 10) / 10, diskFreeGiB: disk === null ? null : Math.round(disk * 10) / 10, node: process.versions.node, onBattery: battery, gpu: gpuInfo };
  return { items, facts, ready: !items.some((i) => i.state === "fail") };
}

// ---------------------------------------------------------------- processes

// Processes started from this folder by earlier or interrupted tests. The
// console that runs this engine, and everything under it, is never included.
export function ownedProcesses() {
  const root = ROOT.toLowerCase();
  const names = /(electron|sentriface-live-camera|sentriface-live-probe|mediamtx|ffmpeg|generator\.mjs|bench[\\/]run\.mjs|lab[\\/]lab\.mjs)/i;
  let rows = [];
  try {
    if (process.platform === "win32") {
      const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId)`t$($_.ParentProcessId)`t$($_.ExecutablePath) $($_.CommandLine)\" }"], { encoding: "utf8", windowsHide: true, maxBuffer: 16 << 20 });
      rows = out.split(/\r?\n/).map((l) => l.split("\t")).filter((r) => r.length >= 3).map(([pid, ppid, args]) => ({ pid: Number(pid), ppid: Number(ppid), args }));
    } else {
      const out = execFileSync("ps", ["-A", "-o", "pid=,ppid=,args="], { encoding: "utf8", maxBuffer: 16 << 20 });
      rows = out.split("\n").map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean).map(([, pid, ppid, args]) => ({ pid: Number(pid), ppid: Number(ppid), args }));
    }
  } catch { return []; }
  const parent = new Map(rows.map((r) => [r.pid, r.ppid]));
  const protectedRoots = new Set([process.pid, process.ppid, Number(process.env.SFL_CONSOLE_PID) || -1]);
  // Ancestors (the launcher, the terminal, the console) are protected too.
  const ancestors = new Set();
  for (let p = process.pid, n = 0; p && n < 64; p = parent.get(p), n++) ancestors.add(p);
  const isProtected = (pid) => {
    for (let p = pid, n = 0; p && n < 64; p = parent.get(p), n++) if (protectedRoots.has(p)) return true;
    return false;
  };
  return rows.filter((r) => r.args.toLowerCase().includes(root) && names.test(r.args) && !isProtected(r.pid) && !ancestors.has(r.pid)).map((r) => ({ pid: r.pid, command: r.args.slice(0, 200) }));
}

function killPid(pid) {
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    else process.kill(pid, "SIGTERM");
  } catch { /* gone */ }
}

export async function cleanup({ quiet = false } = {}) {
  const found = ownedProcesses();
  for (const p of found) killPid(p.pid);
  if (found.length && process.platform !== "win32") {
    await new Promise((r) => setTimeout(r, 1500));
    for (const p of ownedProcesses()) { try { process.kill(p.pid, "SIGKILL"); } catch { /* gone */ } }
  }
  for (const dir of [path.join(KIT, "tmp"), path.join(ROOT, ".lab-run")]) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* in use */ } }
  const lock = readLock();
  let recovered = null;
  if (lock && !lock.alive) {
    recovered = markInterrupted(lock.session);
    try { fs.rmSync(LOCK, { force: true }); } catch { /* gone */ }
  }
  if (!quiet) emit({ type: "message", text: `Stopped ${found.length} leftover process${found.length === 1 ? "" : "es"}.${recovered ? ` Kept the partial results of the interrupted test in ${path.basename(recovered)}.` : ""}` });
  return { stopped: found.length, recovered };
}

function markInterrupted(sessionDir) {
  if (!sessionDir || !fs.existsSync(path.join(sessionDir, "session.json"))) return null;
  const s = JSON.parse(fs.readFileSync(path.join(sessionDir, "session.json"), "utf8"));
  if (s.status === "running") {
    s.status = "interrupted";
    s.finishedAt = s.finishedAt || new Date().toISOString();
    fs.writeFileSync(path.join(sessionDir, "session.json"), JSON.stringify(s, null, 1));
    try { finalize(sessionDir); } catch { /* keep the raw records */ }
  }
  return sessionDir;
}

// ---------------------------------------------------------------- run

function childEnv(extra = {}) {
  const env = { ...process.env, SFL_REVISION: revision(), SFL_TEMP_ROOT: path.join(KIT, "tmp"), ...extra };
  const worker = workerPath();
  if (worker) env.SFL_WORKER = worker;
  delete env.ELECTRON_RUN_AS_NODE;
  fs.mkdirSync(env.SFL_TEMP_ROOT, { recursive: true });
  return env;
}

let current = null;
export async function run(profile, { webgl = false, simulate = null } = {}) {
  if (!PROFILES[profile]) throw new Error(`Unknown profile ${profile}`);
  fs.mkdirSync(RESULTS, { recursive: true });
  const lock = readLock();
  if (lock?.alive) throw new Error(`Another qualification test is already running (${lock.profile}). Stop it first.`);
  if (lock) await cleanup({ quiet: true });
  const stamp = new Date().toISOString().replace(/[:]/g, "-").replace(/\..+$/, "");
  const dir = path.join(RESULTS, `${stamp}-${profile}`);
  fs.mkdirSync(path.join(dir, "raw"), { recursive: true });
  fs.mkdirSync(path.join(dir, "logs"), { recursive: true });
  fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, profile, session: dir, startedAt: Date.now() }));
  const steps = stepsFor(profile, { webgl });
  const session = { kind: "sentriface-live-owner-qualification", schema: 1, profile, title: PROFILES[profile].title, status: "running", reviewed: false,
    revision: revision(), startedAt: new Date().toISOString(), estimateS: estimateSeconds(profile, { webgl }), options: { webgl }, steps: steps.map((s) => ({ id: s.id, label: s.label, estimateS: s.estimateS, status: "pending" })) };
  const save = () => fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify(session, null, 1));
  save();
  emit({ type: "session", dir, profile, title: session.title, estimateS: session.estimateS, steps: session.steps });
  current = { dir, session, child: null, cancelled: false };
  emit({ type: "message", text: "Checking this computer…" });
  const computer = await checkComputer({ gpu: true });
  fs.writeFileSync(path.join(dir, "raw", "computer.json"), JSON.stringify(computer, null, 1));
  if (!computer.ready) {
    session.status = "blocked";
    session.blockedBy = computer.items.filter((i) => i.state === "fail").map((i) => `${i.label}: ${i.detail}`);
  }
  for (let i = 0; i < steps.length && session.status === "running"; i++) {
    const step = steps[i];
    const rec = session.steps[i];
    rec.status = "running";
    rec.startedAt = new Date().toISOString();
    save();
    emit({ type: "step", index: i + 1, of: steps.length, id: step.id, label: step.label, estimateS: step.estimateS });
    const out = path.join(dir, "raw", step.id);
    const code = await runStep(step, out, simulate);
    rec.finishedAt = new Date().toISOString();
    rec.status = current.cancelled ? "cancelled" : code === 0 ? "completed" : "failed";
    rec.exitCode = code;
    save();
    if (current.cancelled) session.status = "cancelled";
  }
  if (session.status === "running") session.status = session.steps.some((s) => s.status === "failed") ? "completed with errors" : "completed";
  session.finishedAt = new Date().toISOString();
  save();
  await cleanup({ quiet: true });
  const result = finalize(dir);
  try { fs.rmSync(LOCK, { force: true }); } catch { /* gone */ }
  emit({ type: "done", status: session.status, verdict: result.verdict, report: result.report, zip: result.zip, dir });
  current = null;
  return result;
}

function runStep(step, out, simulate) {
  return new Promise((resolve) => {
    const args = [path.join(ROOT, "bench", "run.mjs"), ...step.args, "--out", out, "--progress"];
    if (simulate === "fail-step" && step === stepsFor(current.session.profile)[0]) args.push("--suite", "does-not-exist");
    // Test-only: a step that waits for cancellation the way the bench does.
    const slow = simulate === "slow-step" ? ["-e", "process.stdin.on('data', (d) => { if (String(d).includes('cancel')) process.exit(130); }); setTimeout(() => process.exit(0), 60000);"] : null;
    const child = spawn(process.execPath, slow || args, { cwd: ROOT, env: childEnv(step.env), stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    current.child = child;
    const logFile = fs.createWriteStream(path.join(current.dir, "logs", `${step.id}.log`));
    let telemetry = null;
    if (step.telemetry && process.platform === "win32") {
      // Runs for the whole step (it writes its file after every few samples) and is stopped with it.
      telemetry = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(ROOT, "scripts", "windows-gpu-telemetry.ps1"),
        "-Seconds", String(Math.min(step.estimateS * 4 + 600, 90_000)), "-Out", path.join(current.dir, "raw", `${step.id}-windows-gpu-telemetry.json`)], { stdio: "ignore", windowsHide: true });
    }
    let buf = "";
    child.stdout.on("data", (c) => {
      logFile.write(c);
      buf += c;
      let k;
      while ((k = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, k).trim();
        buf = buf.slice(k + 1);
        if (line.startsWith("@progress ")) { try { emit({ type: "bench", step: step.id, event: JSON.parse(line.slice(10)) }); } catch { /* partial */ } }
      }
    });
    child.stderr.on("data", (c) => logFile.write(c));
    child.stdin.on("error", () => {});
    child.on("exit", (code) => {
      logFile.end();
      current.child = null;
      // The sampler's file is complete up to its last batch; stop it with the step.
      if (telemetry && telemetry.exitCode === null) { try { execFileSync("taskkill", ["/PID", String(telemetry.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* gone */ } }
      resolve(code ?? 1);
    });
  });
}

export function powerEvent(kind) {
  if (!current) return;
  const s = current.session;
  s.powerEvents = [...(s.powerEvents || []), { kind, at: new Date().toISOString() }];
  try { fs.writeFileSync(path.join(current.dir, "session.json"), JSON.stringify(s, null, 1)); } catch { /* next save writes it */ }
  emit({ type: "message", text: kind === "suspend" ? "The computer went to sleep during the test; this is recorded in the report." : `Power event: ${kind}` });
}

export function cancel(reason = "requested") {
  if (!current || current.cancelled) return false;
  current.cancelled = true;
  emit({ type: "message", text: "Stopping safely and keeping the results measured so far…" });
  const child = current.child;
  if (child) {
    try { child.stdin.write("cancel\n"); } catch { /* closed */ }
    setTimeout(() => { if (child.exitCode === null) killPid(child.pid); }, 25_000).unref();
  }
  current.session.cancelReason = reason;
  return true;
}

// ---------------------------------------------------------------- results

function readRecords(rawDir) {
  const records = [];
  const telemetry = { files: 0, available: null, decodeSamples: 0, decodeActive: false, decodePeakPct: 0, adapters: [], samples: [] };
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== "screenshots") walk(p); continue; }
      if (!e.name.endsWith(".json")) continue;
      let v;
      try { v = JSON.parse(fs.readFileSync(p, "utf8")); } catch { continue; }
      if (e.name.includes("windows-gpu-telemetry")) {
        telemetry.files += 1;
        telemetry.available = telemetry.available || v.available;
        telemetry.adapters = v.adapters || telemetry.adapters;
        for (const s of v.samples || []) {
          telemetry.decodeSamples += 1;
          if (s.value > 0) { telemetry.decodeActive = true; telemetry.decodePeakPct = Math.max(telemetry.decodePeakPct, s.value); }
          const m = /pid_(\d+)_/i.exec(String(s.instance || ""));
          telemetry.samples.push({ at: Date.parse(s.time), pid: m ? Number(m[1]) : null, value: s.value });
        }
      } else if (v && typeof v.name === "string" && v.environment) records.push({ step: path.basename(path.dirname(p)), ...v });
    }
  };
  if (fs.existsSync(rawDir)) walk(rawDir);
  return { records, telemetry: telemetry.files ? telemetry : null };
}

function csv(rows, columns) {
  const cell = (v) => (v === null || v === undefined ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [columns.join(","), ...rows.map((r) => columns.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}

export function finalize(dir) {
  const session = JSON.parse(fs.readFileSync(path.join(dir, "session.json"), "utf8"));
  const computer = fs.existsSync(path.join(dir, "raw", "computer.json")) ? JSON.parse(fs.readFileSync(path.join(dir, "raw", "computer.json"), "utf8")) : { facts: {}, items: [] };
  const { records, telemetry } = readRecords(path.join(dir, "raw"));
  const facts = computer.facts || {};
  const evaluation = evaluate(records, { platform: facts.platform, arch: facts.arch, cpuModel: facts.cpuModel || "", profile: session.profile, telemetry, powerEvents: session.powerEvents || [] });
  // results.json keeps the telemetry summary; the samples stay in the exported telemetry files.
  const telemetrySummary = telemetry ? { ...telemetry, samples: undefined } : null;
  if (session.status === "blocked") evaluation.verdict = "BLOCKED";
  const clean = sanitizer({ kitRoot: ROOT });
  // Everything shared goes through the sanitizer into export/; raw/ stays local.
  const exp = path.join(dir, "export");
  fs.rmSync(exp, { recursive: true, force: true });
  fs.mkdirSync(path.join(exp, "records"), { recursive: true });
  fs.mkdirSync(path.join(exp, "logs"), { recursive: true });
  const results = sanitizeJson({ ...session, computer: { facts, checks: computer.items }, telemetry: telemetrySummary, evaluation, recordCount: records.length,
    notes: ["Synthetic streams only. Source-to-render latency is not glass-to-glass latency.", "Owner results: not reviewed engineering evidence until an engineer accepts them."] }, clean);
  fs.writeFileSync(path.join(exp, "results.json"), JSON.stringify(results, null, 1));
  const metricCols = ["key", "cams", "preset", "runs", "overall", "delivery", "interval", "latency", "deliveredFps", "deliveredRatio", "droppedPct", "intervalP50", "intervalP95", "intervalP99", "intervalLimit",
    "latencyP50", "latencyP95", "latencyP99", "firstFrameMs", "treeMemMiB", "memoryBasis", "treeWorkingSetMiB", "rendererMemMiB", "workersMemMiB", "treeCpu", "labCpu", "gpuUtilizationPct", "fullscreenFps", "stampMissPct"];
  fs.writeFileSync(path.join(exp, "capacity.csv"), csv(evaluation.capacity, metricCols));
  const scen = records.filter((r) => r.grid).map((r) => ({ step: r.step, ...recordMetrics(r) }));
  fs.writeFileSync(path.join(exp, "scenarios.csv"), csv(scen, ["step", "name", "cams", "preset", "codec", "labMode", "presentation", "substream", "deliveredFps", "deliveredRatio", "droppedPct", "intervalP50", "intervalP95", "intervalP99",
    "latencyP50", "latencyP95", "latencyP99", "stampMissPct", "firstFrameMs", "treeMemMiB", "memoryBasis", "workersMemMiB", "workersPrivateMiB", "rendererMemMiB", "treeCpu", "labCpu", "gpuUtilizationPct", "lockMs", "shutdownMs", "survivors", "decoderPreference"]));
  const stab = records.find((r) => r.name?.startsWith("stability-") && r.windows);
  if (stab) fs.writeFileSync(path.join(exp, "stability.csv"), csv(stab.windows, Object.keys(stab.windows[0] || { minute: 0 })));
  // Decoder telemetry files (instance names, utilisation and times only).
  for (const step of fs.existsSync(path.join(dir, "raw")) ? fs.readdirSync(path.join(dir, "raw")) : []) {
    if (step.endsWith("windows-gpu-telemetry.json")) fs.writeFileSync(path.join(exp, "records", step), clean(fs.readFileSync(path.join(dir, "raw", step), "utf8")));
  }
  for (const r of records) {
    const rel = `${r.step}-${r.name}.json`.replace(/[^\w.-]/g, "_");
    fs.writeFileSync(path.join(exp, "records", rel), JSON.stringify(sanitizeJson(r, clean), null, 1));
  }
  for (const f of fs.existsSync(path.join(dir, "logs")) ? fs.readdirSync(path.join(dir, "logs")) : []) {
    fs.writeFileSync(path.join(exp, "logs", f), clean(fs.readFileSync(path.join(dir, "logs", f), "utf8")));
  }
  const shots = [];
  for (const step of fs.existsSync(path.join(dir, "raw")) ? fs.readdirSync(path.join(dir, "raw")) : []) {
    const sd = path.join(dir, "raw", step, "screenshots");
    if (!fs.existsSync(sd)) continue;
    fs.mkdirSync(path.join(exp, "screenshots"), { recursive: true });
    // Screenshots show synthetic test patterns only (no camera, no personal content).
    for (const f of fs.readdirSync(sd).filter((x) => x.endsWith(".png")).slice(0, 12)) { fs.copyFileSync(path.join(sd, f), path.join(exp, "screenshots", `${step}-${f}`)); shots.push(`screenshots/${step}-${f}`); }
  }
  const html = renderReport({ results, records: records.map((r) => sanitizeJson(r, clean)), screenshotsDir: path.join(exp, "screenshots") });
  fs.writeFileSync(path.join(exp, "report.html"), html);
  fs.writeFileSync(path.join(exp, "README.txt"), clean([
    "SentriFace Live owner qualification results", "",
    `Test: ${session.title} (${session.profile})`, `Status: ${session.status}`, `Verdict: ${evaluation.verdict}`, `Revision: ${session.revision}`, "",
    "Open report.html in a web browser. results.json is the machine-readable summary; capacity.csv, scenarios.csv and stability.csv hold the measurements;",
    "records/ holds every measurement record and logs/ the test logs. Personal paths, user and computer names are removed. Nothing here was uploaded.",
    "These are unreviewed owner results. They become engineering evidence only after review.", "",
  ].join("\n")));
  const files = listFiles(exp).filter((f) => f !== "SHA256SUMS");
  fs.writeFileSync(path.join(exp, "SHA256SUMS"), files.map((f) => `${sha256(path.join(exp, f))}  ${f}`).join("\n") + "\n");
  const name = `SentriFace-Live-results-${path.basename(dir)}`;
  const zip = path.join(RESULTS, `${name}.zip`);
  zipDirectory(exp, zip, name);
  fs.writeFileSync(`${zip}.sha256`, `${sha256(zip)}  ${path.basename(zip)}\n`);
  return { verdict: evaluation.verdict, report: path.join(exp, "report.html"), zip, dir };
}


export function listSessions() {
  if (!fs.existsSync(RESULTS)) return [];
  return fs.readdirSync(RESULTS, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(RESULTS, e.name, "session.json")))
    .map((e) => {
      const dir = path.join(RESULTS, e.name);
      const s = JSON.parse(fs.readFileSync(path.join(dir, "session.json"), "utf8"));
      let verdict = null;
      try { verdict = JSON.parse(fs.readFileSync(path.join(dir, "export", "results.json"), "utf8")).evaluation.verdict; } catch { /* not finalized */ }
      const zip = path.join(RESULTS, `SentriFace-Live-results-${e.name}.zip`);
      return { dir, name: e.name, profile: s.profile, title: s.title, status: s.status, startedAt: s.startedAt, finishedAt: s.finishedAt, verdict,
        report: fs.existsSync(path.join(dir, "export", "report.html")) ? path.join(dir, "export", "report.html") : null, zip: fs.existsSync(zip) ? zip : null };
    }).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
}

// ---------------------------------------------------------------- demonstration

export async function demo() {
  const electron = electronBinary();
  const worker = workerPath();
  if (!electron || !worker) throw new Error("Setup is incomplete. Start the kit again with the launcher.");
  const { Lab } = await import("../lab/labctl.mjs");
  const lab = new Lab();
  await lab.start();
  const presets = ["1080p25", "1080p25", "720p25", "720p25"];
  for (let i = 0; i < 4; i++) { lab.addCamera(`cam${i + 1}`, { preset: presets[i] }); lab.startCamera(`cam${i + 1}`); }
  for (let i = 0; i < 4; i++) await lab.waitReady(`cam${i + 1}`, 30000);
  // A separate data folder: the demonstration never touches other SentriFace Live settings.
  const dataDir = path.join(KIT, "demo-data");
  fs.mkdirSync(dataDir, { recursive: true });
  const names = ["Entrance (synthetic)", "Loading bay (synthetic)", "Corridor (synthetic)", "Reception (synthetic)"];
  fs.writeFileSync(path.join(dataDir, "cameras.json"), JSON.stringify({ format: 1, data: names.map((name, i) => ({ id: `cam${i + 1}`, name, url: lab.url(`cam${i + 1}`), engine: "retina", enabled: true })) }));
  const app = spawn(electron, [ROOT, `--data-dir=${dataDir}`, `--lab-port=${lab.port}`], { cwd: ROOT, env: childEnv({ SFL_FFMPEG_ENGINE: lab.runtime.ffmpeg }), stdio: "ignore" });
  emit({ type: "message", text: "SentriFace Live is open with four synthetic cameras. Close its window to finish." });
  const stop = async () => { try { app.kill(); } catch { /* gone */ } await lab.stop(); };
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, async () => { await stop(); process.exit(0); });
  process.stdin.on?.("data", async (d) => { if (String(d).includes("cancel")) { await stop(); process.exit(0); } });
  await new Promise((r) => app.on("exit", r));
  await lab.stop();
}

// ---------------------------------------------------------------- integrity

// Check a results ZIP: its .sha256 file (if next to it), every entry's CRC, and every
// line of the SHA256SUMS inside. For whoever receives the ZIP.
export function verifyResultsZip(file) {
  const problems = [];
  const buf = fs.readFileSync(file);
  const sidecar = `${file}.sha256`;
  let zipChecksum = "no .sha256 file next to the ZIP";
  if (fs.existsSync(sidecar)) {
    const want = fs.readFileSync(sidecar, "utf8").trim().split(/\s+/)[0];
    zipChecksum = createHash("sha256").update(buf).digest("hex") === want ? "matches" : "DOES NOT MATCH";
    if (zipChecksum !== "matches") problems.push("the ZIP does not match its .sha256 file");
  }
  let entries;
  try { entries = readZip(buf); } catch (error) { return { ok: false, zipChecksum, problems: [...problems, String(error.message)] }; }
  for (const e of entries) if (!e.crcOk) problems.push(`damaged entry ${e.name}`);
  const top = entries[0]?.name.split("/")[0];
  const byName = new Map(entries.map((e) => [e.name.slice(top.length + 1), e.data]));
  const sums = byName.get("SHA256SUMS");
  let checked = 0;
  if (!sums) problems.push("SHA256SUMS missing");
  else {
    for (const line of sums.toString("utf8").trim().split("\n")) {
      const [sum, name] = line.split(/\s+/, 2);
      const data = byName.get(name);
      if (!data) problems.push(`listed but missing: ${name}`);
      else if (createHash("sha256").update(data).digest("hex") !== sum) problems.push(`changed: ${name}`);
      else checked += 1;
    }
    const listed = new Set(sums.toString("utf8").trim().split("\n").map((l) => l.split(/\s+/, 2)[1]));
    for (const name of byName.keys()) if (name !== "SHA256SUMS" && !listed.has(name)) problems.push(`not listed: ${name}`);
  }
  let results = null;
  try { results = JSON.parse(byName.get("results.json").toString("utf8")); } catch { problems.push("results.json missing or unreadable"); }
  return { ok: problems.length === 0, zipChecksum, files: entries.length, checked, problems, revision: results?.revision ?? null, profile: results?.profile ?? null, status: results?.status ?? null, verdict: results?.evaluation?.verdict ?? null };
}

// ---------------------------------------------------------------- CLI

async function main() {
  const [command = "check", ...rest] = process.argv.slice(2);
  const { values } = parseArgs({ args: rest, options: { json: { type: "boolean", default: false }, profile: { type: "string", default: "quick" }, webgl: { type: "boolean", default: false },
    session: { type: "string" }, simulate: { type: "string" }, zip: { type: "string" } } });
  JSON_OUT = values.json;
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { if (!cancel(sig)) process.exit(130); });
  if (JSON_OUT && !process.stdin.isTTY) {
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => {
      for (const line of String(d).split("\n")) {
        if (line.includes("cancel")) cancel("requested");
        // The console reports sleep and wake; the measurements around them are not reliable.
        const m = /^power (suspend|resume|lock-screen|unlock-screen)$/.exec(line.trim());
        if (m) powerEvent(m[1]);
      }
    });
    // The console closed or crashed: stop safely instead of running on unattended.
    // (Other commands get no input at all, so their stdin ends at once and is ignored.)
    process.stdin.on("end", () => { if (command === "run" && !cancel("console closed")) process.exit(130); });
  }
  if (command === "check") {
    const r = await checkComputer();
    if (JSON_OUT) emit({ type: "check", ...r });
    else for (const i of r.items) console.log(`${i.state === "ok" ? "OK  " : i.state === "warn" ? "NOTE" : "STOP"}  ${i.label}: ${i.detail}${i.help ? `\n      ${i.help}` : ""}`);
    process.exit(r.ready ? 0 : 2);
  } else if (command === "run") {
    await run(values.profile, { webgl: values.webgl, simulate: values.simulate || process.env.SFL_QUALIFY_SIMULATE || null });
    process.exit(0);
  } else if (command === "finalize") {
    const r = finalize(path.resolve(values.session));
    emit({ type: "done", status: "finalized", ...r });
  } else if (command === "list") {
    const l = listSessions();
    if (JSON_OUT) emit({ type: "list", sessions: l });
    else for (const s of l) console.log(`${s.name}  ${s.status}  ${s.verdict || ""}`);
  } else if (command === "verify") {
    const r = verifyResultsZip(path.resolve(values.zip));
    if (JSON_OUT) emit({ type: "verify", ...r });
    else console.log(`${r.ok ? "OK" : "PROBLEM"}: ${r.files ?? 0} files, ${r.checked ?? 0} checksums verified, ZIP checksum ${r.zipChecksum}; ${r.profile} ${r.status} ${r.verdict} at ${r.revision}${r.problems.length ? `\n  ${r.problems.join("\n  ")}` : ""}`);
    process.exit(r.ok ? 0 : 1);
  } else if (command === "cleanup") {
    const r = await cleanup();
    if (JSON_OUT) emit({ type: "cleanup", ...r });
  } else if (command === "demo") {
    await demo();
    process.exit(0);
  } else {
    console.error("Usage: node qualify/engine.mjs check | run --profile quick|full|hour|day | finalize --session DIR | verify --zip FILE | list | cleanup | demo");
    process.exit(2);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { emit({ type: "error", message: String(error.message || error) }); if (!JSON_OUT) console.error(error.message); process.exit(1); });
}
