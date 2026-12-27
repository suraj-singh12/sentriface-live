// Summary statistics for bench samples.
export function pct(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return round(sorted[i]);
}
export function mean(values) {
  return values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : null;
}
export function round(v, d = 1) {
  return v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d;
}
export function median(values) { return pct(values, 50); }

// Merge per-second tile reports from one collect window into per-camera results.
export function summariseTiles(reports, seconds, sourceFps) {
  const byCam = new Map();
  for (const r of reports) {
    for (const t of r.tiles || []) {
      // Monotonic renderer time when present (the wall clock can be adjusted mid-run);
      // a renderer reload restarts it, so a backwards step falls back to wall time.
      const cur = byCam.get(t.cameraId) || { first: t, firstAt: r.at, firstMono: r.mono ?? null, last: t, lastAt: r.at, lastMono: r.mono ?? null, latency: [], workerToPaint: [], intervals: [] };
      if (cur.firstMono !== null && (r.mono == null || r.mono < cur.lastMono)) cur.firstMono = null;
      cur.last = t;
      cur.lastAt = r.at;
      cur.lastMono = r.mono ?? null;
      cur.latency.push(...t.latency);
      cur.workerToPaint.push(...t.workerToPaint);
      cur.intervals.push(...t.intervals);
      byCam.set(t.cameraId, cur);
    }
  }
  const out = {};
  for (const [id, c] of byCam) {
    // Rate over the time actually spanned by the first and last report of the window.
    const monotonic = c.firstMono !== null && c.lastMono !== null;
    const spanS = Math.max(0.001, (monotonic ? c.lastMono - c.firstMono : c.lastAt - c.firstAt) / 1000);
    const presented = c.last.presented - c.first.presented;
    const gaps = c.last.gaps - c.first.gaps;
    const delivered = presented / spanS;
    // How far the source's own frame counter advanced on screen during the window.
    // Above the source rate means the window started behind and caught up (a backlog
    // shown faster than real time), not that more frames existed than were sent.
    const advance = c.first.sourceFrame != null && c.last.sourceFrame != null ? c.last.sourceFrame - c.first.sourceFrame : null;
    const sourceAdvance = advance !== null && advance >= 0 && advance < 10_000_000 ? advance : null;
    out[id] = {
      codec: c.last.codec, engine: c.last.engine, painter: c.last.painter, requestedPainter: c.last.requestedPainter ?? null, size: c.last.size,
      deliveredFps: round(delivered), sourceFps, windowSeconds: round(spanS), deliveredRatio: round(delivered / sourceFps, 3), clock: monotonic ? "monotonic" : "wall",
      sourceAdvanceFps: sourceAdvance === null ? null : round(sourceAdvance / spanS, 2), shownOfSource: sourceAdvance ? round(Math.min(presented, sourceAdvance) / sourceAdvance, 3) : null,
      catchUpFrames: sourceAdvance === null ? null : Math.max(0, Math.round(sourceAdvance - sourceFps * spanS)),
      droppedPct: round((100 * gaps) / Math.max(1, presented + gaps), 2), gaps, duplicates: c.last.duplicates - c.first.duplicates,
      received: c.last.received - c.first.received, decodeErrors: c.last.decodeErrors, droppedQueue: c.last.droppedQueue - c.first.droppedQueue, stampMisses: c.last.stampMisses - c.first.stampMisses,
      latencyP50: pct(c.latency, 50), latencyP95: pct(c.latency, 95), latencyP99: pct(c.latency, 99), latencySamples: c.latency.length,
      workerToPaintP50: pct(c.workerToPaint, 50), workerToPaintP95: pct(c.workerToPaint, 95),
      intervalP50: pct(c.intervals, 50), intervalP95: pct(c.intervals, 95), intervalP99: pct(c.intervals, 99), intervalTargetMs: round(1000 / sourceFps),
      intervalMax: c.intervals.length ? round(Math.max(...c.intervals)) : null, stallsOver2s: c.intervals.filter((v) => v > 2000).length,
      stampMissPct: round((100 * (c.last.stampMisses - c.first.stampMisses)) / Math.max(1, presented), 1), superseded: (c.last.superseded ?? 0) - (c.first.superseded ?? 0),
      presentation: c.last.presentation ?? null, stampPaths: c.last.stampPaths ?? null, missReasons: c.last.missReasons ?? null, frameInfo: c.last.frameInfo ?? null,
      maxOpenFrames: c.last.maxOpenFrames,
    };
  }
  return out;
}

