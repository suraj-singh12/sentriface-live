// Unattended qualification: one instruction runs every stage of a preset in order,
// keeps a checkpoint after every stage, recovers after an interruption, and ends
// with one verified results ZIP. Built on the existing engine (each measured stage
// is an ordinary engine run with its own report and results ZIP).
//
//   node qualify/engine.mjs campaign --preset windows-complete|mac-essential|auto [--yes] [--new]
//   node qualify/engine.mjs campaign --status        progress of the current or last campaign
//   node qualify/engine.mjs campaign --stop          ask a running campaign to stop safely
//
// Nothing here touches cameras, power settings, the screen lock or other programs.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { evaluate } from "./acceptance.mjs";
import * as engine from "./engine.mjs";
import { formatDuration, stepsFor } from "./profiles.mjs";
import { renderDashboard } from "./dashboard.mjs";
import { readSystemFile } from "./sysmon.mjs";
import { sanitizeJson, sanitizer } from "./sanitize.mjs";
import { listFiles, zipDirectory } from "./zip.mjs";

const FULL_STEPS = ["matrix", "codecs", "mjpeg", "hardware", "faults", "resilience", "pacing", "substream", "replay", "webgl"];

export const PRESETS = {
  "windows-complete": {
    title: "Windows Complete",
    summary: "Every qualification test in order, from the compatibility check to the 24-hour endurance test, then one results ZIP.",
    platform: "win32",
    stages: [
      { id: "check", kind: "check", label: "Environment and compatibility check", estimateS: 60 },
      { id: "integrity", kind: "integrity", label: "Integrity and dependency verification", estimateS: 30 },
      { id: "quick", kind: "profile", profile: "quick", label: "Quick qualification (early safety check)", safety: true },
      { id: "full", kind: "profile", profile: "full", webgl: true, label: "Full performance matrix: renderers, H.264, H.265, MJPEG, hardware decoding, grid and full screen, substreams, faults and recovery" },
      { id: "hour", kind: "profile", profile: "hour", label: "One-hour stability" },
      { id: "gate", kind: "gate", label: "Safety review before the 24-hour test", estimateS: 5 },
      { id: "day", kind: "profile", profile: "day", label: "24-hour endurance", needsGate: true },
      { id: "final", kind: "final", label: "Clean-up, consolidated report and verification", estimateS: 60 },
    ],
    coverage: [
      ["Environment and compatibility checks", ["check"]],
      ["Integrity and dependency verification", ["integrity"]],
      ["Quick qualification", ["quick"]],
      ["Full performance matrix (1, 2 and 4 cameras, 720p and 1080p, repetitions)", ["full:matrix"]],
      ["Canvas 2D versus WebGL", ["full:webgl"]],
      ["H.264, H.265 and MJPEG", ["full:matrix", "full:codecs", "full:mjpeg"]],
      ["Hardware decoder telemetry", ["full:hardware", "full:matrix"]],
      ["Grid and full screen", ["quick", "full:matrix"]],
      ["Substreams and main streams", ["full:substream"]],
      ["Worker failure and reconnection", ["quick", "full:faults", "full:resilience"]],
      ["Lock and recovery (SentriFace Live's own lock, no operating-system lock)", ["quick", "full:faults"]],
      ["One-hour stability", ["hour"]],
      ["24-hour endurance", ["day"]],
      ["Final clean-up and evidence verification", ["final"]],
    ],
  },
  "mac-essential": {
    title: "Mac Essential",
    summary: "About 20 minutes of new checks on top of the Quick, Full and One-hour results already taken on this Mac. No endurance test.",
    platform: "darwin",
    maxActiveS: 1200,
    stages: [
      { id: "check", kind: "check", label: "Environment and compatibility check", estimateS: 60 },
      { id: "integrity", kind: "integrity", label: "Integrity and dependency verification", estimateS: 30 },
      { id: "quick", kind: "profile", profile: "quick", label: "Quick regression check (playback, lock, recovery, shutdown)", safety: true },
      { id: "hardware", kind: "profile", profile: "full", only: ["hardware"], label: "Hardware-only decoding with the macOS decoder observation" },
      { id: "soak", kind: "profile", profile: "soak", label: "Eight-minute controlled check with whole-computer load recorded (not an endurance test)" },
      { id: "final", kind: "final", label: "Clean-up, consolidated report and verification", estimateS: 30 },
    ],
    reuse: ["quick", "full", "hour"],
    coverage: [
      ["Environment and compatibility checks", ["check"]],
      ["Integrity and dependency verification", ["integrity"]],
      ["Playback, lock, recovery and shutdown on this revision", ["quick"]],
      ["Hardware decoding observation (macOS: observation, not proof)", ["hardware"]],
      ["Resource growth with the computer otherwise idle", ["soak"]],
      ["Full performance matrix, renderers, codecs", ["reused:full"]],
      ["One-hour stability", ["reused:hour"]],
      ["Final clean-up and evidence verification", ["final"]],
    ],
  },
};

export function resolvePreset(name, platform = process.platform) {
  if (name === "auto" || !name) return platform === "win32" ? "windows-complete" : platform === "darwin" ? "mac-essential" : null;
  return PRESETS[name] ? name : null;
}

export function stageEstimate(stage, { rehearsal = false } = {}) {
  if (stage.kind !== "profile") return stage.estimateS || 10;
  const steps = stepsFor(stage.profile, { webgl: Boolean(stage.webgl) }).filter((s) => !stage.only || stage.only.includes(s.id));
  return steps.map((s) => (rehearsal ? engine.rehearsalStep(s) : s)).reduce((a, s) => a + s.estimateS, 0);
}

