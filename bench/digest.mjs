#!/usr/bin/env node
// Print a compact digest of a bench output directory (for engineers and the report).
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "summary.json").sort();
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  if (!d.ok) { console.log(`${d.name}: NOT OK ${d.error || ""} ${JSON.stringify(d.stream || d.state || "").slice(0, 200)}`); continue; }
  if (d.grid) {
    const t = Object.values(d.grid.tiles);
    const p = d.grid.processes;
    const agg = (k, fn = Math.max) => t.length ? fn(...t.map((x) => x[k] ?? 0)) : null;
    console.log([
      d.name,
      `fps ${agg("deliveredFps", Math.min)}/${t[0]?.sourceFps}`, `drop% ${agg("droppedPct")}`, `lat p50 ${agg("latencyP50")} p95 ${agg("latencyP95")}`,
      `int p95 ${agg("intervalP95")}`, `w2p p95 ${agg("workerToPaintP95")}`, `tree cpu ${p.appTree.cpuMean}% mem ${p.appTree.memMeanMiB}MiB peak ${p.appTree.memPeakMiB}`,
      `workers cpu ${p.workers.cpuMean}% mem ${p.workers.memMeanMiB}`, `tab ${p.byType.Tab?.cpuMean}%/${p.byType.Tab?.memMeanMiB}`, `gpu ${p.byType.GPU?.cpuMean}%/${p.byType.GPU?.memMeanMiB}`,
      `lab cpu ${p.lab?.cpuMean}%`, `first ${JSON.stringify(d.stream?.sessionToFirstFrameMs)}`,
      d.fullscreen ? `fs enter ${Math.round(d.fullscreen.enterMs)} fps ${Math.min(...Object.values(d.fullscreen.tiles).map((x) => x.deliveredFps))} lat95 ${Math.max(...Object.values(d.fullscreen.tiles).map((x) => x.latencyP95))}` : "",
      d.timing ? `lock ${d.timing.lockToHiddenMs} unlock ${d.timing.unlockToVideoMs} layout ${d.timing.layoutToOneMs}/${d.timing.layoutBackMs}` : "",
      d.end ? `shutdown ${d.end.shutdownMs} surv ${d.end.survivingProcesses}` : "",
      d.startup ? `ready ${d.startup.readyToShowMs}` : "",
    ].filter(Boolean).join(" | "));
  } else {
    console.log(`${d.name}: ${JSON.stringify(d).slice(0, 900)}`);
  }
}