// Per process type CPU (percent of one core) and memory (MiB) from Electron and worker samples.
export function summariseProcesses(samples, labSamples = []) {
  const types = {};
  const tree = { cpu: [], mem: [] };
  const workers = { cpu: [], mem: [] };
  const workersPrivate = [];
  const workersHeap = [];
  const treeWorkingSet = [];
  const gpuUtil = [];
  for (const s of samples) {
    if (Number.isFinite(s.gpu?.deviceUtilization)) gpuUtil.push(s.gpu.deviceUtilization);
    let cpu = 0;
    let mem = 0;
    let wsTotal = 0;
    for (const m of s.metrics) {
      const key = m.type === 'Utility' && m.name ? `Utility:${m.name}` : m.type;
      types[key] ??= { cpu: [], mem: [] };
      types[key].cpu.push(m.cpu);
      const kib = m.pssKiB ?? m.footprintKiB ?? m.privateKiB ?? m.workingSetKiB;
      wsTotal += m.workingSetKiB / 1024;
      types[key].mem.push(kib / 1024);
      cpu += m.cpu;
      mem += kib / 1024;
    }
    let wcpu = 0;
    let wmem = 0;
    const ws = Object.values(s.workers || {});
    // Worker memory keeps its acceptance basis (unchanged since SL-A01a). The tree total
    // on the macOS footprint basis counts the workers' own physical footprint instead,
    // so the 600 MiB M3 figure is one basis throughout (before: footprint plus resident).
    const footprint = s.memoryBasis === 'footprint';
    let wTree = 0;
    for (const w of ws) {
      wcpu += w.cpu;
      const own = (w.pssKiB != null ? w.pssKiB * 1024 : w.memory) / 1048576;
      wmem += own;
      wTree += footprint && w.privateBytes != null ? w.privateBytes / 1048576 : own;
    }
    // On Windows worker figures arrive in the background; a sample taken before
    // the first answer has none and would understate the mean.
    if (!ws.length && s.workerPids && Object.values(s.workerPids).some(Boolean)) continue;
    workers.cpu.push(wcpu);
    workers.mem.push(wmem);
    tree.cpu.push(cpu + wcpu);
    tree.mem.push(mem + wTree);
    // Diagnostics: worker private memory and live heap (self-reported), and the tree's working set.
    const priv = ws.filter((w) => w.privateBytes != null);
    if (priv.length) workersPrivate.push(priv.reduce((a, w) => a + w.privateBytes, 0) / 1048576);
    const heap = ws.filter((w) => w.heapLive != null);
    if (heap.length) workersHeap.push(heap.reduce((a, w) => a + w.heapLive, 0) / 1048576);
    treeWorkingSet.push(wsTotal + wmem);
  }
  const summary = (v) => ({ cpuMean: mean(v.cpu), cpuP95: pct(v.cpu, 95), memMeanMiB: mean(v.mem), memPeakMiB: v.mem.length ? round(Math.max(...v.mem)) : null });
  const lab = { cpu: labSamples.map((s) => s.cpu), mem: labSamples.map((s) => s.mem) };
  return {
    byType: Object.fromEntries(Object.entries(types).map(([k, v]) => [k, summary(v)])),
    workers: summary(workers),
    appTree: summary(tree),
    memoryBasis: samples[0]?.memoryBasis ?? null,
    workersPrivateMiB: workersPrivate.length ? round(mean(workersPrivate)) : null,
    workersHeapLiveMiB: workersHeap.length ? round(mean(workersHeap), 3) : null,
    appTreeWorkingSetMiB: treeWorkingSet.length ? round(mean(treeWorkingSet)) : null,
    gpuUtilizationPct: gpuUtil.length ? round(mean(gpuUtil)) : null,
    lab: labSamples.length ? summary(lab) : null,
  };
}

// Classify the minutes of an endurance run that missed or exceeded a target, from
// what was measured in the same minute. Labels are explanations supported by the
// data, never a verdict: the acceptance figures are computed elsewhere, unchanged.
//   interrupted  sleep, lock, display or graphics event inside the minute
//   source-behind the synthetic laboratory itself produced < 95% of its frames
//   loss         < 95% of the source frames reached the screen
//   late         the frames all arrived, but later than real time (shown in a burst)
//   catch-up     above the source rate because a backlog was shown (source counter)
export function minuteDiagnostics(windows, fps) {
  const minFps = 0.95 * fps;
  const intervalLimit = (1.5 * 1000) / fps;
  const classify = (w) => {
    if ((w.events || []).some((e) => /suspend|lock|display|gpu|child-process-gone|battery/.test(e))) return "interrupted";
    if (w.generatorFpsMin != null && w.generatorFpsMin < minFps) return "source-behind";
    if (w.minShownOfSource != null && w.minShownOfSource < 0.95) return "loss";
    if (w.minShownOfSource != null) return "late";
    return "unexplained";
  };
  const pick = (test) => windows.filter(test).map((w) => ({ minute: w.minute, cause: classify(w) }));
  const count = (list) => list.reduce((a, x) => ({ ...a, [x.cause]: (a[x.cause] || 0) + 1 }), {});
  const below = pick((w) => w.minDeliveredFps != null && w.minDeliveredFps < minFps);
  const interval = pick((w) => w.intervalP95Max != null && w.intervalP95Max > intervalLimit);
  const above = windows.filter((w) => w.deliveredFpsMean != null && w.deliveredFpsMean > fps * 1.005)
    .map((w) => ({ minute: w.minute, cause: w.catchUpFrames > 0 ? "catch-up" : w.catchUpFrames === 0 ? "unexplained" : "not measured" }));
  return { belowMinimumMinutes: below, belowMinimumCauses: count(below), intervalOverMinutes: interval, intervalOverCauses: count(interval), aboveSourceMinutes: above, aboveSourceCauses: count(above) };
}