export function presetEstimate(name, options = {}) {
  return PRESETS[name].stages.reduce((a, s) => a + stageEstimate(s, options), 0);
}

// ---------------------------------------------------------------- state

const CAMPAIGN_LOCK = () => path.join(engine.RESULTS, ".campaign.lock");
const STOP_FILE = () => path.join(engine.RESULTS, ".campaign.stop");
const sha256 = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function emit(event) { engine.emit({ ...event, campaign: true }); }
function say(text) { emit({ type: "message", text }); }

export function listCampaigns() {
  if (!fs.existsSync(engine.RESULTS)) return [];
  return fs.readdirSync(engine.RESULTS, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(engine.RESULTS, e.name, "campaign.json")))
    .map((e) => ({ dir: path.join(engine.RESULTS, e.name), ...JSON.parse(fs.readFileSync(path.join(engine.RESULTS, e.name, "campaign.json"), "utf8")) }))
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
}

function save(c) {
  c.updatedAt = new Date().toISOString();
  const file = path.join(c.dir, "campaign.json");
  const { dir, ...rest } = c;
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(rest, null, 1));
  // Atomic where possible. Windows refuses to replace a file another process is reading
  // (for example --status in a second window); then write it in place.
  try { fs.renameSync(`${file}.tmp`, file); } catch { fs.writeFileSync(file, JSON.stringify(rest, null, 1)); fs.rmSync(`${file}.tmp`, { force: true }); }
  // A plain status line anyone (or an agent) can read without parsing JSON.
  const done = c.stages.filter((s) => !["pending", "running"].includes(s.status)).length;
  const now = c.stages.find((s) => s.status === "running");
  fs.writeFileSync(path.join(c.dir, "status.txt"), [`SentriFace Live ${c.title}: ${c.status}`, `Stage ${Math.min(done + 1, c.stages.length)} of ${c.stages.length}${now ? `: ${now.label}` : ""}`,
    `Started ${c.startedAt}; estimated finish ${c.estimatedFinish}`, c.zip ? `Results ZIP: ${path.basename(c.zip)} (${c.verification?.ok ? "verified" : "not verified"})` : "", ""].filter((l) => l !== "").join("\n") + "\n");
}

function remainingS(c) {
  return c.stages.filter((s) => s.status === "pending" || s.status === "running").reduce((a, s) => a + s.estimateS, 0);
}

// ---------------------------------------------------------------- stages

async function stageCheck(c, stage) {
  const r = await engine.checkComputer({ gpu: true });
  fs.writeFileSync(path.join(c.dir, "computer.json"), JSON.stringify(r, null, 1));
  c.computer = r.facts;
  // SFL_CAMPAIGN_ANY_PLATFORM is test-only (compressed orchestration tests on Linux).
  const wrong = PRESETS[c.preset].platform !== process.platform && process.env.SFL_CAMPAIGN_ANY_PLATFORM !== "1";
  const free = r.facts.diskFreeGiB;
  const need = c.preset === "windows-complete" ? 3 : 1.5;
  stage.detail = r.items.filter((i) => i.state !== "ok").map((i) => `${i.label}: ${i.detail}`);
  if (wrong) stage.detail.push(`This preset is for ${PRESETS[c.preset].platform === "win32" ? "Windows" : "macOS"}.`);
  if (Number.isFinite(free) && free < need) stage.detail.push(`Free storage ${free} GB; this preset needs about ${need} GB for its results and logs.`);
  stage.result = !r.ready || wrong || (Number.isFinite(free) && free < need) ? "BLOCKED" : "PASS";
  return stage.result === "PASS";
}

export function stageIntegrity(c, stage) {
  const problems = [];
  const notes = [];
  const root = c.root || engine.ROOT;
  let manifest = null;
  try { manifest = JSON.parse(fs.readFileSync(path.join(root, "kit", "manifest.json"), "utf8")); } catch { notes.push("not a kit (source checkout): kit manifest not checked"); }
  if (manifest) {
    notes.push(`kit revision ${manifest.revision}`);
    const bin = path.join(root, "kit", "bin", `${process.platform}-${process.arch}`);
    for (const [name, want] of Object.entries(manifest.binaries || {})) {
      // The manifest lists the file names from the kit's SHA256SUMS, which already end in .exe on Windows
      // (a second .exe made every Windows Complete run stop here: final-kit run 52146806826).
      const f = path.join(bin, process.platform === "win32" && !/\.exe$/i.test(name) ? `${name}.exe` : name);
      if (!fs.existsSync(f)) problems.push(`missing ${name}`);
      else if (sha256(f) !== want) problems.push(`${name} does not match the kit manifest`);
    }
  }
  // Dependencies: the pinned lock file that was installed, Electron, the interface and the laboratory.
  const lockHash = sha256(path.join(root, "package-lock.json"));
  const installed = (() => { try { return fs.readFileSync(path.join(root, ".kit", "npm.lock"), "utf8").trim(); } catch { return null; } })();
  if (installed && installed !== lockHash) problems.push("installed components do not match package-lock.json (start the kit again to repair)");
  if (!installed) notes.push("component stamp not found (development checkout)");
  try {
    const want = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).devDependencies?.electron || JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).dependencies?.electron;
    const have = JSON.parse(fs.readFileSync(path.join(root, "node_modules", "electron", "package.json"), "utf8")).version;
    if (want && want.replace(/^[~^]/, "") !== have) problems.push(`Electron ${have} installed, ${want} pinned`); else notes.push(`Electron ${have}`);
  } catch { problems.push("Electron is not installed"); }
  if (!fs.existsSync(path.join(root, "dist", "renderer", "index.html"))) problems.push("interface not built");
  try {
    const rt = JSON.parse(fs.readFileSync(path.join(root, "lab", "runtime.json"), "utf8"));
    notes.push(`laboratory pins: ${Object.keys(rt).filter((k) => typeof rt[k] === "object").join(", ")}`);
  } catch { /* optional */ }
  stage.detail = [...problems, ...notes];
  stage.result = problems.length ? "BLOCKED" : "PASS";
  return !problems.length;
}

