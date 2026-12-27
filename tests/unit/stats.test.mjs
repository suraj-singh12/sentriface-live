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

// Minute-level delivery above the source rate (owner M3 one-hour report, hosted
// quick runs at 25.6 fps): the window starts with a backlog that is then shown
// faster than real time. The source counter shows it; no extra frames exist.
test("above-source delivery is identified as catch-up from the source frame counter", () => {
  const t = (presented, sourceFrame) => ({ ...tile(presented), sourceFrame });
  // 9 s window; 5 late frames from before the window are shown inside it.
  const reports = Array.from({ length: 10 }, (_, i) => ({ at: 1000 * i, mono: 1000 * i, tiles: [t(i === 0 ? 0 : 25 * i + 5, i === 0 ? 100 : 100 + 25 * i + 5)] }));
  const s = summariseTiles(reports, 9, 25).cam1;
  assert.ok(s.deliveredFps > 25, "the presentation rate really is above 25 in this window");
  assert.equal(s.catchUpFrames, 5);
  assert.equal(s.shownOfSource, 1, "every source frame in the window was shown once");
});

test("rates use monotonic renderer time, so a wall-clock jump does not change them", () => {
  // Wall clock stepped back 2 s in the middle (time sync); monotonic time is steady.
  const reports = Array.from({ length: 11 }, (_, i) => ({ at: 1000 * i - (i >= 5 ? 2000 : 0), mono: 50_000 + 1000 * i, tiles: [tile(25 * i)] }));
  const s = summariseTiles(reports, 10, 25).cam1;
  assert.equal(s.clock, "monotonic");
  assert.equal(s.deliveredFps, 25);
  // A renderer reload restarts monotonic time: fall back to wall time, never a negative span.
  const reload = [{ at: 0, mono: 9000, tiles: [tile(0)] }, { at: 1000, mono: 10_000, tiles: [tile(25)] }, { at: 2000, mono: 5, tiles: [tile(50)] }];
  const r = summariseTiles(reload, 2, 25).cam1;
  assert.equal(r.clock, "wall");
  assert.equal(r.deliveredFps, 25);
});

test("endurance minutes that miss a target are explained only by what was measured", async () => {
  const { minuteDiagnostics } = await import("../../bench/stats.mjs");
  const ok = { minDeliveredFps: 25, deliveredFpsMean: 25, intervalP95Max: 45, minShownOfSource: 1, generatorFpsMin: 25, catchUpFrames: 0, events: [] };
  const w = [
    { minute: 1, ...ok },
    { minute: 2, ...ok, minDeliveredFps: 20, intervalP95Max: 90, minShownOfSource: 1 },            // late, then shown in a burst
    { minute: 3, ...ok, deliveredFpsMean: 25.2, catchUpFrames: 12 },                                // the burst
    { minute: 4, ...ok, minDeliveredFps: 18, minShownOfSource: 0.7 },                               // real loss
    { minute: 5, ...ok, minDeliveredFps: 19, generatorFpsMin: 21 },                                 // the lab fell behind
    { minute: 6, ...ok, minDeliveredFps: 0, events: ["lock-screen"] },                              // interrupted
    { minute: 7, ...ok, intervalP95Max: 80, minShownOfSource: null },                               // nothing to explain it
  ];
  const d = minuteDiagnostics(w, 25);
  assert.deepEqual(d.belowMinimumCauses, { late: 1, loss: 1, "source-behind": 1, interrupted: 1 });
  assert.deepEqual(d.intervalOverCauses, { late: 1, unexplained: 1 });
  assert.deepEqual(d.aboveSourceMinutes, [{ minute: 3, cause: "catch-up" }]);
});
