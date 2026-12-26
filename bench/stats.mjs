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
      const cur = byCam.get(t.cameraId) || { first: t, firstAt: r.at, last: t, lastAt: r.at, latency: [], workerToPaint: [], intervals: [] };
      cur.last = t;
      cur.lastAt = r.at;
      cur.latency.push(...t.latency);
      cur.workerToPaint.push(...t.workerToPaint);
      cur.intervals.push(...t.intervals);
      byCam.set(t.cameraId, cur);
    }
  }
  const out = {};
  for (const [id, c] of byCam) {
    // Rate over the time actually spanned by the first and last report of the window.
    const spanS = Math.max(0.001, (c.lastAt - c.firstAt) / 1000);
    const presented = c.last.presented - c.first.presented;
    const gaps = c.last.gaps - c.first.gaps;
    const delivered = presented / spanS;
    out[id] = {
      codec: c.last.codec, engine: c.last.engine, painter: c.last.painter, requestedPainter: c.last.requestedPainter ?? null, size: c.last.size,
      deliveredFps: round(delivered), sourceFps, windowSeconds: round(spanS), deliveredRatio: round(delivered / sourceFps, 3),
      droppedPct: round((100 * gaps) / Math.max(1, presented + gaps), 2), gaps, duplicates: c.last.duplicates - c.first.duplicates,
      received: c.last.received - c.first.received, decodeErrors: c.last.decodeErrors, droppedQueue: c.last.droppedQueue - c.first.droppedQueue, stampMisses: c.last.stampMisses - c.first.stampMisses,
      latencyP50: pct(c.latency, 50), latencyP95: pct(c.latency, 95), latencyP99: pct(c.latency, 99), latencySamples: c.latency.length,
      workerToPaintP50: pct(c.workerToPaint, 50), workerToPaintP95: pct(c.workerToPaint, 95),
      intervalP50: pct(c.intervals, 50), intervalP95: pct(c.intervals, 95), intervalTargetMs: round(1000 / sourceFps),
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
  for (const s of samples) {
    let cpu = 0;
    let mem = 0;
    for (const m of s.metrics) {
      const key = m.type === 'Utility' && m.name ? `Utility:${m.name}` : m.type;
      types[key] ??= { cpu: [], mem: [] };
      types[key].cpu.push(m.cpu);
      const kib = m.pssKiB ?? m.privateKiB ?? m.workingSetKiB;
      types[key].mem.push(kib / 1024);
      cpu += m.cpu;
      mem += kib / 1024;
    }
    let wcpu = 0;
    let wmem = 0;
    const ws = Object.values(s.workers || {});
    for (const w of ws) { wcpu += w.cpu; wmem += (w.pssKiB != null ? w.pssKiB * 1024 : w.memory) / 1048576; }
    // On Windows worker figures arrive in the background; a sample taken before
    // the first answer has none and would understate the mean.
    if (!ws.length && s.workerPids && Object.values(s.workerPids).some(Boolean)) continue;
    workers.cpu.push(wcpu);
    workers.mem.push(wmem);
    tree.cpu.push(cpu + wcpu);
    tree.mem.push(mem + wmem);
  }
  const summary = (v) => ({ cpuMean: mean(v.cpu), cpuP95: pct(v.cpu, 95), memMeanMiB: mean(v.mem), memPeakMiB: v.mem.length ? round(Math.max(...v.mem)) : null });
  const lab = { cpu: labSamples.map((s) => s.cpu), mem: labSamples.map((s) => s.mem) };
  return {
    byType: Object.fromEntries(Object.entries(types).map(([k, v]) => [k, summary(v)])),
    workers: summary(workers),
    appTree: summary(tree),
    memoryBasis: samples[0]?.memoryBasis ?? null,
    lab: labSamples.length ? summary(lab) : null,
  };
}