// Steps that failed without producing any measurement (the laboratory or the
// application did not start). Only these are retried; a measured FAIL never is.
export function transientFailures(sessionDir) {
  let s;
  try { s = JSON.parse(fs.readFileSync(path.join(sessionDir, "session.json"), "utf8")); } catch { return []; }
  return s.steps.filter((st) => st.status === "failed").map((st) => st.id).filter((id) => {
    const d = path.join(sessionDir, "raw", id);
    if (!fs.existsSync(d)) return true;
    const files = fs.readdirSync(d).filter((f) => f.endsWith(".json") && f !== "summary.json");
    return files.every((f) => f.startsWith("suite-error"));
  });
}

function readStage(sessionDir) {
  try { return JSON.parse(fs.readFileSync(path.join(sessionDir, "export", "results.json"), "utf8")); } catch { return null; }
}

async function stageProfile(c, stage) {
  const attempt = async (only, label) => {
    stage.attempts = (stage.attempts || 0) + 1;
    save(c);
    const r = await engine.run(stage.profile, { webgl: Boolean(stage.webgl), only, rehearsal: c.rehearsal, label: `${c.title}${label ? ` · ${label}` : ""}`,
      stayAwake: true, stopOnPressure: stage.profile === "hour" || stage.profile === "day",
      // Linked before anything is measured, so an interruption never loses the partial results.
      onSession: (dir) => { stage.sessions = [...(stage.sessions || []), dir]; save(c); } });
    return r;
  };
  const readSession = (d) => { try { return JSON.parse(fs.readFileSync(path.join(d, "session.json"), "utf8")); } catch { return null; } };
  // Low storage stops the whole run (later stages would not fit); it still ends with a report.
  // Read after every attempt, so a stop of the first attempt is never lost behind a retry.
  const noteStop = (d) => { const s = readSession(d); if (s?.cancelReason === "storage low" && !c.stopRequested) c.stopRequested = "free storage too low"; return s; };
  let r = await attempt(stage.only || null, null);
  const s1 = noteStop(r.dir);
  // An attempt that was cancelled or cut short is never retried: it is INTERRUPTED (readiness R1b).
  const cut = ["cancelled", "interrupted"].includes(s1?.status);
  const retry = c.stopRequested || cut ? [] : transientFailures(r.dir);
  let retryDirs = null;
  if (retry.length && (stage.retries || 0) < 1) {
    stage.retries = (stage.retries || 0) + 1;
    say(`Retrying ${retry.join(", ")} once: it stopped before measuring anything (for example the test laboratory did not start).`);
    await engine.cleanup({ quiet: true });
    await new Promise((res) => setTimeout(res, Number(process.env.SFL_CAMPAIGN_RETRY_DELAY_MS) || 10_000));
    const first = r.dir;
    // Saved before the retry starts, so an interruption during the retry still knows what it replaces.
    stage.pendingRetry = { first: stage.sessions.length - 1, steps: retry };
    save(c);
    r = await attempt(retry, "retry");
    retryDirs = { first, retry: r.dir, steps: retry };
    noteStop(r.dir);
  }
  delete stage.pendingRetry;
  try {
    const sess = JSON.parse(fs.readFileSync(path.join(stage.sessions.at(-1), "session.json"), "utf8"));
    if (sess.cancelReason === "storage low" && !c.stopRequested) c.stopRequested = "free storage too low";
    stage.cancelReason = sess.cancelReason || null;
    stage.systemEvents = (sess.systemEvents || []).map((e) => e.kind);
  } catch { /* no session */ }
  const results = stage.sessions.map(readStage).filter(Boolean);
  const last = results.at(-1);
  stage.verdict = last?.evaluation?.verdict ?? "NOT TESTED";
  // A retry runs only the steps that stopped before measuring. Judge the stage on the first
  // attempt's other steps plus the retry, so a failure measured before the retry is never
  // dropped (readiness audit R1).
  stage.judged = Object.fromEntries((last?.evaluation?.checks || []).map((x) => [x.id, x.state]));
  if (retryDirs) {
    const j = judgeRetried(stage, retryDirs.first, retryDirs.retry, retryDirs.steps);
    if (j) { stage.verdict = j.verdict; stage.evaluatedSteps = j.steps; stage.judged = j.checks; }
  }
  // The sessions that stand for this stage in the consolidated evaluation: the last attempt, or
  // the first attempt without its retried steps plus the retry. An attempt cut short and then
  // run again is kept in the ZIP but no longer judged (readiness audit R3).
  const n = stage.sessions.length;
  stage.effective = retryDirs ? [{ i: n - 2, exclude: retryDirs.steps }, { i: n - 1, exclude: [] }] : [{ i: n - 1, exclude: [] }];
  // Every judged attempt counts: a cut-short first attempt keeps the stage INTERRUPTED.
  const judgedStatus = (retryDirs ? [retryDirs.first, retryDirs.retry] : [r.dir]).map((d) => readSession(d)?.status);
  stage.sessionStatus = judgedStatus.find((x) => ["cancelled", "interrupted"].includes(x)) || last?.status || "unknown";
  stage.zips = stage.sessions.map((d) => path.join(engine.RESULTS, `SentriFace-Live-results-${path.basename(d)}.zip`)).filter((z) => fs.existsSync(z));
  stage.result = ["cancelled", "interrupted"].includes(stage.sessionStatus) ? "INTERRUPTED" : stage.verdict;
  return true;
}

