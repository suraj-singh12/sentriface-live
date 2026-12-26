#!/usr/bin/env node
// Synthetic camera generator. Draws distinct moving geometric frames with a
// camera label, frame counter, clock and the pixel measurement stamp, then
// pipes raw I420 frames into a test-only FFmpeg encoder that publishes RTSP
// over TCP to the loopback lab server. Synthetic content only.
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { writeStamp, stampGeometry } from "../shared/stamp.js";
import { drawText } from "./font5x7.mjs";

const { values: a } = parseArgs({
  options: {
    cam: { type: "string", default: "1" },
    width: { type: "string", default: "1280" },
    height: { type: "string", default: "720" },
    fps: { type: "string", default: "25" },
    codec: { type: "string", default: "h264" },
    profile: { type: "string", default: "" },
    gop: { type: "string", default: "2" },
    bframes: { type: "string", default: "0" },
    bitrate: { type: "string", default: "" },
    url: { type: "string" },
    ffmpeg: { type: "string" },
    duration: { type: "string", default: "0" },
  },
});

const cam = Number(a.cam);
const W = Number(a.width) & ~1;
const H = Number(a.height) & ~1;
const FPS = Number(a.fps);
const GOP = Math.max(1, Math.round(Number(a.gop) * FPS));
const BF = Number(a.bframes);
const codec = a.codec;
if (!a.url || !a.ffmpeg) throw new Error("--url and --ffmpeg are required");
const url = new URL(a.url);
if (url.protocol !== "rtsp:" || !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname)) {
  throw new Error("The synthetic generator publishes to loopback only");
}

const PALETTE = [
  [64, 90, 160], [96, 160, 90], [80, 110, 196], [120, 70, 170], [150, 150, 70], [70, 170, 150], [110, 90, 110], [90, 140, 140],
];
const [bgY, bgU, bgV] = PALETTE[(cam - 1) % PALETTE.length];
const ySize = W * H;
const cSize = (W / 2) * (H / 2);
const base = Buffer.alloc(ySize + 2 * cSize);
base.fill(bgY, 0, ySize);
base.fill(bgU, ySize, ySize + cSize);
base.fill(bgV, ySize + cSize);
const stamp = stampGeometry(W, H);
// Static diagonal stripes so motion and scaling artefacts are visible.
for (let y = stamp.height; y < H; y++) {
  for (let x = 0; x < W; x += 1) {
    if (((x + y) >> 5) % 6 === 0) base[y * W + x] = Math.min(235, bgY + 40);
  }
}
for (let y = stamp.height; y < stamp.height + 2; y++) base.fill(16, y * W, (y + 1) * W);
const scale = Math.max(2, Math.round(H / 120));
drawText(base, W, scale * 3, stamp.height + scale * 4, `CAM ${cam}  SYNTHETIC`, scale * 2, 235, 30);
drawText(base, W, scale * 3, stamp.height + scale * 22, `${W}X${H} ${FPS}FPS ${codec.toUpperCase()}${a.profile ? " " + a.profile.toUpperCase() : ""}`, scale, 235, 30);
// Neutral chroma under the stamp so luma cells decode cleanly.
for (let y = 0; y < stamp.height / 2 + 1; y++) {
  base.fill(128, ySize + y * (W / 2), ySize + (y + 1) * (W / 2));
  base.fill(128, ySize + cSize + y * (W / 2), ySize + cSize + (y + 1) * (W / 2));
}

const encoder = buildEncoderArgs();
const ffmpeg = spawn(a.ffmpeg, [
  "-hide_banner", "-loglevel", process.env.SFL_GEN_LOGLEVEL || "error", "-nostdin",
  "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "pipe:0",
  ...encoder,
  "-f", "rtsp", "-rtsp_transport", "tcp", url.toString(),
], { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });

let stderrTail = "";
ffmpeg.stderr.on("data", (chunk) => { stderrTail = (stderrTail + chunk.toString()).slice(-600); });
ffmpeg.on("exit", (code, signal) => {
  emit({ event: "encoder-exit", code, signal, detail: stderrTail.trim().split("\n").slice(-2).join(" | ") });
  process.exit(code === 0 ? 0 : 2);
});
ffmpeg.stdin.on("error", () => {});

