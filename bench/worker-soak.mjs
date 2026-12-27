#!/usr/bin/env node
// Worker-only memory soak: N camera workers read synthetic 1080p25 streams with
// no Electron and a host-like reader that consumes every frame. Records, every
// second, each worker's self-reported live heap, queue bytes, private and
// acceptance-basis memory. Separates live-heap growth (a leak) from allocator
// retention and page warm-up.   node bench/worker-soak.mjs --minutes 15 --out file.json
import { spawn } from "node:child_process";
import fs from "node:fs";
import { parseArgs } from "node:util";
import { Lab, sleep } from "../lab/labctl.mjs";
import { FrameParser } from "../app/main/framing.cjs";
import { workerBinary } from "../scripts/paths.mjs";

const { values: o } = parseArgs({ options: { minutes: { type: "string", default: "15" }, cams: { type: "string", default: "4" }, preset: { type: "string", default: "1080p25" }, out: { type: "string" }, restartEvery: { type: "string", default: "0" } } });
const n = Number(o.cams);
const lab = new Lab();
await lab.start();
for (let i = 1; i <= n; i++) { lab.addCamera(`cam${i}`, { preset: o.preset }); lab.startCamera(`cam${i}`); }
for (let i = 1; i <= n; i++) await lab.waitReady(`cam${i}`);
const samples = [];
const workers = [];
function startWorker(i) {
  const w = spawn(workerBinary(), [], { stdio: ["pipe", "pipe", "ignore"] });
  const p = new FrameParser();
  const state = { i, w, frames: 0, last: null };
  w.stdout.on("data", (c) => { for (const m of p.push(c)) { if (m.type === "frame") state.frames += 1; else if (m.type === "stats") state.last = m.value; } });
  w.stdin.write(`${JSON.stringify({ engine: "retina", url: lab.url(`cam${i}`) })}\n`);
  return state;
}
for (let i = 1; i <= n; i++) workers.push(startWorker(i));
const t0 = Date.now();
const end = t0 + Number(o.minutes) * 60_000;
while (Date.now() < end) {
  await sleep(1000);
  const s = { t: Math.round((Date.now() - t0) / 1000), workers: workers.map((w) => ({ frames: w.frames, ...(w.last ? { heapLive: w.last.heapLiveBytes, heapPeak: w.last.heapPeakBytes, queue: w.last.queueBytes, official: w.last.memOfficialBytes, private: w.last.memPrivateBytes, allocations: w.last.allocations } : {}) })) };
  samples.push(s);
  if (s.t % 60 === 0) {
    const sum = (k) => s.workers.reduce((a, w) => a + (w[k] || 0), 0) / 1048576;
    console.log(`minute ${s.t / 60}: heap live ${sum("heapLive").toFixed(3)} MiB (queue ${sum("queue").toFixed(3)}), private ${sum("private").toFixed(2)} MiB, official ${sum("official").toFixed(2)} MiB, frames ${s.workers.map((w) => w.frames).join("/")}`);
  }
}
for (const w of workers) w.w.kill();
await lab.stop();
if (o.out) fs.writeFileSync(o.out, JSON.stringify({ preset: o.preset, cams: n, minutes: Number(o.minutes), platform: process.platform, samples }, null, 0));