// The verdict of a stage whose transient failures were retried: the first attempt's records
// for every step that was not retried, plus the retry's records, against the first attempt's plan.
export function judgeRetried(stage, firstDir, retryDir, retried) {
  const read = (d) => { try { return JSON.parse(fs.readFileSync(path.join(d, "session.json"), "utf8")); } catch { return null; } };
  const s1 = read(firstDir);
  const s2 = read(retryDir);
  if (!s1 || !s2) return null;
  const a = engine.readRecords(path.join(firstDir, "raw"));
  const b = engine.readRecords(path.join(retryDir, "raw"));
  const records = [...a.records.filter((x) => !retried.includes(x.step)), ...b.records];
  const tel = [a.telemetry, b.telemetry].filter(Boolean);
  const telemetry = tel.length ? { files: tel.reduce((n, t) => n + t.files, 0), available: tel.some((t) => t.available) || null, decodeSamples: tel.reduce((n, t) => n + t.decodeSamples, 0),
    decodeActive: tel.some((t) => t.decodeActive), decodePeakPct: Math.max(...tel.map((t) => t.decodePeakPct)), adapters: tel.find((t) => t.adapters?.length)?.adapters || [], samples: tel.flatMap((t) => t.samples) } : null;
  let facts = {};
  try { facts = JSON.parse(fs.readFileSync(path.join(firstDir, "raw", "computer.json"), "utf8")).facts || {}; } catch { /* none */ }
  const samples = (s, d) => (s.monitoring?.system ? readSystemFile(path.join(d, "raw", "system.jsonl")).filter((x) => x.type === "sample").length : 0);
  const plannedSteps = (s1.steps || []).map((st) => st.id);
  const ev = evaluate(records, { platform: facts.platform, arch: facts.arch, cpuModel: facts.cpuModel || "", profile: s1.profile, telemetry, powerEvents: [...(s1.powerEvents || []), ...(s2.powerEvents || [])],
    monitoring: { console: Boolean(s1.monitoring?.console || s2.monitoring?.console), systemSamples: samples(s1, firstDir) + samples(s2, retryDir) }, plannedSteps });
  const verdict = s1.status === "blocked" || s2.status === "blocked" ? "BLOCKED" : ev.verdict;
  return { verdict, steps: plannedSteps, checks: Object.fromEntries(ev.checks.map((x) => [x.id, x.state])) };
}

// A check's state as the stage was judged (after a retry: first attempt plus retry, readiness R1b).
// Older checkpoints have no judged map: the last session, as before.
export function judgedCheck(stage, id) {
  if (!stage?.sessions?.length) return null;
  if (stage.judged && id in stage.judged) return stage.judged[id];
  return readStage(stage.sessions.at(-1))?.evaluation?.checks?.find((x) => x.id === id)?.state ?? null;
}

// Is continuing to the 24-hour test reasonable? Judged from what the earlier stages
// measured, not from a guess. A no is recorded with its reasons; the campaign then
// finishes its report instead of running a test that would not be meaningful or safe.
export function enduranceGate(c, { freeMiB = null } = {}) {
  const reasons = [];
  const hour = c.stages.find((s) => s.id === "hour");
  const hr = hour?.sessions?.length ? readStage(hour.sessions.at(-1)) : null;
  if (!hr) reasons.push("the one-hour stability test did not produce results");
  else {
    if (hr.status !== "completed") reasons.push(`the one-hour test ended early (${hr.status})`);
    const chk = (id) => hr.evaluation?.checks?.find((x) => x.id === id);
    if (chk("orphans")?.state === "FAIL") reasons.push("SentriFace Live crashed or left processes behind in the one-hour test");
    if (chk("stalls")?.state === "FAIL") reasons.push("video stopped and did not recover in the one-hour test");
    if (chk("uninterrupted")?.state === "BLOCKED") reasons.push("the computer slept or locked during the one-hour test; fix the power or lock settings first");
    const events = hr.system?.events || [];
    if (events.some((e) => e.kind === "memory-pressure-critical")) reasons.push("the computer ran critically short of memory during the one-hour test");
    // Project the one-hour memory trend over 24 hours against the memory that was free.
    const growth = c.hourTreeGrowthMiBPerHour;
    const avail = hr.system?.availableMiBMin;
    if (Number.isFinite(growth) && Number.isFinite(avail) && growth * 24 > 0.5 * avail) reasons.push(`SentriFace Live's memory grew ${Math.round(growth)} MiB in the hour; over 24 hours that would use more than half of the ${avail} MiB that was free`);
  }
  for (const id of ["quick", "full"]) {
    if (judgedCheck(c.stages.find((x) => x.id === id), "orphans") === "FAIL") reasons.push(`SentriFace Live crashed or left processes behind in the ${id} stage`);
  }
  if (Number.isFinite(freeMiB) && freeMiB < 2048) reasons.push(`only ${freeMiB} MB of storage is free; the 24-hour test needs about 2 GB`);
  return { ok: reasons.length === 0, reasons };
}

