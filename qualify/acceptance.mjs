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
    deliveredRatio: worst(g, "deliveredRatio", Math.min), deliveredFps: worst(g, "deliveredFps", Math.min), droppedPct: worst(g, "droppedPct"),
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
    if (!r.grid || !/^(quick|matrix)-/.test(r.name)) continue;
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

export function evaluate(records, { platform, arch, cpuModel = "", profile = "quick", telemetry = null } = {}) {
  const checks = [];
  const capacity = capacityGroups(records);
  const by = (prefix) => records.filter((r) => r.name?.startsWith(prefix));

  const perConfig = (key) => capacity.map((c) => `${c.cams} × ${c.preset}: ${c[key]}`).join("; ");
  checks.push(check("delivery", "Delivered frames ≥ 95% of the source rate", worstState(capacity.map((c) => c.delivery)), capacity.length ? `${Math.min(...capacity.map((c) => c.deliveredRatio ?? 1)) * 100 | 0}% lowest` : null, "≥ 95%", perConfig("delivery")));
  const worstInterval = capacity.length ? capacity.reduce((a, c) => ((c.intervalP95 ?? 0) / c.intervalLimit > (a.intervalP95 ?? 0) / a.intervalLimit ? c : a)) : null;
  checks.push(check("interval", "Frame interval p95 ≤ 1.5 × the frame period", worstState(capacity.map((c) => c.interval)), worstInterval ? `${worstInterval.intervalP95} ms at ${worstInterval.cams} × ${worstInterval.preset} (limit ${worstInterval.intervalLimit})` : null, "≤ 1.5 × period", capacity.map((c) => `${c.cams} × ${c.preset}: ${c.intervalP95} ms (limit ${c.intervalLimit})`).join("; ")));
  checks.push(check("latency", "Source-to-render latency p95 ≤ 500 ms (synthetic, not glass-to-glass)", worstState(capacity.map((c) => c.latency)), capacity.length ? `${Math.max(...capacity.map((c) => c.latencyP95 ?? 0))} ms highest` : null, "≤ 500 ms", perConfig("latency")));

  // Lock.
  const lockValues = [...records.map((r) => r.timing?.lockToHiddenMs), ...by("faults").map((r) => r.lockCycles?.lockToHiddenMax), ...by("quick-recovery").map((r) => r.lock?.lockToHiddenMs)].filter(Number.isFinite);
  const canvasesWhileLocked = [...records.map((r) => r.timing?.canvasesWhileLocked), ...by("faults").map((r) => r.lockCycles?.canvasesWhileLockedTotal), ...by("quick-recovery").map((r) => r.lock?.canvasesWhileLocked)].filter(Number.isFinite);
  checks.push(check("lock", "Lock hides video within 100 ms", lockValues.length ? (Math.max(...lockValues) <= LIMITS.lockMs && canvasesWhileLocked.every((c) => c === 0) ? "PASS" : "FAIL") : "NOT TESTED",
    lockValues.length ? `${round(Math.max(...lockValues))} ms worst of ${lockValues.length}` : null, "≤ 100 ms", canvasesWhileLocked.some((c) => c > 0) ? "Video surfaces remained while locked" : "No video surface remained while locked"));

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
  checks.push(check("orphans", "No host crash and no process left after quitting", !ends.length ? "NOT TESTED" : survivors || badExit || crashRecovered.includes(false) ? "FAIL" : "PASS",
    `${survivors} left over, ${badExit} abnormal exits in ${ends.length} launches`, "0", crashRecovered.length ? `Forced renderer crash recovered behind the lock: ${crashRecovered.every(Boolean) ? "yes" : "no"}` : ""));
  const shut = ends.map((e) => e.shutdownMs).filter(Number.isFinite);
  checks.push(check("shutdown", "Quitting finishes within 5 s", shut.length ? (Math.max(...shut) <= LIMITS.shutdownMs ? "PASS" : "FAIL") : "NOT TESTED", shut.length ? `${Math.max(...shut)} ms slowest` : null, "≤ 5 s"));

  // Endurance.
  const stab = records.filter((r) => r.name?.startsWith("stability-") && r.windows?.length).sort((a, b) => b.windows.length - a.windows.length)[0] || null;
  const minutes = stab?.windows.length ?? 0;
  const g = stab?.workerGrowth?.growthPct;
  // The definition is unchanged. Windows trims working sets on its own, so a falling
  // working set can hide rising private memory: if the private basis grew more than
  // 5%, a pass by definition is reported as PARTIAL, never as PASS.
  const priv = stab?.diagnostics?.workerPrivateGrowth?.growthPct;
  let growthState = !stab ? "NOT TESTED" : !Number.isFinite(g) ? "BLOCKED" : minutes >= 60 ? (g <= LIMITS.workerGrowthPct ? "PASS" : "FAIL") : "PARTIAL";
  const disagree = growthState === "PASS" && Number.isFinite(priv) && priv > LIMITS.workerGrowthPct;
  if (disagree) growthState = "PARTIAL";
  const d = stab?.diagnostics;
  checks.push(check("worker-growth", "Worker memory growth ≤ 5% over one hour (first 3 against last 3 minutes)", growthState,
    stab && Number.isFinite(g) ? `${g > 0 ? "+" : ""}${g}% over ${minutes} min` : null, "≤ 5% in 60 min",
    [disagree ? `Private memory grew ${priv}% while the acceptance basis (working set on Windows) did not; reported as PARTIAL.` : "",
      d?.workerGrowthAfterWarmup ? `After warm-up (minutes 10–12 against the last 3): ${d.workerGrowthAfterWarmup.growthPct}%.` : "",
      Number.isFinite(priv) ? `Private memory: ${priv}%${d?.workerPrivateGrowthAfterWarmup ? ` (${d.workerPrivateGrowthAfterWarmup.growthPct}% after warm-up)` : ""}.` : "",
      d?.workerHeapGrowth ? `Live heap: ${d.workerHeapGrowth.growthPct}%${d.workerHeapGrowthAfterWarmup ? ` (${d.workerHeapGrowthAfterWarmup.growthPct}% after warm-up)` : ""}.` : "",
      minutes && minutes < 60 ? "Shorter than one hour." : "", "Diagnostics are reported separately; the target uses the first three minutes."].filter(Boolean).join(" ")));
  checks.push(check("stalls", "No unrecovered stall longer than 2 s during endurance", !stab ? "NOT TESTED" : stab.diagnostics ? (stab.diagnostics.minutesWithoutVideo > 0 ? "FAIL" : "PASS") : "BLOCKED",
    stab?.diagnostics ? `${stab.diagnostics.stallsOver2s} stalls over 2 s, all recovered: ${stab.diagnostics.minutesWithoutVideo === 0 ? "yes" : "no"}` : null, "0 unrecovered"));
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
  const codecState = (rs) => {
    if (!rs.length) return { state: "NOT TESTED", value: null };
    const ok = rs.filter((r) => r.decoded && r.grid);
    if (ok.length) {
      const m = ok.map(recordMetrics);
      const good = m.every((x) => x.deliveredRatio >= LIMITS.deliveredRatio);
      return { state: good ? "PASS" : "PARTIAL", value: m.map((x) => `${x.name.replace(/^codec-/, "")}: ${x.deliveredFps} fps, p95 ${x.latencyP95} ms`).join("; ") };
    }
    const unsupported = rs.every((r) => r.state === "unsupported");
    return { state: unsupported ? "UNSUPPORTED" : "FAIL", value: unsupported ? "This computer cannot decode it; the tile shows H.264 guidance" : rs.map((r) => `${r.name}: ${r.state} ${r.reason || ""}`).join("; ") };
  };
  const h265 = codecState(records.filter((r) => r.name?.startsWith("codec-h265") && r.engine === "retina"));
  checks.push(check("h265", "H.265 Main and Main 10", h265.state, h265.value, "decodes, or clear guidance"));
  const mj = records.filter((r) => r.name?.startsWith("mjpeg-") && r.grid).map(recordMetrics);
  checks.push(check("mjpeg", "MJPEG (synthetic RFC 2435 fixture)", !by("mjpeg-").length ? "NOT TESTED" : !mj.length ? "FAIL" : stateFor(mj.map((m) => m.deliveredRatio), (v) => v >= LIMITS.deliveredRatio),
    mj.map((m) => `${m.cams} × ${m.preset}: ${m.deliveredFps} fps, interval p95 ${m.intervalP95} ms`).join("; ") || null, "≥ 95% delivered"));

  // Hardware decoding evidence.
  const hw = records.filter((r) => r.name?.startsWith("hw-"));
  const hwLine = (codec) => {
    const rs = hw.filter((r) => r.codec === codec);
    if (!rs.length) return { state: "NOT TESTED", evidence: "not tested" };
    const decoded = rs.filter((r) => r.ok !== false && r.grid);
    if (decoded.length) return { state: "PASS", evidence: "frames decoded with the hardware-only preference" };
    return { state: "UNSUPPORTED", evidence: "no hardware decoder accepted this stream" };
  };
  const hw264 = hwLine("h264");
  const hw265 = hwLine("h265");
  const tel = telemetry?.decodeSamples ? `OS decode-engine telemetry: ${telemetry.decodeActive ? `active (peak ${telemetry.decodePeakPct}% utilisation)` : "available but idle"}` : telemetry?.available === false ? "OS decode-engine telemetry not available on this computer" : "OS decode-engine telemetry: not sampled";
  checks.push(check("hw-h264", "Hardware H.264 decoding", hw264.state, hw264.evidence, "evidence beyond advertised support", tel));
  checks.push(check("hw-h265", "Hardware H.265 decoding", hw265.state, hw265.evidence, "evidence beyond advertised support", tel));

  const tested = checks.filter((c) => !["NOT TESTED", "UNSUPPORTED"].includes(c.state));
  const verdict = !tested.length ? "NOT TESTED" : tested.some((c) => c.state === "FAIL") ? "FAIL" : tested.some((c) => ["PARTIAL", "BLOCKED"].includes(c.state)) ? "PARTIAL" : "PASS";
  return { verdict, checks, capacity, recommended: recommend(capacity, records), causes: causes(capacity, records, checks), unverified: unverifiedList(checks, profile) };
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
  if (at720 && (!at1080 || at720.cams > at1080.cams)) parts.push(`up to ${at720.cams} cameras at 720p`);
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