function buildEncoderArgs() {
  const bitrate = a.bitrate || (H >= 1000 ? "4M" : H >= 700 ? "2M" : "800k");
  const rate = ["-b:v", bitrate, "-maxrate", bitrate, "-bufsize", bitrate];
  if (codec === "h264") {
    const profile = a.profile || "high";
    const preset = profile === "baseline" ? "ultrafast" : "veryfast";
    const x264 = [`keyint=${GOP}`, `min-keyint=${GOP}`, "scenecut=0", "repeat-headers=1", `bframes=${profile === "baseline" ? 0 : BF}`,
      "rc-lookahead=0", "sync-lookahead=0", "sliced-threads=1"];
    return ["-c:v", "libx264", "-preset", preset, "-profile:v", profile, "-pix_fmt", "yuv420p", "-x264-params", x264.join(":"), ...rate];
  }
  if (codec === "h265") {
    const profile = a.profile || "main";
    const x265 = [`keyint=${GOP}`, `min-keyint=${GOP}`, "scenecut=0", "repeat-headers=1", `bframes=${BF}`, "rc-lookahead=0", "log-level=error"];
    if (BF === 0) x265.push("tune=zerolatency");
    return ["-c:v", "libx265", "-preset", "ultrafast", "-profile:v", profile, "-pix_fmt", profile === "main10" ? "yuv420p10le" : "yuv420p",
      "-x265-params", x265.join(":"), "-tag:v", "hvc1", ...rate];
  }
  if (codec === "mjpeg") return ["-c:v", "mjpeg", "-q:v", "6", "-huffman", "default", "-pix_fmt", "yuvj420p"];
  throw new Error(`Unsupported synthetic codec ${codec}`);
}

function emit(record) {
  process.stdout.write(`${JSON.stringify({ cam, ...record })}\n`);
}

const frame = Buffer.alloc(base.length);
const box = Math.round(H / 6) & ~1;
let n = 0;
let lagMaxMs = 0;
let blocked = 0;
const start = performance.now();
const stopAt = Number(a.duration) > 0 ? start + Number(a.duration) * 1000 : Infinity;

function drawFrame(index, wallMs) {
  base.copy(frame);
  // Bouncing box with a camera-specific speed and a second orbiting square.
  const t = index / FPS;
  const span = W - box;
  const bx = Math.round(Math.abs(((t * (120 + cam * 37)) % (2 * span)) - span)) & ~1;
  const by = Math.round(stamp.height + 20 + (Math.sin(t * (0.9 + cam * 0.2)) * 0.5 + 0.5) * (H - stamp.height - box - 40)) & ~1;
  fillRect(bx, by, box, box, 225, 90 + cam * 10, 200 - cam * 15);
  const ox = Math.round(W / 2 + Math.cos(t * 2) * W / 4 - box / 4) & ~1;
  const oy = Math.round(H / 2 + Math.sin(t * 2) * H / 4 - box / 4) & ~1;
  fillRect(ox, oy, box / 2, box / 2, 40, 200, 70);
  const clock = new Date(wallMs).toISOString().slice(11, 23);
  drawText(frame, W, scale * 3, H - scale * 12, `F ${String(index).padStart(7, "0")}  ${clock}`, scale, 235, 24);
  writeStamp(frame, W, W, H, wallMs, index, cam);
}

function fillRect(x, y, w, h, yv, uv, vv) {
  x = Math.max(0, Math.min(W - w, x));
  y = Math.max(stamp.height + 2, Math.min(H - h, y));
  for (let r = y; r < y + h; r++) frame.fill(yv, r * W + x, r * W + x + w);
  for (let r = y / 2; r < (y + h) / 2; r++) {
    frame.fill(uv, ySize + r * (W / 2) + x / 2, ySize + r * (W / 2) + (x + w) / 2);
    frame.fill(vv, ySize + cSize + r * (W / 2) + x / 2, ySize + cSize + r * (W / 2) + (x + w) / 2);
  }
}

async function loop() {
  for (;;) {
    const due = start + (n * 1000) / FPS;
    if (due > stopAt) break;
    const wait = due - performance.now();
    if (wait > 1) await new Promise((r) => setTimeout(r, wait - 0.5));
    lagMaxMs = Math.max(lagMaxMs, performance.now() - due);
    drawFrame(n, Date.now());
    const ok = ffmpeg.stdin.write(frame);
    n += 1;
    if (!ok) {
      blocked += 1;
      await new Promise((r) => ffmpeg.stdin.once("drain", r));
    }
    if (n % (FPS * 5) === 0) {
      emit({ event: "stats", frames: n, lagMaxMs: Math.round(lagMaxMs), blocked });
      lagMaxMs = 0;
    }
  }
  ffmpeg.stdin.end();
}

for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { ffmpeg.kill("SIGTERM"); setTimeout(() => process.exit(0), 300); });
emit({ event: "started", width: W, height: H, fps: FPS, codec, profile: a.profile || null, gop: GOP, bframes: BF, pid: process.pid });
loop().catch((error) => { emit({ event: "error", message: error.message }); process.exit(1); });