function treeGrowthPerHour(sessionDir) {
  try {
    const raw = path.join(sessionDir, "raw", "stability");
    const f = fs.readdirSync(raw).find((x) => x.startsWith("stability-") && x.endsWith(".json"));
    const r = JSON.parse(fs.readFileSync(path.join(raw, f), "utf8"));
    const g = r.treeGrowth;
    if (!g || !r.windows?.length) return null;
    return ((g.lastMiB - g.firstMiB) * 60) / Math.max(1, r.windows.length);
  } catch { return null; }
}

// ---------------------------------------------------------------- reuse (Mac Essential)

// Results ZIPs already in this kit's results folder that verify against their own
// checksums. They are included as they are and marked as reused, never re-labelled.
export function reusableEvidence(profiles) {
  if (!fs.existsSync(engine.RESULTS)) return [];
  const out = [];
  for (const f of fs.readdirSync(engine.RESULTS).filter((x) => /^SentriFace-Live-results-.*\.zip$/.test(x))) {
    const file = path.join(engine.RESULTS, f);
    const v = engine.verifyResultsZip(file);
    if (!v.ok || !profiles.includes(v.profile) || !["completed", "completed with errors"].includes(v.status)) continue;
    out.push({ file, name: f, sha256: sha256(file), profile: v.profile, status: v.status, verdict: v.verdict, revision: v.revision });
  }
  // Newest of each profile.
  const by = {};
  for (const e of out.sort((a, b) => b.name.localeCompare(a.name))) if (!by[e.profile]) by[e.profile] = e;
  return Object.values(by);
}

// ---------------------------------------------------------------- final

// The run's verdict (readiness audit R3). Each profile stage is judged alone and is PARTIAL by
// design when its profile does not cover every mandatory target (D-L30: a quick test is never a
// qualification), so the stages cannot all be PASS. The run is judged on the consolidated
// evaluation of every stage's measurements with the same rules, and a stage that was interrupted,
// blocked or not run keeps the run from passing.
export function campaignVerdict(c, combined) {
  if (c.rehearsal) return "REHEARSAL";
  const measured = c.stages.filter((s) => s.kind !== "final");
  if (measured.some((s) => s.result === "FAIL") || combined?.verdict === "FAIL") return "FAIL";
  if (measured.some((s) => !["PASS", "PARTIAL"].includes(s.result))) return "PARTIAL";
  return combined?.verdict === "PASS" ? "PASS" : "PARTIAL";
}

