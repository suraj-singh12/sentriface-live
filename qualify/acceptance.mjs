// Acceptance evaluation for owner qualification sessions. Targets are the
// documented SL-A01 targets (docs/HARDWARE_QUALIFICATION.md); none is relaxed.
// States: PASS, FAIL, PARTIAL, UNSUPPORTED, NOT TESTED, BLOCKED.

export const STATES = ["PASS", "FAIL", "PARTIAL", "UNSUPPORTED", "NOT TESTED", "BLOCKED"];
export const LIMITS = { deliveredRatio: 0.95, intervalFactor: 1.5, latencyP95Ms: 500, lockMs: 100, reconnectMs: 10_000, workerGrowthPct: 5, m3TreeMiB: 600, stallMs: 2000, shutdownMs: 5000 };

const FPS = { "360p15": 15, "720p15": 15, "720p25": 25, "720p30": 30, "1080p15": 15, "1080p25": 25, "1080p30": 30 };
const PIXELS = { "360p": 640 * 360, "720p": 1280 * 720, "1080p": 1920 * 1080 };
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const round = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const tilesOf = (g) => Object.values(g?.tiles || {});
const worst = (g, key, fn = Math.max) => { const v = tilesOf(g).map((t) => t[key]).filter((x) => Number.isFinite(x)); return v.length ? fn(...v) : null; };

// Metrics of one scenario record (worst tile).
export function recordMetrics(r) {
  const g = r.grid;
  const fps = FPS[r.preset] ?? tilesOf(g)[0]?.sourceFps ?? null;
  return {
    name: r.name, ok: r.ok !== false && Boolean(g), cams: r.cams, preset: r.preset, codec: r.codec || "h264", labMode: r.labMode || "live",
    presentation: r.presentation || "immediate", substream: Boolean(r.substream), fps,
    // A camera of the scenario with no tile report delivered nothing measurable: zero, not ignored.
    tilesMissing: g && r.cams ? Math.max(0, r.cams - tilesOf(g).length) : 0,
    deliveredRatio: g && r.cams && tilesOf(g).length < r.cams ? 0 : worst(g, "deliveredRatio", Math.min),
    deliveredFps: g && r.cams && tilesOf(g).length < r.cams ? 0 : worst(g, "deliveredFps", Math.min), droppedPct: worst(g, "droppedPct"),
    intervalP50: worst(g, "intervalP50"), intervalP95: worst(g, "intervalP95"), intervalP99: worst(g, "intervalP99"), intervalLimit: fps ? round(LIMITS.intervalFactor * 1000 / fps) : null,
    latencyP50: worst(g, "latencyP50"), latencyP95: worst(g, "latencyP95"), latencyP99: worst(g, "latencyP99"), stampMissPct: worst(g, "stampMissPct"),
    firstFrameMs: r.stream?.sessionToFirstFrameMs ? Math.max(...Object.values(r.stream.sessionToFirstFrameMs)) : null,
    treeMemMiB: g?.processes?.appTree?.memMeanMiB ?? null, treePeakMiB: g?.processes?.appTree?.memPeakMiB ?? null, memoryBasis: g?.processes?.memoryBasis ?? null,
    treeWorkingSetMiB: g?.processes?.appTreeWorkingSetMiB ?? null, rendererMemMiB: g?.processes?.byType?.Tab?.memMeanMiB ?? null, gpuProcMemMiB: g?.processes?.byType?.GPU?.memMeanMiB ?? null,
    workersMemMiB: g?.processes?.workers?.memMeanMiB ?? null, workersPrivateMiB: g?.processes?.workersPrivateMiB ?? null,
    treeCpu: g?.processes?.appTree?.cpuMean ?? null, labCpu: g?.processes?.lab?.cpuMean ?? null, gpuUtilizationPct: g?.processes?.gpuUtilizationPct ?? null,
    lockMs: r.timing?.lockToHiddenMs ?? null, shutdownMs: r.end?.shutdownMs ?? null, survivors: r.end?.survivingProcesses ?? null,
    fullscreenFps: r.fullscreen ? worst(r.fullscreen, "deliveredFps", Math.min) : null, substreamSwitch: r.fullscreen?.substream ?? null,
    decoderPreference: r.diagnostics?.decoderPreference ?? null, painter: r.painterInUse ?? null,
  };
}

function stateFor(values, pass) {
  const v = values.filter((x) => x !== null && x !== undefined);
  if (!v.length) return "NOT TESTED";
  const passes = v.map(pass);
  if (passes.every(Boolean)) return "PASS";
  const m = median(v);
  return pass(m) ? "PARTIAL" : "FAIL";
}

