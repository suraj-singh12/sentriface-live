// Synthetic camera laboratory control. Test-only. Binds to loopback only.
import { spawn, execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MjpegServer } from "./mjpeg-rtsp.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
const RUNTIME_DIR = path.join(ROOT, ".lab-runtime");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(HERE, "runtime.json"), "utf8"));

export function platformKey() {
  return `${process.platform}-${process.arch}`;
}

export const PRESETS = {
  "360p15": { width: 640, height: 360, fps: 15 },
  "720p15": { width: 1280, height: 720, fps: 15 },
  "720p25": { width: 1280, height: 720, fps: 25 },
  "720p30": { width: 1280, height: 720, fps: 30 },
  "1080p15": { width: 1920, height: 1080, fps: 15 },
  "1080p25": { width: 1920, height: 1080, fps: 25 },
  "1080p30": { width: 1920, height: 1080, fps: 30 },
};

function sha256File(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

async function download(url, dest) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`Download failed (${response.status}) for ${url}`);
  fs.writeFileSync(dest, Buffer.from(await response.arrayBuffer()));
}

function extract(archive, into, member = null) {
  fs.mkdirSync(into, { recursive: true });
  if (archive.endsWith(".zip") || archive.endsWith(".whl")) {
    if (process.platform === "win32") {
      // Windows' own tar.exe extracts just the binary we need. Expanding the whole
      // FFmpeg archive exceeds the 260-character path limit in a Downloads folder.
      const tar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
      if (fs.existsSync(tar)) {
        execFileSync(tar, ["-xf", archive, "-C", into, ...(member ? [member] : [])], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
        return;
      }
      execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        `Expand-Archive -LiteralPath '${archive}' -DestinationPath '${into}' -Force`], { stdio: "ignore",
        // Not PowerShell 7's module path: Windows PowerShell 5.1 then cannot find Expand-Archive.
        env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== "psmodulepath")) });
    } else {
      execFileSync("unzip", ["-q", "-o", archive, "-d", into], { stdio: "ignore" });
    }
  } else {
    execFileSync("tar", ["-xf", archive, "-C", into], { stdio: "ignore" });
  }
}

async function ensureTool(name) {
  const envPath = process.env[name === "ffmpeg" ? "SFL_LAB_FFMPEG" : "SFL_LAB_MEDIAMTX"];
  if (envPath) return envPath;
  const entry = MANIFEST[name][platformKey()];
  if (!entry) throw new Error(`No pinned ${name} for ${platformKey()}. Set ${name === "ffmpeg" ? "SFL_LAB_FFMPEG" : "SFL_LAB_MEDIAMTX"}.`);
  const dir = path.join(RUNTIME_DIR, name);
  const archive = path.join(RUNTIME_DIR, "dl", path.basename(new URL(entry.url).pathname));
  fs.mkdirSync(path.dirname(archive), { recursive: true });
  const locate = () => {
    if (entry.binary) {
      const p = path.join(dir, entry.binary);
      return fs.existsSync(p) ? p : null;
    }
    const binDir = path.join(dir, path.dirname(entry.binaryPattern));
    if (!fs.existsSync(binDir)) return null;
    const hit = fs.readdirSync(binDir).find((f) => f.startsWith(path.basename(entry.binaryPattern)));
    return hit ? path.join(binDir, hit) : null;
  };
  let found = locate();
  if (found) return found;
  if (!fs.existsSync(archive) || sha256File(archive) !== entry.sha256) await download(entry.url, archive);
  const digest = sha256File(archive);
  if (digest !== entry.sha256) throw new Error(`${name} archive checksum mismatch: ${digest}`);
  extract(archive, dir, entry.binary || null);
  found = locate();
  if (!found) throw new Error(`${name} binary missing after extraction`);
  if (process.platform !== "win32") fs.chmodSync(found, 0o755);
  return found;
}

export async function resolveRuntime() {
  return { ffmpeg: await ensureTool("ffmpeg"), mediamtx: await ensureTool("mediamtx") };
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

// Minimal RTSP DESCRIBE probe used only to wait for a synthetic path to exist.
export function rtspStatus(url, timeoutMs = 2000, auth = null) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const socket = net.connect({ host: u.hostname, port: Number(u.port || 554) });
    let data = "";
    const done = (v) => { socket.destroy(); resolve(v); };
    socket.setTimeout(timeoutMs, () => done(0));
    socket.on("error", () => done(0));
    socket.on("close", () => done(0));
    socket.on("connect", () => {
      const header = auth ? `Authorization: Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString("base64")}\r\n` : "";
      socket.write(`DESCRIBE rtsp://${u.host}${u.pathname} RTSP/1.0\r\nCSeq: 1\r\nAccept: application/sdp\r\n${header}\r\n`);
    });
    socket.on("data", (c) => { data += c; const m = /^RTSP\/1\.0 (\d{3})/.exec(data); if (m) done(Number(m[1])); });
  });
}