export async function finalizeCampaign(c) {
  await engine.cleanup({ quiet: true });
  const exp = path.join(c.dir, "export");
  fs.rmSync(exp, { recursive: true, force: true });
  fs.mkdirSync(path.join(exp, "stages"), { recursive: true });
  const clean = sanitizer({ kitRoot: engine.ROOT });
  // Every stage's own sanitized export, unchanged, with its own checksums and report.
  const allRecords = [];
  const telemetry = { files: 0, available: null, decodeSamples: 0, decodeActive: false, decodePeakPct: 0, adapters: [], samples: [] };
  const powerEvents = [];
  const monitoring = { console: false, systemSamples: 0 };
  const plannedSteps = [];
  const judged = [];
  const stageResults = {};
  for (const s of c.stages.filter((x) => x.sessions?.length)) {
    s.sessions.forEach((d, i) => {
      const src = path.join(d, "export");
      if (!fs.existsSync(src)) return;
      const name = s.sessions.length > 1 ? `${s.id}-${i + 1}` : s.id;
      fs.cpSync(src, path.join(exp, "stages", name), { recursive: true });
      const { records, telemetry: t } = engine.readRecords(path.join(d, "raw"));
      allRecords.push(...records);
      const r = readStage(d);
      if (r) stageResults[name] = r;
      // Older checkpoints have no effective list: every session counts, as before.
      const eff = s.effective ? s.effective.find((e) => e.i === i) : { exclude: [] };
      if (!eff) return;
      judged.push(...records.filter((r) => !eff.exclude.includes(r.step)));
      if (t) { Object.assign(telemetry, { files: telemetry.files + t.files, available: telemetry.available || t.available, decodeSamples: telemetry.decodeSamples + t.decodeSamples, decodeActive: telemetry.decodeActive || t.decodeActive, decodePeakPct: Math.max(telemetry.decodePeakPct, t.decodePeakPct), adapters: t.adapters?.length ? t.adapters : telemetry.adapters }); telemetry.samples.push(...t.samples); }
      try {
        const sess = JSON.parse(fs.readFileSync(path.join(d, "session.json"), "utf8"));
        powerEvents.push(...(sess.powerEvents || []));
        if (sess.monitoring?.console) monitoring.console = true;
        if (sess.monitoring?.system) monitoring.systemSamples += readSystemFile(path.join(d, "raw", "system.jsonl")).filter((x) => x.type === "sample").length;
        if (!s.effective || eff === s.effective[0]) plannedSteps.push(...(sess.steps || []).map((st) => st.id));
      } catch { /* none */ }
    });
  }
  // Reused earlier results (Mac Essential): copied byte for byte with their checksums.
  if (c.reused?.length) {
    fs.mkdirSync(path.join(exp, "reused"), { recursive: true });
    for (const e of c.reused) if (fs.existsSync(e.file)) { fs.copyFileSync(e.file, path.join(exp, "reused", e.name)); if (fs.existsSync(`${e.file}.sha256`)) fs.copyFileSync(`${e.file}.sha256`, path.join(exp, "reused", `${e.name}.sha256`)); }
  }
  const facts = c.computer || {};
  const maxStage = c.stages.find((s) => s.id === "day" && s.sessions?.length) ? "day" : c.stages.find((s) => s.id === "hour" && s.sessions?.length) ? "hour" : "full";
  const combined = evaluate(judged, { platform: facts.platform, arch: facts.arch, cpuModel: facts.cpuModel || "", profile: maxStage, telemetry: telemetry.files ? telemetry : null, powerEvents, monitoring, plannedSteps });
  c.verdict = campaignVerdict(c, combined);
  const systemAll = c.stages.flatMap((s) => (s.sessions || []).flatMap((d) => readSystemFile(path.join(d, "raw", "system.jsonl"))));
  const results = sanitizeJson({
    kind: "sentriface-live-owner-campaign", schema: 1, profile: `campaign:${c.preset}`, title: c.title, status: c.status, reviewed: false, rehearsal: c.rehearsal,
    revision: c.revision, startedAt: c.startedAt, finishedAt: new Date().toISOString(), estimateS: c.estimateS, computer: { facts },
    stages: c.stages.map(({ sessions, zips, ...s }) => ({ ...s, sessions: (sessions || []).map((d) => path.basename(d)), zips: (zips || []).map((z) => path.basename(z)) })),
    reused: (c.reused || []).map(({ file, ...e }) => e), coverage: PRESETS[c.preset].coverage, system: engine.summariseSystem(systemAll),
    evaluation: { verdict: c.verdict, combined: { verdict: combined.verdict, checks: combined.checks, capacity: combined.capacity, recommended: combined.recommended, causes: combined.causes, unverified: combined.unverified, incomplete: combined.incomplete } },
    notes: ["Synthetic streams only. Source-to-render latency is not glass-to-glass latency.", "Owner results: not reviewed engineering evidence until an engineer accepts them.",
      ...(c.rehearsal ? ["Rehearsal with shortened stages: checks the procedure only, never qualification evidence."] : [])],
  }, clean);
  fs.writeFileSync(path.join(exp, "results.json"), JSON.stringify(results, null, 1));
  fs.writeFileSync(path.join(exp, "environment.json"), JSON.stringify(sanitizeJson({ computer: facts, checks: (() => { try { return JSON.parse(fs.readFileSync(path.join(c.dir, "computer.json"), "utf8")).items; } catch { return []; } })(), system: results.system, node: process.versions.node, kitManifest: (() => { try { return JSON.parse(fs.readFileSync(path.join(engine.ROOT, "kit", "manifest.json"), "utf8")); } catch { return null; } })() }, clean), null, 1));
  // Stage-by-stage acceptance matrix (CSV) and the combined one.
  const rows = [["stage", "check", "title", "state", "value", "mandatory"]];
  for (const [name, r] of Object.entries(stageResults)) for (const ch of r.evaluation?.checks || []) rows.push([name, ch.id, ch.title, ch.state, ch.value ?? "", ch.mandatory ? "yes" : "no"]);
  for (const ch of combined.checks) rows.push(["combined", ch.id, ch.title, ch.state, ch.value ?? "", ch.mandatory ? "yes" : "no"]);
  const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  fs.writeFileSync(path.join(exp, "acceptance-matrix.csv"), rows.map((r) => r.map(cell).join(",")).join("\n") + "\n");
  if (fs.existsSync(path.join(c.dir, "campaign.log"))) fs.writeFileSync(path.join(exp, "campaign.log"), clean(fs.readFileSync(path.join(c.dir, "campaign.log"), "utf8")));
  fs.writeFileSync(path.join(exp, "dashboard.html"), renderDashboard({ results, stageResults, combined, records: allRecords.map((r) => sanitizeJson(r, clean)), preset: PRESETS[c.preset] }));
  fs.writeFileSync(path.join(exp, "README.txt"), clean([`SentriFace Live ${c.title} qualification`, "", `Verdict: ${c.verdict}`, `Status: ${c.status}`, `Revision: ${c.revision}`, "",
    "Open dashboard.html in a web browser. stages/ holds every stage's own report, measurements and logs; results.json is the machine-readable summary;",
    "acceptance-matrix.csv lists every check of every stage. Personal paths, user and computer names are removed. Nothing here was uploaded.",
    "These are unreviewed owner results. They become engineering evidence only after review.", ""].join("\n")));
  const files = listFiles(exp).filter((f) => f !== "SHA256SUMS");
  fs.writeFileSync(path.join(exp, "SHA256SUMS"), files.map((f) => `${sha256(path.join(exp, f))}  ${f}`).join("\n") + "\n");
  const name = `SentriFace-Live-${c.preset === "windows-complete" ? "Windows-Complete" : "Mac-Essential"}-${path.basename(c.dir).slice(0, 19)}`;
  const zip = path.join(engine.RESULTS, `${name}.zip`);
  zipDirectory(exp, zip, name);
  fs.writeFileSync(`${zip}.sha256`, `${sha256(zip)}  ${path.basename(zip)}\n`);
  // Verify the ZIP itself before reporting success.
  const v = engine.verifyResultsZip(zip);
  c.zip = zip;
  c.verification = { ok: v.ok, files: v.files, checked: v.checked, zipChecksum: v.zipChecksum, problems: v.problems };
  return { zip, verification: c.verification, verdict: c.verdict };
}

// ---------------------------------------------------------------- run

