#!/usr/bin/env node
// Aggregate bench output directories into one evidence summary (summary-all.json)
// with medians across repetitions and PASS/FAIL/PARTIAL/NOT EXECUTED per target.
//   node bench/aggregate.mjs OUT.json DIR [DIR ...]
import fs from "node:fs";
import path from "node:path";
import { median, round } from "./stats.mjs";

const [outFile, ...dirs] = process.argv.slice(2);
const records = [];
for (const dir of dirs) {
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json") && !x.startsWith("summary"))) {
    let record;
    try { record = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { continue; }
    // Only scenario records: other JSON (telemetry, earlier summaries) is skipped.
    if (!record || typeof record.name !== "string" || !record.environment) continue;
    records.push({ dir: path.basename(dir), ...record });
  }
}
const byName = (prefix) => records.filter((r) => r.name.startsWith(prefix) && r.ok && r.grid);
const tilesOf = (r) => Object.values(r.grid.tiles);
const worst = (r, k, fn = Math.max) => fn(...tilesOf(r).map((t) => t[k] ?? 0));

function configSummary(group) {
  if (!group.length) return null;
  const v = (fn) => median(group.map(fn));
  return {
    reps: group.length, engine: group[0].engine, cams: group[0].cams, preset: group[0].preset, codec: tilesOf(group[0])[0]?.codec,
    deliveredFpsMin: v((r) => worst(r, "deliveredFps", Math.min)), sourceFps: tilesOf(group[0])[0]?.sourceFps,
    deliveredRatioMin: v((r) => worst(r, "deliveredRatio", Math.min)), droppedPctMax: v((r) => worst(r, "droppedPct")),
    latencyP50: v((r) => worst(r, "latencyP50")), latencyP95: v((r) => worst(r, "latencyP95")), latencyP95Worst: round(Math.max(...group.map((r) => worst(r, "latencyP95")))),
    intervalP95: v((r) => worst(r, "intervalP95")), intervalTargetMs: tilesOf(group[0])[0]?.intervalTargetMs,
    workerToPaintP95: v((r) => worst(r, "workerToPaintP95")),
    treeCpu: v((r) => r.grid.processes.appTree.cpuMean), treeMemMiB: v((r) => r.grid.processes.appTree.memMeanMiB), treePeakMiB: round(Math.max(...group.map((r) => r.grid.processes.appTree.memPeakMiB))),
    rendererCpu: v((r) => r.grid.processes.byType.Tab?.cpuMean ?? 0), rendererMemMiB: v((r) => r.grid.processes.byType.Tab?.memMeanMiB ?? 0),
    gpuCpu: v((r) => r.grid.processes.byType.GPU?.cpuMean ?? 0), browserCpu: v((r) => r.grid.processes.byType.Browser?.cpuMean ?? 0),
    workersCpu: v((r) => r.grid.processes.workers.cpuMean), workersMemMiB: v((r) => r.grid.processes.workers.memMeanMiB),
    labCpu: v((r) => r.grid.processes.lab?.cpuMean ?? 0), memoryBasis: group[0].grid.processes.memoryBasis,
    firstFrameMs: v((r) => Math.max(...Object.values(r.stream?.sessionToFirstFrameMs || { x: 0 }))),
    readyToShowMs: v((r) => r.startup.readyToShowMs), rendererReadyMs: v((r) => r.startup.rendererReadyMs),
    lockToHiddenMs: v((r) => r.timing?.lockToHiddenMs ?? null), unlockToVideoMs: v((r) => r.timing?.unlockToVideoMs ?? null),
    layoutMs: v((r) => Math.max(r.timing?.layoutToOneMs ?? 0, r.timing?.layoutBackMs ?? 0)), fullscreenEnterMs: v((r) => r.fullscreen?.enterMs ?? null),
    fullscreenFps: v((r) => (r.fullscreen ? Math.min(...Object.values(r.fullscreen.tiles).map((t) => t.deliveredFps)) : null)),
    shutdownMs: v((r) => r.end.shutdownMs), survivors: Math.max(...group.map((r) => r.end.survivingProcesses)),
    revisions: [...new Set(group.map((r) => r.environment.gitRevision))],
  };
}

const groups = {};
for (const r of records.filter((x) => x.ok && x.grid)) {
  const key = r.name.replace(/-r\d+$/, "");
  (groups[key] ||= []).push(r);
}
const configs = Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, configSummary(g)]));
const faults = records.filter((r) => r.name.startsWith("faults-")).map((r) => ({ dir: r.dir, revision: r.environment.gitRevision, ...r.faults }));
const single = (name) => records.filter((r) => r.name === name);
const codecs = records.filter((r) => r.name.startsWith("codec-")).map((r) => ({ name: r.name, decoded: r.decoded, state: r.state, reason: r.reason }));
const stability = records.filter((r) => r.name.startsWith("stability-")).map((r) => ({ dir: r.dir, name: r.name, minutes: r.minutes, preset: r.preset, windows: r.windows, workerGrowth: r.workerGrowth, treeGrowth: r.treeGrowth, restarts: r.restarts, end: r.end && { shutdownMs: r.end.shutdownMs, survivingProcesses: r.end.survivingProcesses } }));
const environment = records[0]?.environment;
const diagnostics = records.find((r) => r.diagnostics)?.diagnostics;
fs.writeFileSync(outFile, JSON.stringify({ generatedAt: new Date().toISOString(), environment, configs, faults, codecs, stability,
  idle: single("idle-lock-2x720p").map((r) => ({ lockedAfterMs: r.lockedAfterMs, idleLimitSeconds: r.idleLimitSeconds, canvasesWhileLocked: r.canvasesWhileLocked })),
  missingStream: single("missing-stream").map((r) => ({ state: r.state, reason: r.reason, restarts: r.restarts, goodTile: r.goodTile })),
  launchCycles: single("launch-cycles").map((r) => r.runs), diagnostics, recordCount: records.length }, null, 1));
console.log(`wrote ${outFile} from ${records.length} records, ${Object.keys(configs).length} configurations`);
