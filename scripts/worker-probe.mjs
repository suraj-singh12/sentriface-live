#!/usr/bin/env node
// Engineering probe: run one ingest worker against the synthetic lab and print
// what arrives. Usage: node scripts/worker-probe.mjs --engine retina --codec h264 --seconds 5
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { Lab } from "../lab/labctl.mjs";
import { workerBinary } from "./paths.mjs";

const require = createRequire(import.meta.url);
const { FrameParser } = require("../app/main/framing.cjs");
const { values } = parseArgs({ options: {
  engine: { type: "string", default: "retina" }, codec: { type: "string", default: "h264" }, profile: { type: "string", default: "" },
  preset: { type: "string", default: "720p25" }, seconds: { type: "string", default: "5" }, bframes: { type: "string", default: "0" },
  auth: { type: "boolean", default: false },
} });

const lab = new Lab({ auth: values.auth });
await lab.start();
lab.addCamera("cam1", { preset: values.preset, codec: values.codec, profile: values.profile, bframes: Number(values.bframes) });
lab.startCamera("cam1");
await lab.waitReady("cam1");
const worker = spawn(workerBinary(), [], { stdio: ["pipe", "pipe", "inherit"] });
const config = { engine: values.engine, url: lab.url("cam1"), ffmpegPath: lab.runtime.ffmpeg, ...(lab.credentials || {}) };
worker.stdin.write(`${JSON.stringify(config)}\n`);
const parser = new FrameParser();
const summary = { frames: 0, keys: 0, bytes: 0, first: null, config: null, statuses: [], lastTs: null };
const started = Date.now();
worker.stdout.on("data", (chunk) => {
  for (const m of parser.push(chunk)) {
    if (m.type === "frame") {
      summary.frames++; summary.bytes += m.data.length; if (m.key) summary.keys++;
      summary.first ??= Date.now() - started; summary.lastTs = m.timestampUs;
    } else if (m.type === "config") summary.config = m.value;
    else if (m.type === "status") summary.statuses.push(m.value);
  }
});
const exited = new Promise((r) => worker.on("exit", (code) => r(code)));
await Promise.race([new Promise((r) => setTimeout(r, Number(values.seconds) * 1000)), exited]);
worker.stdin.end();
const code = await exited;
await lab.stop();
console.log(JSON.stringify({ ...summary, exitCode: code, firstFrameMs: summary.first }, null, 1));