export async function runCampaign({ preset, resume = "auto", rehearsal = false, startNew = false } = {}) {
  fs.mkdirSync(engine.RESULTS, { recursive: true });
  try { const l = JSON.parse(fs.readFileSync(CAMPAIGN_LOCK(), "utf8")); if (engine.lockHolderAlive(l) && l.pid !== process.pid) throw Object.assign(new Error(`A ${l.title} run is already in progress. Check it with --status or stop it with --stop.`), { code: "BUSY" }); } catch (e) { if (e.code === "BUSY") throw e; }
  fs.writeFileSync(CAMPAIGN_LOCK(), JSON.stringify({ pid: process.pid, boot: engine.bootTime(), title: PRESETS[preset].title, at: Date.now() }));
  fs.rmSync(STOP_FILE(), { force: true });
  let c = null;
  const unfinished = listCampaigns().find((x) => x.preset === preset && x.status === "running" && !x.finishedAt);
  if (unfinished && !startNew && resume !== "never") {
    c = unfinished;
    c.resumes = (c.resumes || 0) + 1;
    say(`Continuing the ${c.title} run started ${c.startedAt.slice(0, 16).replace("T", " ")} UTC (it was interrupted).`);
    await engine.cleanup({ quiet: true }); // marks the interrupted stage's own results as interrupted
    for (const s of c.stages.filter((x) => x.status === "running")) {
      // A stage cut short is kept as it is. Stages of up to two hours run again once;
      // the 24-hour test does not restart by itself (its partial evidence is reported).
      s.interruptions = (s.interruptions || 0) + 1;
      if (s.kind === "profile" && s.estimateS <= 7200 && s.interruptions <= 1) { s.status = "pending"; s.note = "interrupted, run again"; delete s.pendingRetry; delete s.effective; delete s.judged; }
      else {
        s.status = "interrupted"; s.result = "INTERRUPTED";
        // Judged: the attempt that was cut short (with the first attempt's other steps if it was a
        // retry). Earlier attempts that were run again stay in the ZIP but are not judged (readiness R3b).
        const n = s.sessions?.length || 0;
        s.effective = !n ? [] : s.pendingRetry && s.pendingRetry.first < n - 1 ? [{ i: s.pendingRetry.first, exclude: s.pendingRetry.steps }, { i: n - 1, exclude: [] }] : [{ i: n - 1, exclude: [] }];
        delete s.pendingRetry;
      }
    }
  } else {
    if (unfinished) { unfinished.status = "abandoned"; const { dir, ...rest } = unfinished; fs.writeFileSync(path.join(dir, "campaign.json"), JSON.stringify(rest, null, 1)); }
    const stamp = new Date().toISOString().replace(/[:]/g, "-").replace(/\..+$/, "");
    const dir = path.join(engine.RESULTS, `${stamp}-campaign-${preset}`);
    fs.mkdirSync(dir, { recursive: true });
    const p = PRESETS[preset];
    c = { kind: "sentriface-live-campaign", schema: 1, dir, preset, title: p.title, status: "running", rehearsal, revision: engine.revision(), startedAt: new Date().toISOString(),
      stages: p.stages.map((s) => ({ ...s, estimateS: stageEstimate(s, { rehearsal }), status: "pending" })) };
    c.estimateS = c.stages.reduce((a, s) => a + s.estimateS, 0);
    if (p.reuse) c.reused = reusableEvidence(p.reuse);
  }
  c.estimatedFinish = new Date(Date.now() + remainingS(c) * 1000).toISOString();
  save(c);
  const log = fs.createWriteStream(path.join(c.dir, "campaign.log"), { flags: "a" });
  const note = (text) => { log.write(`${new Date().toISOString()} ${text}\n`); say(text); };
  note(`${c.title}: ${c.stages.length} stages, about ${formatDuration(remainingS(c))} left; estimated finish ${new Date(c.estimatedFinish).toLocaleString()}.`);
  if (c.reused?.length) note(`Reusing earlier verified results: ${c.reused.map((e) => `${e.profile} (${e.verdict})`).join(", ")}.`);
  // Stop requests: Ctrl+C, the console's Stop button (stdin "cancel"), or --stop from another window.
  const stopTimer = setInterval(() => { if (!c.stopRequested && fs.existsSync(STOP_FILE())) requestStop("stop requested"); }, 2000);
  stopTimer.unref?.();
  function requestStop(reason) {
    if (c.stopRequested) return;
    c.stopRequested = reason;
    note(`Stopping safely (${reason}). The stage in progress keeps what it measured; the results ZIP is still made.`);
    engine.cancel(reason);
  }
  current = { requestStop };
  try {
    for (const stage of c.stages) {
      if (stage.status !== "pending") continue;
      if (c.stopRequested && stage.kind !== "final") { stage.status = "not run"; stage.result = "NOT TESTED"; stage.note = `not run: ${c.stopRequested}`; continue; }
      const blocked = c.stages.find((s) => ["check", "integrity"].includes(s.kind) && s.result === "BLOCKED");
      if (blocked && stage.kind === "profile") { stage.status = "not run"; stage.result = "NOT TESTED"; stage.note = `not run: ${blocked.label} found a problem`; continue; }
      const safety = c.stages.find((s) => s.safety && judgedCheck(s, "orphans") === "FAIL");
      if (safety && stage.kind === "profile" && stage.profile !== "quick") { stage.status = "not run"; stage.result = "NOT TESTED"; stage.note = "not run: SentriFace Live crashed or left processes behind in the quick check"; continue; }
      if (stage.needsGate) {
        const gate = c.stages.find((s) => s.kind === "gate");
        if (gate && gate.result !== "PASS") { stage.status = "not run"; stage.result = "NOT TESTED"; stage.note = `not run: ${(gate.detail || []).join("; ")}`; continue; }
      }
      const index = c.stages.indexOf(stage) + 1;
      stage.status = "running";
      stage.startedAt = new Date().toISOString();
      c.estimatedFinish = new Date(Date.now() + remainingS(c) * 1000).toISOString();
      save(c);
      emit({ type: "stage", index, of: c.stages.length, id: stage.id, label: stage.label, estimateS: stage.estimateS, remainingS: remainingS(c), finish: c.estimatedFinish });
      note(`Stage ${index} of ${c.stages.length}: ${stage.label} (about ${formatDuration(stage.estimateS)}; about ${formatDuration(remainingS(c))} left in total)`);
      try {
        if (stage.kind === "check") await stageCheck(c, stage);
        else if (stage.kind === "integrity") stageIntegrity(c, stage);
        else if (stage.kind === "profile") {
          await stageProfile(c, stage);
          if (stage.profile === "hour") c.hourTreeGrowthMiBPerHour = treeGrowthPerHour(stage.sessions.at(-1));
        } else if (stage.kind === "gate") {
          let free = null;
          try { const st = fs.statfsSync(engine.RESULTS); free = Math.round((st.bavail * st.bsize) / 1048576); } catch { /* unknown */ }
          if (process.env.SFL_QUALIFY_SIMULATE_FREE_MIB) free = Number(process.env.SFL_QUALIFY_SIMULATE_FREE_MIB);
          const g = enduranceGate(c, { freeMiB: free });
          stage.result = g.ok ? "PASS" : "BLOCKED";
          stage.detail = g.ok ? ["the earlier stages show no reason not to continue"] : g.reasons;
        } else if (stage.kind === "final") {
          c.status = c.stopRequested ? "stopped" : c.stages.some((s) => s.result === "INTERRUPTED") ? "completed with interruptions" : "completed";
          // Shown in the dashboard as written; the ZIP is verified right after it is written.
          Object.assign(stage, { status: "completed", result: "PASS", finishedAt: new Date().toISOString(), detail: ["this report and its ZIP; every file is checked against SHA256SUMS after writing"] });
          const f = await finalizeCampaign(c);
          stage.result = f.verification.ok ? "PASS" : "FAIL";
          stage.detail = f.verification.ok ? [`${f.verification.checked} checksums verified`] : f.verification.problems;
        }
        stage.status = stage.result === "INTERRUPTED" ? "interrupted" : "completed";
      } catch (error) {
        stage.status = "failed";
        stage.result = "BLOCKED";
        stage.detail = [...(stage.detail || []), String(error.message || error).slice(0, 300)];
        note(`${stage.label} could not complete: ${String(error.message || error).slice(0, 200)}`);
      }
      stage.finishedAt = new Date().toISOString();
      note(`${stage.label}: ${stage.result}${stage.note ? ` (${stage.note})` : ""}`);
      save(c);
    }
  } finally {
    clearInterval(stopTimer);
    current = null;
    // If finalising itself failed, still try once so partial results are shareable.
    if (!c.zip) {
      try { c.status = c.status === "running" ? "stopped" : c.status; await finalizeCampaign(c); } catch (error) { note(`The results ZIP could not be made: ${error.message}`); }
    }
    c.finishedAt = new Date().toISOString();
    if (c.status === "running") c.status = "completed";
    save(c);
    log.end();
    try { fs.rmSync(CAMPAIGN_LOCK(), { force: true }); } catch { /* gone */ }
    fs.rmSync(STOP_FILE(), { force: true });
  }
  emit({ type: "campaign-done", status: c.status, verdict: c.verdict, zip: c.zip, verified: c.verification?.ok ?? false, dir: c.dir, report: path.join(c.dir, "export", "dashboard.html") });
  return c;
}

