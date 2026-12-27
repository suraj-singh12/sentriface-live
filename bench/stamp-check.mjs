#!/usr/bin/env node
// Offline stamp robustness check. Encodes stamped synthetic frames with the lab's
// FFmpeg (H.264, H.265 Main, H.265 Main 10, MJPEG) at several bitrates, decodes
// them in software and reports how many stamps each reader recovers.
//   node bench/stamp-check.mjs [--old path/to/old-stamp.js] [--out file.json]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { parseArgs } from "node:util";
import { resolveRuntime } from "../lab/labctl.mjs";
import * as current from "../shared/stamp.js";

const { values: o } = parseArgs({ options: { old: { type: "string" }, out: { type: "string" }, frames: { type: "string", default: "100" } } });
const old = o.old ? await import(o.old) : null;
const { ffmpeg } = await resolveRuntime();
const W = 1280; const H = 720; const N = Number(o.frames);
const ySize = W * H; const cSize = ySize / 4;
const raw = Buffer.alloc((ySize + 2 * cSize) * N);
for (let n = 0; n < N; n++) {
  const f = raw.subarray(n * (ySize + 2 * cSize), (n + 1) * (ySize + 2 * cSize));
  // Busy background (moving stripes) so the encoder spends bits everywhere.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[y * W + x] = 60 + (((x + y + n * 7) >> 3) % 2) * 120;
  f.fill(128, ySize);
  current.writeStamp(f, W, W, H, 1_700_000_000_000 + n * 40, n, 3);
  // Neutral chroma under the stamp, as the generator does.
  const g = current.stampGeometry(W, H);
  for (let y = 0; y < g.height / 2 + 1; y++) { f.fill(128, ySize + y * (W / 2), ySize + (y + 1) * (W / 2)); f.fill(128, ySize + cSize + y * (W / 2), ySize + cSize + (y + 1) * (W / 2)); }
}
const cases = [
  ["h264", "2M", ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p"], "yuv420p"],
  ["h264", "300k", ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p"], "yuv420p"],
  ["h265-main", "2M", ["-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error:tune=zerolatency", "-pix_fmt", "yuv420p"], "yuv420p"],
  ["h265-main", "300k", ["-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error:tune=zerolatency", "-pix_fmt", "yuv420p"], "yuv420p"],
  ["h265-main10", "2M", ["-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error:tune=zerolatency", "-pix_fmt", "yuv420p10le"], "yuv420p10le"],
  ["h265-main10", "300k", ["-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error:tune=zerolatency", "-pix_fmt", "yuv420p10le"], "yuv420p10le"],
  ["mjpeg", "q6", ["-c:v", "mjpeg", "-q:v", "6", "-pix_fmt", "yuvj420p"], "yuv420p"],
  ["mjpeg", "q20", ["-c:v", "mjpeg", "-q:v", "20", "-pix_fmt", "yuvj420p"], "yuv420p"],
];
const results = [];
for (const [codec, rate, args, outFmt] of cases) {
  const rateArgs = rate.startsWith("q") ? [] : ["-b:v", rate, "-maxrate", rate, "-bufsize", rate];
  const enc = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", `${W}x${H}`, "-r", "25", "-i", "pipe:0", ...args, ...rateArgs, "-f", codec === "mjpeg" ? "mjpeg" : "matroska", "pipe:1"], { input: raw, maxBuffer: 1 << 30 });
  if (enc.status !== 0) { results.push({ codec, rate, error: String(enc.stderr).slice(0, 200) }); continue; }
  const dec = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-f", "rawvideo", "-pix_fmt", outFmt, "pipe:1"], { input: enc.stdout, maxBuffer: 2 ** 31 });
  const high = outFmt.endsWith("10le");
  const bpp = high ? 2 : 1;
  const frameBytes = (ySize + 2 * cSize) * bpp;
  const count = Math.floor(dec.stdout.length / frameBytes);
  const score = (reader) => {
    let ok = 0;
    for (let n = 0; n < count; n++) {
      const off = n * frameBytes;
      // Same conversion as the renderer: limited-range luma to 0..255 (10-bit shifted to 8).
      const sample = high ? (x, y) => ((dec.stdout.readUInt16LE(off + (y * W + x) * 2) >> 2) - 16) * 255 / 219 : (x, y) => (dec.stdout[off + y * W + x] - 16) * 255 / 219;
      const r = reader.readStamp(sample, W, H);
      if (r && r.frame === n) ok += 1;
    }
    return count ? Math.round((1000 * ok) / count) / 10 : null;
  };
  results.push({ codec, rate, frames: count, bytes: enc.stdout.length, readPctCurrent: score(current), readPctOld: old ? score(old) : null });
}
console.table(results);
if (o.out) fs.writeFileSync(o.out, JSON.stringify({ width: W, height: H, results }, null, 1));
