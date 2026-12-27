#!/usr/bin/env node
// Command-line entry for the synthetic camera laboratory.
//   node lab/lab.mjs fetch                       download and verify the test-only binaries
//   node lab/lab.mjs start --cams 4 --preset 720p25 [--codec h264] [--port 8554]
// Prints the loopback RTSP URLs and runs until Ctrl-C. Synthetic content only.
import { parseArgs } from "node:util";
import { Lab, PRESETS, resolveRuntime } from "./labctl.mjs";

const [command = "start", ...rest] = process.argv.slice(2);
const { values } = parseArgs({
  args: rest,
  options: {
    cams: { type: "string", default: "4" },
    preset: { type: "string", default: "720p25" },
    codec: { type: "string", default: "h264" },
    profile: { type: "string", default: "" },
    port: { type: "string", default: "8554" },
    bframes: { type: "string", default: "0" },
    gop: { type: "string", default: "2" },
  },
});

if (command === "fetch") {
  const runtime = await resolveRuntime();
  console.log(JSON.stringify(runtime, null, 2));
  process.exit(0);
}
if (command !== "start") {
  console.error("Usage: node lab/lab.mjs fetch | start [--cams N] [--preset 720p25] [--codec h264|h265|mjpeg]");
  process.exit(2);
}
if (!PRESETS[values.preset]) throw new Error(`Unknown preset. Choose one of ${Object.keys(PRESETS).join(", ")}`);
const lab = new Lab({ port: Number(values.port), log: (l) => console.error(l) });
await lab.start();
const count = Math.max(1, Math.min(8, Number(values.cams)));
for (let i = 1; i <= count; i++) {
  lab.addCamera(`cam${i}`, { number: i, preset: values.preset, codec: values.codec, profile: values.profile, bframes: Number(values.bframes), gop: Number(values.gop) });
  lab.startCamera(`cam${i}`);
}
for (let i = 1; i <= count; i++) await lab.waitReady(`cam${i}`);
console.log(`Synthetic lab ready on 127.0.0.1:${lab.port} (RTSP over TCP, loopback only)`);
for (let i = 1; i <= count; i++) console.log(`  cam${i}  ${lab.url(`cam${i}`)}`);
console.log("Press Ctrl-C to stop.");
const stop = async () => { await lab.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