let current = null;
export function stopCampaign(reason = "requested") {
  if (current) { current.requestStop(reason); return true; }
  fs.mkdirSync(engine.RESULTS, { recursive: true });
  fs.writeFileSync(STOP_FILE(), String(Date.now()));
  return false;
}

export function campaignStatus() {
  const c = listCampaigns()[0];
  if (!c) return null;
  let lockAlive = false;
  try { lockAlive = engine.lockHolderAlive(JSON.parse(fs.readFileSync(CAMPAIGN_LOCK(), "utf8"))); } catch { /* none */ }
  return { ...c, running: lockAlive && c.status === "running", interrupted: !lockAlive && c.status === "running" };
}

export function describePlan(preset, { rehearsal = false } = {}) {
  const p = PRESETS[preset];
  const total = presetEstimate(preset, { rehearsal });
  const lines = [`${p.title}${rehearsal ? " (rehearsal, shortened)" : ""}: ${p.summary}`, `About ${formatDuration(total)} in total; estimated finish ${new Date(Date.now() + total * 1000).toLocaleString()}.`, ""];
  p.stages.forEach((s, i) => lines.push(`  ${i + 1}. ${s.label} (about ${formatDuration(stageEstimate(s, { rehearsal }))})`));
  if (p.reuse) {
    const r = reusableEvidence(p.reuse);
    lines.push("", r.length ? `Earlier results that will be included: ${r.map((e) => `${e.profile} ${e.verdict}`).join(", ")}.` : "No earlier verified Quick, Full or One-hour results were found in this kit's results folder; they can be added later.");
  }
  lines.push("", "Nothing needs to be done once it starts. Keep the computer on mains power and connected. The screen may lock as usual; if it does, the affected stage is marked and the rest continues.",
    "Your own camera is never used. One results ZIP is made at the end.");
  return lines.join("\n");
}