export class Lab {
  constructor({ port = 0, auth = false, dir = path.join(ROOT, ".lab-run"), log = () => {} } = {}) {
    this.port = port;
    this.authEnabled = auth;
    this.dir = dir;
    this.log = log;
    this.cameras = new Map();
    this.server = null;
    this.credentials = auth ? { username: "lab-viewer", password: randomBytes(18).toString("base64url") } : null;
  }

  url(id) {
    // MJPEG cameras are served by the lab's own RFC 2435 fixture (MediaMTX rejects FFmpeg's packets).
    if (this.cameras.get(id)?.spec.codec === "mjpeg" && this.mjpeg) return this.mjpeg.url(id);
    return `rtsp://127.0.0.1:${this.port}/${id}`;
  }

  // Path of a camera's optional substream (same pictures, lower resolution).
  subUrl(id) {
    return `rtsp://127.0.0.1:${this.port}/${id}-sub`;
  }

  async start() {
    this.runtime = await resolveRuntime();
    if (!this.port) this.port = await freePort();
    fs.mkdirSync(this.dir, { recursive: true });
    const users = [
      `- user: any\n  pass:\n  ips: ['127.0.0.1/32']\n  permissions:\n  - action: publish\n${this.authEnabled ? "" : "  - action: read\n"}`,
    ];
    if (this.authEnabled) {
      users.push(`- user: ${this.credentials.username}\n  pass: ${this.credentials.password}\n  ips: ['127.0.0.1/32']\n  permissions:\n  - action: read\n`);
    }
    // Every listener other than loopback RTSP over TCP is disabled.
    const yaml = [
      "logLevel: warn", "logDestinations: [stdout]",
      "readTimeout: 10s", "writeTimeout: 10s", "writeQueueSize: 512",
      "authMethod: internal", "authInternalUsers:", ...users,
      "api: no", "metrics: no", "pprof: no", "playback: no", "ui: no", "moq: no",
      "rtsp: yes", "rtspTransports: [tcp]", "rtspEncryption: \"no\"", `rtspAddress: 127.0.0.1:${this.port}`, "rtspAuthMethods: [basic]",
      "rtmp: no", "hls: no", "webrtc: no", "srt: no",
      "pathDefaults:", "  record: no", "paths:", "  all_others:", "",
    ].join("\n");
    this.configPath = path.join(this.dir, `mediamtx-${this.port}.yml`);
    fs.writeFileSync(this.configPath, yaml, { mode: 0o600 });
    this.server = spawn(this.runtime.mediamtx, [this.configPath], { cwd: this.dir, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    this.server.stdout.on("data", (c) => this.log(`[mediamtx] ${c.toString().trim()}`));
    this.server.stderr.on("data", (c) => this.log(`[mediamtx] ${c.toString().trim()}`));
    await waitFor(async () => (await rtspStatus(`rtsp://127.0.0.1:${this.port}/probe`, 500)) > 0, 15000, "MediaMTX did not start");
    this.mjpeg = await new MjpegServer({ ffmpeg: this.runtime.ffmpeg, log: this.log }).start();
    return this;
  }

  addCamera(id, options) {
    const spec = { id, number: options.number ?? this.cameras.size + 1, codec: "h264", profile: "", gop: 2, bframes: 0, substream: false, replay: false, ...PRESETS[options.preset || "720p25"], ...options };
    this.cameras.set(id, { spec, proc: null, events: [] });
    return spec;
  }

  startCamera(id) {
    const cam = this.cameras.get(id);
    if (!cam) throw new Error(`Unknown synthetic camera ${id}`);
    if (cam.proc) return cam;
    const s = cam.spec;
    if (s.replay) return this.startReplay(id, cam);
    if (s.codec === "mjpeg") {
      const stream = this.mjpeg.startStream(id, s);
      cam.proc = stream.gen;
      cam.events = stream.events;
      cam.startedAt = Date.now();
      stream.gen.on("exit", () => { if (cam.proc === stream.gen) cam.proc = null; });
      return cam;
    }
    const args = [path.join(HERE, "generator.mjs"), "--cam", String(s.number), "--width", String(s.width), "--height", String(s.height),
      "--fps", String(s.fps), "--codec", s.codec, "--gop", String(s.gop), "--bframes", String(s.bframes),
      "--url", this.url(id), "--ffmpeg", this.runtime.ffmpeg];
    if (s.profile) args.push("--profile", s.profile);
    if (s.bitrate) args.push("--bitrate", s.bitrate);
    if (s.substream) args.push("--sub-url", this.subUrl(id));
    const proc = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    cam.proc = proc;
    cam.startedAt = Date.now();
    let buf = "";
    proc.stdout.on("data", (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try {
          cam.events.push({ ...JSON.parse(line), receivedAt: Date.now() });
          // Bounded: a 24-hour run sends a record every 5 s per camera; only recent ones are read.
          if (cam.events.length > 500) cam.events.splice(0, cam.events.length - 500);
        } catch { /* ignore */ }
      }
    });
    proc.stderr.on("data", (c) => this.log(`[gen ${id}] ${c.toString().trim()}`));
    proc.on("exit", () => { if (cam.proc === proc) cam.proc = null; });
    return cam;
  }

  // Replay mode: a pre-encoded, looped fixture is published with stream copy, so the
  // lab spends almost no CPU on encoding. The frame stamps were written when the
  // fixture was made, so replay measures delivery and smoothness but NOT latency.
  fixturePath(spec) {
    const key = createHash("sha256").update(JSON.stringify([spec.number, spec.width, spec.height, spec.fps, spec.codec, spec.profile, spec.gop, spec.bframes, spec.bitrate || ""])).digest("hex").slice(0, 16);
    return path.join(RUNTIME_DIR, "fixtures", `cam${spec.number}-${spec.width}x${spec.height}-${spec.fps}-${spec.codec}-${key}.ts`);
  }

  async prepareReplay(seconds = 10) {
    for (const cam of this.cameras.values()) {
      const s = cam.spec;
      if (!s.replay) continue;
      const file = this.fixturePath(s);
      if (fs.existsSync(file) && fs.statSync(file).size > 0) continue;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.part`;
      const args = [path.join(HERE, "generator.mjs"), "--cam", String(s.number), "--width", String(s.width), "--height", String(s.height),
        "--fps", String(s.fps), "--codec", s.codec, "--gop", String(s.gop), "--bframes", String(s.bframes), "--duration", String(seconds),
        "--file", tmp, "--ffmpeg", this.runtime.ffmpeg];
      if (s.profile) args.push("--profile", s.profile);
      if (s.bitrate) args.push("--bitrate", s.bitrate);
      await new Promise((resolve, reject) => {
        const p = spawn(process.execPath, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
        let err = "";
        p.stderr.on("data", (c) => { err += c; });
        p.on("exit", (code) => (code === 0 && fs.existsSync(tmp) ? resolve() : reject(new Error(`fixture generation failed: ${err.slice(-200)}`))));
      });
      fs.renameSync(tmp, file);
    }
  }

  startReplay(id, cam) {
    const file = this.fixturePath(cam.spec);
    if (!fs.existsSync(file)) throw new Error(`Replay fixture for ${id} missing: call prepareReplay() first`);
    const proc = spawn(this.runtime.ffmpeg, ["-hide_banner", "-loglevel", "error", "-nostdin", "-re", "-stream_loop", "-1", "-i", file,
      "-map", "0:v:0", "-c", "copy", "-f", "rtsp", "-rtsp_transport", "tcp", this.url(id)], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    cam.proc = proc;
    cam.startedAt = Date.now();
    proc.stderr.on("data", (c) => this.log(`[replay ${id}] ${c.toString().trim()}`));
    proc.on("exit", () => { if (cam.proc === proc) cam.proc = null; });
    return cam;
  }

  async waitReady(id, timeoutMs = 20000) {
    const auth = this.credentials;
    await waitFor(async () => (await rtspStatus(this.url(id), 800, auth)) === 200, timeoutMs, `Synthetic camera ${id} did not publish`);
    if (this.cameras.get(id)?.spec.substream) await waitFor(async () => (await rtspStatus(this.subUrl(id), 800, auth)) === 200, timeoutMs, `Synthetic camera ${id} substream did not publish`);
  }

  stopCamera(id) {
    const cam = this.cameras.get(id);
    if (cam?.spec.codec === "mjpeg" && this.mjpeg) { this.mjpeg.stopStream(id); cam.proc = null; return; }
    if (!cam?.proc) return;
    const proc = cam.proc;
    cam.proc = null;
    killTree(proc);
  }

  // Stop a source for `seconds`, then restart it. Resolves when it is publishing again.
  async interrupt(id, seconds) {
    this.stopCamera(id);
    const stoppedAt = Date.now();
    await sleep(seconds * 1000);
    this.startCamera(id);
    await this.waitReady(id, 30000);
    return { stoppedAt, restartedAt: Date.now() };
  }

  pids() {
    const out = { server: this.server?.pid ?? null, generators: {} };
    for (const [id, cam] of this.cameras) out.generators[id] = cam.proc?.pid ?? null;
    return out;
  }

  async stop() {
    for (const id of this.cameras.keys()) this.stopCamera(id);
    if (this.server) { killTree(this.server); this.server = null; }
    if (this.mjpeg) { await this.mjpeg.stop(); this.mjpeg = null; }
    await sleep(300);
    try { fs.rmSync(this.configPath, { force: true }); } catch { /* ignore */ }
  }
}

export function killTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    else proc.kill("SIGTERM");
  } catch { /* already gone */ }
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function waitFor(check, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) return;
    if (Date.now() > deadline) throw new Error(message);
    await sleep(200);
  }
}
