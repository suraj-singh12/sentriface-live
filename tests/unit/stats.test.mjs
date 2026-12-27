// Regression: delivered frame rate must use the time the reports span, not the
// nominal window. The first harness version divided by the nominal seconds and
// reported 22 of 25 fps with zero gaps (fixed in SL-A01a, see docs/TESTING.md).
import test from "node:test";
import assert from "node:assert/strict";
import { pct, summariseProcesses, summariseTiles } from "../../bench/stats.mjs";

const tile = (presented, gaps = 0) => ({ cameraId: "cam1", presented, gaps, duplicates: 0, decodeErrors: 0, droppedQueue: 0, stampMisses: 0, maxOpenFrames: 1, latency: [50], workerToPaint: [5], intervals: [40] });

test("delivered fps uses the span between the first and last report", () => {
  const reports = Array.from({ length: 8 }, (_, i) => ({ at: 1000 * i, tiles: [tile(25 * i)] }));
  const s = summariseTiles(reports, 8, 25).cam1;
  assert.equal(s.deliveredFps, 25);
  assert.equal(s.deliveredRatio, 1);
  assert.equal(s.windowSeconds, 7);
});

test("drop percentage counts frame-counter gaps against presented frames", () => {
  const s = summariseTiles([{ at: 0, tiles: [tile(0, 0)] }, { at: 1000, tiles: [tile(24, 1)] }], 1, 25).cam1;
  assert.equal(s.gaps, 1);
  assert.equal(s.droppedPct, 4);
});

test("percentiles use the nearest-rank method", () => {
  assert.equal(pct([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.equal(pct([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50), 5);
  assert.equal(pct([], 50), null);
});

// Regression: on Windows worker figures arrive in the background, so the first
// samples of a run can have running workers but no figures yet. Counting them
// as zero understated minute 1 and inflated memory growth (hosted run 81deba5).
test("samples without worker figures do not count as zero worker memory", () => {
  const metric = { pid: 1, type: "Browser", cpu: 1, workingSetKiB: 102400 };
  const withWorkers = { metrics: [metric], workerPids: { cam1: 7 }, workers: { 7: { cpu: 1, memory: 10 * 1048576 } } };
  const pending = { metrics: [metric], workerPids: { cam1: 7 }, workers: {} };
  const p = summariseProcesses([pending, withWorkers, withWorkers]);
  assert.equal(p.workers.memMeanMiB, 10);
  assert.equal(p.appTree.memMeanMiB, 110);
  const none = summariseProcesses([{ metrics: [metric], workerPids: {}, workers: {} }]);
  assert.equal(none.workers.memMeanMiB, 0);
});

// Regression (SL-A01b final audit): on the macOS footprint basis the tree added the
// workers' resident size to the Electron footprints, mixing two bases in the M3 figure.
test("footprint tree totals use the workers' footprint; worker growth keeps its basis", () => {
  const metric = { pid: 1, type: "Browser", cpu: 1, workingSetKiB: 300 * 1024, footprintKiB: 200 * 1024 };
  const sample = { memoryBasis: "footprint", metrics: [metric], workerPids: { cam1: 7 }, workers: { 7: { cpu: 1, memory: 30 * 1048576, privateBytes: 10 * 1048576 } } };
  const p = summariseProcesses([sample]);
  assert.equal(p.appTree.memMeanMiB, 210, "200 MiB footprint + 10 MiB worker footprint");
  assert.equal(p.workers.memMeanMiB, 30, "worker figure unchanged (acceptance basis)");
  const pss = summariseProcesses([{ ...sample, memoryBasis: "pss", metrics: [{ ...metric, footprintKiB: undefined, pssKiB: 200 * 1024 }] }]);
  assert.equal(pss.appTree.memMeanMiB, 230, "other bases unchanged");
});