// Main-stream, live-generated H.264 configurations: the capacity table.
export function capacityGroups(records) {
  const groups = new Map();
  for (const r of records) {
    if (!/^(quick|matrix)-/.test(r.name) || r.name === "quick-recovery") continue;
    // A scenario that never streamed is a measured failure of that configuration, not a
    // missing record (audit L2 review): it used to be skipped, so the others could pass alone.
    if (!r.grid) {
      if (r.ok !== false || !r.preset || !r.cams) continue;
      const failed = { name: r.name, cams: r.cams, preset: r.preset, codec: r.codec || "h264", substream: Boolean(r.substream), labMode: r.labMode || "live", deliveredRatio: 0, deliveredFps: 0, intervalP95: null, latencyP95: null, streamFailed: true };
      if (failed.codec !== "h264" || failed.substream || failed.labMode !== "live") continue;
      const key = `${failed.cams}x${failed.preset}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(failed);
      continue;
    }
    const m = recordMetrics(r);
    if (m.codec !== "h264" || m.substream || m.labMode !== "live") continue;
    const key = `${m.cams}x${m.preset}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const rows = [];
  for (const [key, runs] of groups) {
    const [cams, preset] = key.split("x");
    const res = preset.replace(/\d+$/, "").replace(/p(15|25|30)$/, "p");
    const fps = FPS[preset];
    const delivery = stateFor(runs.map((m) => m.deliveredRatio), (v) => v >= LIMITS.deliveredRatio);
    const interval = stateFor(runs.map((m) => m.intervalP95), (v) => v <= LIMITS.intervalFactor * 1000 / fps);
    const latency = stateFor(runs.map((m) => m.latencyP95), (v) => v <= LIMITS.latencyP95Ms);
    const states = [delivery, interval, latency];
    const overall = states.includes("FAIL") ? "FAIL" : states.includes("PARTIAL") ? "PARTIAL" : states.every((s) => s === "PASS") ? "PASS" : "NOT TESTED";
    const med = (k) => round(median(runs.map((m) => m[k]).filter((x) => x !== null)));
    rows.push({
      key, cams: Number(cams), preset, fps, runs: runs.length, load: Number(cams) * (PIXELS[preset.slice(0, preset.indexOf("p") + 1)] || 0) * fps,
      delivery, interval, latency, overall,
      deliveredFps: med("deliveredFps"), deliveredRatio: round(median(runs.map((m) => m.deliveredRatio).filter((x) => x !== null)), 3), droppedPct: med("droppedPct"),
      intervalP50: med("intervalP50"), intervalP95: med("intervalP95"), intervalP99: med("intervalP99"), intervalLimit: round(LIMITS.intervalFactor * 1000 / fps),
      latencyP50: med("latencyP50"), latencyP95: med("latencyP95"), latencyP99: med("latencyP99"), latencyWorst: round(Math.max(...runs.map((m) => m.latencyP95 ?? 0))),
      firstFrameMs: med("firstFrameMs"), treeMemMiB: med("treeMemMiB"), treeWorkingSetMiB: med("treeWorkingSetMiB"), memoryBasis: runs[0].memoryBasis,
      rendererMemMiB: med("rendererMemMiB"), workersMemMiB: med("workersMemMiB"), treeCpu: med("treeCpu"), labCpu: med("labCpu"), gpuUtilizationPct: med("gpuUtilizationPct"),
      fullscreenFps: med("fullscreenFps"), stampMissPct: med("stampMissPct"), res,
      streamFailures: runs.filter((m) => m.streamFailed).length, tilesMissing: runs.reduce((a, m) => a + (m.tilesMissing || 0), 0),
    });
  }
  return rows.sort((a, b) => a.load - b.load);
}

function check(id, title, state, value, limit, detail = "") {
  return { id, title, state, value, limit, detail };
}

function worstState(states) {
  for (const s of ["FAIL", "PARTIAL", "BLOCKED", "PASS"]) if (states.includes(s)) return s;
  if (states.includes("UNSUPPORTED")) return "UNSUPPORTED";
  return "NOT TESTED";
}

// Configurations each planned step measures. A planned configuration without any record
// leaves its check incomplete (PARTIAL), never silently out of the evaluation.
export const EXPECTED_CONFIGS = {
  quick: ["1x720p25", "2x720p25", "4x720p25", "1x1080p25", "4x1080p25"],
  matrix: ["1x720p25", "4x720p25", "4x1080p25", "2x720p25", "1x1080p25", "2x1080p25", "1x720p30", "4x720p15", "2x1080p30"],
};

// The MJPEG step's scenarios (bench/run.mjs suiteMjpeg).
const EXPECTED_MJPEG = ["mjpeg-1x720p25", "mjpeg-4x720p15"];
// PASS becomes PARTIAL when something planned was not measured.
const covered1 = (state, missing) => (missing && state === "PASS" ? "PARTIAL" : state);

// Screen locks are reported only on macOS and Windows (Electron powerMonitor 'lock-screen').
const LOCK_EVENTS = new Set(["darwin", "win32"]);

export function evaluate(records, { platform, arch, cpuModel = "", profile = "quick", telemetry = null, powerEvents = [], monitoring = null, plannedSteps = null } = {}) {
  const checks = [];
  const capacity = capacityGroups(records);
  const planned = new Set((plannedSteps || []).flatMap((id) => EXPECTED_CONFIGS[id] || []));
  const measured = new Set(capacity.map((c) => c.key));
  const notMeasured = [...planned].filter((k) => !measured.has(k));
  // Delivery, smoothness and latency: worst state over the measured configurations, and at
  // best PARTIAL when a planned configuration was not measured at all.
  const covered = (state) => (notMeasured.length && (state === "PASS" || state === "NOT TESTED") ? "PARTIAL" : state);
  const missingNote = notMeasured.length ? `Not measured: ${notMeasured.map((k) => k.replace("x", " × ")).join(", ")}.` : "";
  const failedNote = (() => {
    const f = capacity.filter((c) => c.streamFailures || c.tilesMissing);
    return f.length ? `No video: ${f.map((c) => `${c.cams} × ${c.preset} (${c.streamFailures ? `${c.streamFailures} run${c.streamFailures > 1 ? "s" : ""} never streamed` : ""}${c.streamFailures && c.tilesMissing ? ", " : ""}${c.tilesMissing ? `${c.tilesMissing} camera${c.tilesMissing > 1 ? "s" : ""} without a tile report` : ""})`).join("; ")}.` : "";
  })();
  const by = (prefix) => records.filter((r) => r.name?.startsWith(prefix));

  const perConfig = (key) => capacity.map((c) => `${c.cams} × ${c.preset}: ${c[key]}`).join("; ");
  checks.push(check("delivery", "Delivered frames ≥ 95% of the source rate", covered(worstState(capacity.map((c) => c.delivery))), capacity.length ? `${Math.min(...capacity.map((c) => c.deliveredRatio ?? 1)) * 100 | 0}% lowest` : null, "≥ 95%", [perConfig("delivery"), failedNote, missingNote].filter(Boolean).join(" ")));
  const worstInterval = capacity.length ? capacity.reduce((a, c) => ((c.intervalP95 ?? 0) / c.intervalLimit > (a.intervalP95 ?? 0) / a.intervalLimit ? c : a)) : null;
  checks.push(check("interval", "Frame interval p95 ≤ 1.5 × the frame period", covered(worstState(capacity.map((c) => c.interval))), worstInterval ? `${worstInterval.intervalP95} ms at ${worstInterval.cams} × ${worstInterval.preset} (limit ${worstInterval.intervalLimit})` : null, "≤ 1.5 × period", [capacity.map((c) => `${c.cams} × ${c.preset}: ${c.intervalP95} ms (limit ${c.intervalLimit})`).join("; "), missingNote].filter(Boolean).join(" ")));
  checks.push(check("latency", "Source-to-render latency p95 ≤ 500 ms (synthetic, not glass-to-glass)", covered(worstState(capacity.map((c) => c.latency))), capacity.length ? `${Math.max(...capacity.map((c) => c.latencyP95 ?? 0))} ms highest` : null, "≤ 500 ms", [perConfig("latency"), missingNote].filter(Boolean).join(" ")));

  // Lock. A lock timing counts only together with the number of video surfaces left while
  // locked (audit L2): a timing without its surface count is a missing measurement.
  const lockPairs = [
    ...records.filter((r) => r.timing && "lockToHiddenMs" in r.timing).map((r) => ({ ms: r.timing.lockToHiddenMs, surfaces: r.timing.canvasesWhileLocked })),
    ...by("faults").filter((r) => r.lockCycles).map((r) => ({ ms: r.lockCycles.lockToHiddenMax, surfaces: r.lockCycles.canvasesWhileLockedTotal })),
    ...by("quick-recovery").filter((r) => r.lock).map((r) => ({ ms: r.lock.lockToHiddenMs, surfaces: r.lock.canvasesWhileLocked })),
  ];
  const lockComplete = lockPairs.filter((p) => Number.isFinite(p.ms) && Number.isFinite(p.surfaces));
  const lockIncomplete = lockPairs.length - lockComplete.length;
  const lockSlow = lockPairs.some((p) => Number.isFinite(p.ms) && p.ms > LIMITS.lockMs);
  const lockShown = lockComplete.some((p) => p.surfaces > 0);
  const lockMs = lockPairs.map((p) => p.ms).filter(Number.isFinite);
  checks.push(check("lock", "Lock hides video within 100 ms", lockSlow || lockShown ? "FAIL" : !lockComplete.length ? "NOT TESTED" : lockIncomplete ? "PARTIAL" : "PASS",
    lockMs.length ? `${round(Math.max(...lockMs))} ms worst of ${lockMs.length}` : null, "≤ 100 ms",
    [lockShown ? "Video surfaces remained while locked." : lockComplete.length ? `No video surface remained while locked (${lockComplete.length} measured).` : "",
      lockIncomplete ? `${lockIncomplete} lock timing${lockIncomplete > 1 ? "s" : ""} without a surface count: not measured.` : ""].filter(Boolean).join(" ")));

  // Reconnection.
  const rec = [];
  for (const r of by("faults")) rec.push(r.interrupt5s?.recoveryAfterSourceMs, r.interrupt60s?.recoveryAfterSourceMs, r.sourceRestart?.recoveryAfterSourceMs, r.workerKill?.recoveryMs);
  for (const r of by("quick-recovery")) rec.push(r.interrupt5s?.recoveryAfterSourceMs, r.workerKill?.recoveryMs);
  for (const r of by("resilience")) rec.push(...(r.repeated || []).map((x) => x.recoveryAfterSourceMs), r.concurrent?.cam1RecoveryMs, r.concurrent?.cam2RecoveryMs);
  const recTested = rec.filter((v) => v !== undefined);
  const recOk = recTested.filter(Number.isFinite);
  checks.push(check("reconnect", "Video returns within 10 s after the source recovers", !recTested.length ? "NOT TESTED" : recTested.some((v) => v === null) || Math.max(...recOk) > LIMITS.reconnectMs ? "FAIL" : "PASS",
    recOk.length ? `${round(Math.max(...recOk) / 1000, 2)} s worst of ${recTested.length}` : null, "≤ 10 s", recTested.some((v) => v === null) ? "At least one camera did not return within the measurement window" : ""));

  // Crashes and orphans.
  const ends = records.map((r) => r.end).filter(Boolean);
  const survivors = ends.reduce((a, e) => a + (e.survivingProcesses || 0), 0);
  const badExit = ends.filter((e) => e.exit && e.exit.code !== 0 && e.exit.code !== null).length;
  const crashRecovered = by("faults").map((r) => r.rendererCrash?.lockedAfterReload);
  // A suite that stopped with an error has launches without a shutdown record: those launches
  // are unaccounted for, so the check cannot pass on the others alone.
  const suiteErrors = records.filter((r) => r.name?.startsWith("suite-error-")).length;
  checks.push(check("orphans", "No host crash and no process left after quitting", !ends.length ? "NOT TESTED" : survivors || badExit || crashRecovered.includes(false) ? "FAIL" : suiteErrors ? "PARTIAL" : "PASS",
    `${survivors} left over, ${badExit} abnormal exits in ${ends.length} launches`, "0", [crashRecovered.length ? `Forced renderer crash recovered behind the lock: ${crashRecovered.every(Boolean) ? "yes" : "no"}.` : "",
      suiteErrors ? `${suiteErrors} step${suiteErrors > 1 ? "s" : ""} stopped with an error before a clean shutdown was recorded.` : ""].filter(Boolean).join(" ")));
  const shut = ends.map((e) => e.shutdownMs).filter(Number.isFinite);
  checks.push(check("shutdown", "Quitting finishes within 5 s", shut.length ? (Math.max(...shut) > LIMITS.shutdownMs ? "FAIL" : suiteErrors ? "PARTIAL" : "PASS") : "NOT TESTED", shut.length ? `${Math.max(...shut)} ms slowest` : null, "≤ 5 s",
    suiteErrors ? "Launches of the steps that stopped with an error have no shutdown measurement." : ""));

  // Endurance.
  const stab = records.filter((r) => r.name?.startsWith("stability-") && r.windows?.length).sort((a, b) => b.windows.length - a.windows.length)[0] || null;
  const minutes = stab?.windows.length ?? 0;
  const g = stab?.workerGrowth?.growthPct;
  // The definition is unchanged. Windows trims working sets on its own, so a falling
  // working set can hide rising private memory: if the private basis grew more than
  // 5%, a pass by definition is reported as PARTIAL, never as PASS.
  const priv = stab?.diagnostics?.workerPrivateGrowth?.growthPct;
  // Missing worker figures are a missing measurement (NOT TESTED), not an interruption.
  let growthState = !stab ? "NOT TESTED" : !Number.isFinite(g) ? "NOT TESTED" : minutes >= 60 ? (g <= LIMITS.workerGrowthPct ? "PASS" : "FAIL") : "PARTIAL";
  const disagree = growthState === "PASS" && Number.isFinite(priv) && priv > LIMITS.workerGrowthPct;
  if (disagree) growthState = "PARTIAL";
  const d = stab?.diagnostics;
  checks.push(check("worker-growth", "Worker memory growth ≤ 5% over one hour (first 3 against last 3 minutes)", growthState,
    stab && Number.isFinite(g) ? `${g > 0 ? "+" : ""}${g}% over ${minutes} min` : null, "≤ 5% in 60 min",
    [disagree ? `Private memory grew ${priv}% while the acceptance basis (working set on Windows) did not; reported as PARTIAL.` : "",
      d?.workerGrowthAfterWarmup ? `After warm-up (minutes 10–12 against the last 3): ${d.workerGrowthAfterWarmup.growthPct}%.` : "",
      Number.isFinite(priv) ? `Private memory: ${priv}%${d?.workerPrivateGrowthAfterWarmup ? ` (${d.workerPrivateGrowthAfterWarmup.growthPct}% after warm-up)` : ""}.` : "",
      d?.workerHeapGrowth ? `Live heap: ${d.workerHeapGrowth.growthPct}%${d.workerHeapGrowthAfterWarmup ? ` (${d.workerHeapGrowthAfterWarmup.growthPct}% after warm-up)` : ""}.` : "",
      stab && !Number.isFinite(g) ? "Worker memory was not measured in the first or last minutes." : "",
      minutes && minutes < 60 ? "Shorter than one hour." : "", "Diagnostics are reported separately; the target uses the first three minutes."].filter(Boolean).join(" ")));
  // A run cut short has minute windows but no end-of-run diagnostics: judge what was measured,
  // and never PASS it (the rest of the run was not observed).
  // 0 or null (a minute without tile reports in records before this rule) means no video.
  const noVideo = stab ? stab.windows.filter((w) => w.minDeliveredFps === 0 || w.minDeliveredFps === null).length : 0;
  checks.push(check("stalls", "No unrecovered stall longer than 2 s during endurance", !stab ? "NOT TESTED" : noVideo > 0 || stab.diagnostics?.minutesWithoutVideo > 0 ? "FAIL" : stab.diagnostics ? "PASS" : "PARTIAL",
    stab?.diagnostics ? `${stab.diagnostics.stallsOver2s} stalls over 2 s, all recovered: ${stab.diagnostics.minutesWithoutVideo === 0 ? "yes" : "no"}` : stab ? `${noVideo} minutes without video in ${minutes} measured minutes` : null, "0 unrecovered",
    stab && !stab.diagnostics ? "The endurance run ended before its final record; only the measured minutes are judged." : ""));
  const restarts = stab ? Object.values(stab.restarts || {}).reduce((a, b) => a + b, 0) : null;
  const longState = minutes < 1440 ? "NOT TESTED" : !(g <= LIMITS.workerGrowthPct && stab.diagnostics?.minutesWithoutVideo === 0) ? "FAIL" : Number.isFinite(priv) && priv > LIMITS.workerGrowthPct ? "PARTIAL" : "PASS";
  checks.push(check("long-growth", "24-hour run: worker memory growth ≤ 5%, no unrecovered stall", longState,
    minutes >= 1440 ? `${g}% worker, ${stab.treeGrowth?.growthPct}% application, ${restarts} restarts` : null, "≤ 5%"));

  // Memory on the M3.
  const four = capacity.find((c) => c.key === "4x1080p25");
  const isMac = platform === "darwin" && arch === "arm64";
  const isM3 = /M3/.test(cpuModel);
  checks.push(check("m3-memory", "SentriFace Live memory ≤ 600 MiB with four 1080p cameras (Apple M3, physical footprint)",
    !isMac ? "NOT TESTED" : !four ? "NOT TESTED" : four.memoryBasis !== "footprint" ? "BLOCKED" : !isM3 ? "NOT TESTED" : four.treeMemMiB <= LIMITS.m3TreeMiB ? "PASS" : "FAIL",
    four && isMac ? `${four.treeMemMiB} MiB (${four.memoryBasis})` : null, "≤ 600 MiB",
    !isMac ? "Applies to the Apple M3 only." : four && four.memoryBasis !== "footprint" ? "Physical footprint was not available." : isMac && !isM3 ? `This Mac reports ${cpuModel}, not an M3.` : "Activity Monitor's Memory column, summed over every SentriFace Live process."));

  // Codecs.
  // Each variant must either decode or show the guidance. A variant that did neither is a
  // measured failure, and a planned variant without a record leaves the check incomplete:
  // one decoded variant never passes the check for the other (readiness audit R2).
  const codecState = (rs, expected) => {
    if (!rs.length) return { state: expected.length ? "PARTIAL" : "NOT TESTED", value: expected.length ? "not measured" : null };
    const ok = rs.filter((r) => r.decoded && r.grid);
    const failed = rs.filter((r) => !(r.decoded && r.grid) && r.state !== "unsupported");
    const missing = expected.filter((n) => !rs.some((r) => r.name === n));
    const lines = [...ok.map(recordMetrics).map((x) => `${x.name.replace(/^codec-/, "")}: ${x.deliveredFps} fps, p95 ${x.latencyP95} ms`),
      ...rs.filter((r) => !(r.decoded && r.grid)).map((r) => `${r.name.replace(/^codec-/, "")}: ${r.state === "unsupported" ? "not supported, H.264 guidance shown" : `${r.state || "no video"} ${r.reason || ""}`.trim()}`),
      ...missing.map((n) => `${n.replace(/^codec-/, "")}: not measured`)];
    if (failed.length) return { state: "FAIL", value: lines.join("; ") };
    if (!ok.length && !missing.length) return { state: "UNSUPPORTED", value: "This computer cannot decode it; the tile shows H.264 guidance" };
    const good = ok.map(recordMetrics).every((x) => x.deliveredRatio >= LIMITS.deliveredRatio);
    return { state: missing.length || !good ? "PARTIAL" : "PASS", value: lines.join("; ") };
  };
  const codecsPlanned = (plannedSteps || []).includes("codecs");
  const h265 = codecState(records.filter((r) => r.name?.startsWith("codec-h265") && r.engine === "retina"), codecsPlanned ? ["codec-h265-main-retina", "codec-h265-main10-retina"] : []);
  checks.push(check("h265", "H.265 Main and Main 10", h265.state, h265.value, "decodes, or clear guidance"));
  // A planned MJPEG scenario that never streamed is a measured failure, as for H.264 (audit L2).
  const mjAll = by("mjpeg-");
  const mj = mjAll.filter((r) => r.grid).map(recordMetrics);
  const mjFailed = mjAll.filter((r) => !r.grid).length;
  // A planned scenario without any record (the step stopped part-way) leaves the check incomplete.
  const mjMissing = (plannedSteps || []).includes("mjpeg") ? EXPECTED_MJPEG.filter((n) => !mjAll.some((r) => r.name === n)) : [];
  const mjState = !mjAll.length ? (mjMissing.length ? "PARTIAL" : "NOT TESTED") : mjFailed || !mj.length ? "FAIL" : covered1(stateFor(mj.map((m) => m.deliveredRatio), (v) => v >= LIMITS.deliveredRatio), mjMissing.length);
  checks.push(check("mjpeg", "MJPEG (synthetic RFC 2435 fixture)", mjState,
    [mj.map((m) => `${m.cams} × ${m.preset}: ${m.deliveredFps} fps, interval p95 ${m.intervalP95} ms`).join("; "), mjFailed ? `${mjFailed} scenario${mjFailed > 1 ? "s" : ""} never streamed` : "", mjMissing.length ? `not measured: ${mjMissing.map((n) => n.replace(/^mjpeg-/, "")).join(", ")}` : ""].filter(Boolean).join("; ") || null, "≥ 95% delivered"));

  // Hardware decoding evidence, per codec. Decoding under the hardware-only preference
  // is necessary but never sufficient: a PASS needs OS decoder telemetry showing
  // SentriFace Live's own GPU process using the Video Decode engine during that
  // codec's measurement window.
  const hwPlanned = (plannedSteps || []).includes("hardware");
  const hwH264 = hardwareCheck(records, "h264", telemetry, platform, hwPlanned);
  const hwH265 = hardwareCheck(records, "h265", telemetry, platform, hwPlanned);
  checks.push(check("hw-h264", "Hardware H.264 decoding (decoder telemetry)", hwH264.state, hwH264.value, "decode-engine activity during the measurement", hwH264.detail));
  checks.push(check("hw-h265", "Hardware H.265 decoding (decoder telemetry)", hwH265.state, hwH265.value, "decode-engine activity during the measurement", hwH265.detail));

  // Sleep or a screen lock during a test makes the measurements around it unreliable
  // (SentriFace Live hides video when the computer locks).
  // Events come from the console (power events) and from SentriFace Live itself while it
  // measures (sleep, lock, display and graphics changes recorded in each window).
  const recorded = [];
  for (const r of records) {
    for (const w of [r.grid, r.fullscreen, ...(r.windows || [])]) {
      for (const e of w?.hostEvents || []) recorded.push({ kind: e.kind, at: new Date(e.wall).toISOString() });
      for (const k of w?.events || []) if (!w.hostEvents) recorded.push({ kind: k, at: w.at || r.at });
    }
  }
  const breaks = [...(powerEvents || []), ...recorded].filter((e) => e.kind === "suspend" || e.kind === "lock-screen" || e.kind === "suspend-gap");
  const changes = recorded.filter((e) => /^display-|gpu-feature-change|child-process-gone/.test(e.kind));
  const what = (e) => (e.kind === "lock-screen" ? "locked" : "slept");
  // Monitoring coverage (audit L2). No events is a PASS only when something was watching: the
  // console's power monitor, SentriFace Live's own monitor during measurement (records with a
  // hostEvents list) or the whole-computer monitor (sleep gaps). Screen locks are reported on
  // macOS and Windows only. Older sessions without coverage data are NOT TESTED.
  const mon = monitoring || {};
  const appWatched = records.some((r) => [r.grid, r.fullscreen, ...(r.windows || [])].some((w) => Array.isArray(w?.hostEvents)));
  const sources = [mon.console ? "the qualification console" : "", appWatched ? "SentriFace Live during measurement" : "", mon.systemSamples > 0 ? "the whole-computer monitor (sleep only)" : ""].filter(Boolean);
  const sleepWatched = sources.length > 0;
  const lockWatched = (mon.console || appWatched) && LOCK_EVENTS.has(platform);
  const uState = breaks.length ? "BLOCKED" : !sleepWatched ? "NOT TESTED" : !lockWatched ? "NOT TESTED" : "PASS";
  checks.push(check("uninterrupted", "The computer stayed awake and unlocked for the whole test", uState,
    breaks.length ? `${what(breaks[0])} at ${String(breaks[0].at).slice(11, 19)} UTC${breaks.length > 1 ? ` (${breaks.length} interruptions)` : ""}` : !sleepWatched ? "not monitored" : !lockWatched ? "screen locks not monitored" : "no sleep or lock recorded", "none",
    [breaks.length ? "Measurements around the interruption are not reliable. Run the test again with sleep and the screen lock turned off." : "",
      !breaks.length && !sleepWatched ? "No sleep or lock monitoring was active for this test." : "",
      !breaks.length && sleepWatched && !lockWatched ? `Sleep was monitored by ${sources.join(" and ")}; ${LOCK_EVENTS.has(platform) ? "screen locks were not" : "this platform does not report screen locks"}.` : "",
      uState === "PASS" ? `Monitored by ${sources.join(", ")}.` : "",
      changes.length ? `Also recorded: ${[...new Set(changes.map((e) => e.kind))].join(", ")} (for example a remote-desktop connection or a graphics reset); see the timeline.` : ""].filter(Boolean).join(" ")));

  // Overall verdict. A FAIL anywhere fails. Otherwise every mandatory check must be
  // conclusive: missing or inconclusive mandatory evidence can never give a PASS.
  const mandatory = new Set(["delivery", "interval", "latency", "lock", "reconnect", "orphans", "shutdown", "worker-growth", "stalls", "hw-h264", "h265", "uninterrupted"]);
  if (platform === "darwin" && arch === "arm64" && isM3) mandatory.add("m3-memory");
  const conclusive = (c) => c.state === "PASS" || (c.id === "h265" && c.state === "UNSUPPORTED");
  const incomplete = checks.filter((c) => mandatory.has(c.id) && !conclusive(c) && c.state !== "FAIL").map((c) => ({ id: c.id, title: c.title, state: c.state }));
  for (const c of checks) c.mandatory = mandatory.has(c.id);
  const anyTested = checks.some((c) => !["NOT TESTED", "UNSUPPORTED"].includes(c.state));
  const verdict = !anyTested ? "NOT TESTED"
    : checks.some((c) => c.state === "FAIL") ? "FAIL"
      : incomplete.length || checks.some((c) => ["PARTIAL", "BLOCKED"].includes(c.state)) ? "PARTIAL" : "PASS";
  return { verdict, incomplete, checks, capacity, recommended: recommend(capacity, records), causes: causes(capacity, records, checks), unverified: unverifiedList(checks, profile) };
}

// Telemetry instance names look like "pid_1234_luid_..._engtype_VideoDecode".
const instancePid = (name) => { const m = /pid_(\d+)_/i.exec(String(name || "")); return m ? Number(m[1]) : null; };

// The hardware step's runs (bench/run.mjs suiteHardware).
export const EXPECTED_HW = { h264: ["hw-1x1080p25-h264", "hw-4x1080p25-h264"], h265: ["hw-1x720p25-h265"] };

export function hardwareCheck(records, codec, telemetry, platform = null, planned = false) {
  const r0 = hardwareCheckRuns(records, codec, telemetry, platform);
  // A planned hardware-only run without any record leaves the check incomplete (readiness R2b).
  const missing = planned ? EXPECTED_HW[codec].filter((n) => !records.some((r) => r.name === n)) : [];
  if (!missing.length) return r0;
  const note = `Not measured: ${missing.join(", ")}.`;
  if (r0.state === "PASS" || r0.state === "NOT TESTED") return { state: "PARTIAL", value: `inconclusive: ${missing.length} planned hardware-only run${missing.length > 1 ? "s" : ""} not measured`, detail: [r0.state === "PASS" ? r0.detail : "", note].filter(Boolean).join(" ") };
  return { ...r0, detail: [r0.detail, note].filter(Boolean).join(" ") };
}

function hardwareCheckRuns(records, codec, telemetry, platform) {
  const name = codec === "h264" ? "H.264" : "H.265";
  const all = records.filter((r) => r.name?.startsWith("hw-") && (r.codec || "h264") === codec);
  if (!all.length) return { state: "NOT TESTED", value: null, detail: "The hardware-only decoding step was not part of this test." };
  // Only runs launched with the hardware-only preference count as hardware evidence.
  const rs = all.filter((r) => r.diagnostics?.decoderPreference === "prefer-hardware");
  if (!rs.length) return { state: "PARTIAL", value: "inconclusive: not run with the hardware-only preference", detail: `The ${name} decoding runs used the default decoder choice, which may be software.` };
  const decoded = rs.filter((r) => r.ok !== false && r.grid);
  if (!decoded.length) {
    // A run that did not stream is a decoder verdict only if the hardware-only probe in the
    // same run refused that codec. Otherwise (decoder advertised, or probe not recorded) the
    // run failed for another reason and proves nothing about the decoder.
    const probe = rs.map((r) => r.diagnostics?.decoderSupport?.[codec === "h264" ? "h264-high-1080p" : "h265-main"]?.["prefer-hardware"]);
    if (!probe.length || !probe.every((v) => v === false)) {
      return { state: "PARTIAL", value: "inconclusive: the hardware-only run did not stream",
        detail: probe.some((v) => v === true) ? `A hardware ${name} decoder was advertised, but no frames were decoded; the cause is in the run's log.` : `Decoder support was not recorded for that run.` };
    }
    // H.264 is the baseline: no hardware H.264 decoder fails the target. H.265 is conditional.
    return codec === "h264"
      ? { state: "FAIL", value: "no hardware decoder accepted H.264 under the hardware-only preference", detail: "Video would be decoded in software on this computer." }
      : { state: "UNSUPPORTED", value: "no hardware decoder accepted H.265 under the hardware-only preference", detail: "H.265 cameras need their H.264 stream on this computer." };
  }
  const preferOnly = `Frames decoded with the hardware-only preference (${decoded.length} run${decoded.length > 1 ? "s" : ""}); that alone does not prove a hardware decoder was used.`;
  // macOS: decoder user clients opened by SentriFace Live's processes are recorded as an
  // observation for engineering review. Not validated as proof, so never a PASS (D-L32).
  const io = decoded.map((r) => r.grid.ioClients).filter(Boolean);
  const ioNote = io.length ? ` Observation, not proof: ${io.every((x) => x.decoderClasses.length) ? `decoder driver connections (${[...new Set(io.flatMap((x) => x.decoderClasses))].join(", ")}) were open in SentriFace Live's processes during every run` : io.some((x) => x.decoderClasses.length) ? "decoder driver connections were open in SentriFace Live's processes during some runs" : "no decoder driver connection was seen in SentriFace Live's processes"}${(() => { const o = [...new Set(io.flatMap((x) => x.otherDecoderProcesses || []))]; return o.length ? `; other processes held decoder connections at the same time (${o.join(", ")}), not attributed to SentriFace Live` : ""; })()}.` : "";
  if (!telemetry || !telemetry.files) {
    return { state: "PARTIAL", value: "inconclusive: no decoder telemetry", detail: `${preferOnly} No operating-system decoder telemetry was collected${platform === "darwin" ? " (macOS offers no decoder-activity counters without administrator rights)" : ""}.${ioNote}` };
  }
  if (!telemetry.available) return { state: "PARTIAL", value: "inconclusive: decoder telemetry unavailable", detail: `${preferOnly} The GPU Video Decode counters are not available on this computer.` };
  const samples = telemetry.samples || [];
  const perRun = decoded.map((r) => {
    const from = r.grid.window?.from;
    const to = r.grid.window?.to;
    if (!Number.isFinite(from) || !Number.isFinite(to)) return { covered: false };
    const pids = new Set([...(r.grid.gpuPids || []), ...(r.grid.appPids || [])]);
    const inWindow = samples.filter((x) => x.at >= from - 1000 && x.at <= to + 1000);
    if (!inWindow.length) return { covered: false };
    const attributable = inWindow.filter((x) => x.pid !== null);
    const own = attributable.length ? attributable.filter((x) => pids.has(x.pid)) : inWindow;
    const peak = own.reduce((a, x) => Math.max(a, x.value || 0), 0);
    return { covered: true, peak, systemWide: !attributable.length };
  });
  if (perRun.some((x) => !x.covered)) return { state: "PARTIAL", value: "inconclusive: telemetry did not cover the measurement", detail: `${preferOnly} Decoder telemetry has no samples for at least one ${name} measurement window.` };
  const peak = Math.max(...perRun.map((x) => x.peak));
  const systemWide = perRun.some((x) => x.systemWide);
  // A hardware-only run of the same codec that did not stream is unexplained: the runs that
  // decoded cannot pass the check for it (readiness follow-up R2b, same rule as the H.265 variants).
  const notStreamed = rs.length - decoded.length;
  if (perRun.every((x) => x.peak > 0) && notStreamed) {
    return { state: "PARTIAL", value: `inconclusive: ${notStreamed} hardware-only ${name} run${notStreamed > 1 ? "s" : ""} did not stream`, detail: `The Video Decode engine was active during the ${decoded.length} run${decoded.length > 1 ? "s" : ""} that decoded, but ${notStreamed} of ${rs.length} hardware-only ${name} runs showed no video; the cause is in the run's log.` };
  }
  if (perRun.every((x) => x.peak > 0)) {
    return { state: "PASS", value: `Video Decode engine active, peak ${peak}%`, detail: `During every hardware-only ${name} measurement the GPU Video Decode engine was busy${systemWide ? " (counters without process ids: system-wide)" : " in SentriFace Live's own processes"}.` };
  }
  return { state: "PARTIAL", value: "inconclusive: decode engine idle", detail: `${preferOnly} The GPU Video Decode engine showed no activity${systemWide ? "" : " for SentriFace Live's processes"} during at least one ${name} measurement.` };
}

export function recommend(capacity, records) {
  if (!capacity.length) return "No playback configuration was measured.";
  const passing = capacity.filter((c) => c.overall === "PASS");
  const failing = capacity.filter((c) => c.overall !== "PASS");
  if (!passing.length) return `No measured configuration met every playback target. The lightest tested was ${capacity[0].cams} × ${capacity[0].preset}.`;
  const best = (pred) => passing.filter(pred).sort((a, b) => b.cams - a.cams || b.load - a.load)[0];
  const at1080 = best((c) => c.preset.startsWith("1080"));
  const at720 = best((c) => c.preset.startsWith("720"));
  const parts = [];
  if (at1080) parts.push(`up to ${at1080.cams} camera${at1080.cams > 1 ? "s" : ""} at 1080p`);
  if (at720 && (!at1080 || at720.cams > at1080.cams)) parts.push(`up to ${at720.cams} camera${at720.cams > 1 ? "s" : ""} at 720p`);
  let text = `Of the configurations tested on this computer, ${parts.join(" and ")} met every playback target.`;
  if (failing.length) text += ` Not met: ${failing.map((c) => `${c.cams} × ${c.preset} (${[c.delivery !== "PASS" ? `delivery ${Math.round((c.deliveredRatio ?? 0) * 100)}%` : null, c.interval !== "PASS" ? `smoothness ${c.intervalP95} ms` : null, c.latency !== "PASS" ? `latency ${c.latencyP95} ms` : null].filter(Boolean).join(", ")})`).join("; ")}.`;
  const sub = records.filter((r) => r.name?.startsWith("substream-") && r.grid).map(recordMetrics);
  if (sub.length && failing.some((c) => c.cams === 4 && c.preset.startsWith("1080")) && sub.every((m) => m.deliveredRatio >= LIMITS.deliveredRatio)) {
    text += " With camera substreams (640 × 360 in the grid, the 1080p main stream when full screen), four cameras played without dropped frames; use substreams for four 1080p cameras on this computer.";
  }
  return text;
}

export function causes(capacity, records, checks) {
  const out = [];
  for (const c of capacity.filter((x) => x.overall !== "PASS")) {
    const why = [];
    if (c.delivery !== "PASS" && (c.labCpu ?? 0) > 100) why.push(`the synthetic laboratory itself used ${Math.round(c.labCpu)}% CPU (about ${Math.round(c.labCpu / 100)} cores) to encode the test streams on the same computer; compare with the pre-encoded fixture result`);
    if (c.delivery !== "PASS" && (c.treeCpu ?? 0) > 60) why.push(`SentriFace Live used ${Math.round(c.treeCpu)}% CPU, which suggests software decoding`);
    if (c.delivery === "PASS" && c.interval !== "PASS") why.push("frames arrived but were painted unevenly (frame pacing); see the pacing comparison");
    if (c.latency !== "PASS" && c.delivery !== "PASS") why.push("decoding could not keep up, so frames queued before painting");
    if ((c.stampMissPct ?? 0) > 20) why.push(`${c.stampMissPct}% of frames could not be measured (stamp unreadable); latency is based on the rest`);
    out.push({ config: `${c.cams} × ${c.preset}`, causes: why.length ? why : ["no specific cause identified from the measurements"] });
  }
  for (const k of checks.filter((x) => x.state === "FAIL" && !["delivery", "interval", "latency"].includes(x.id))) {
    out.push({ config: k.title, causes: [k.detail || "see the measurement"] });
  }
  return out;
}

function unverifiedList(checks, profile) {
  const out = checks.filter((c) => c.state === "NOT TESTED").map((c) => c.title);
  out.push("Physical cameras, RTSP and ONVIF interoperability, USB capture devices and glass-to-glass latency (synthetic streams only)");
  if (profile !== "day") out.push("24-hour endurance (run the extended test)");
  return [...new Set(out)];
}
