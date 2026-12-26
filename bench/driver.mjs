// Drives one Electron launch of the prototype in bench mode over stdin/stdout.
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { electronCommand } from "../scripts/electron-cmd.mjs";
import { ROOT, workerBinary } from "../scripts/paths.mjs";

// Launches still running, so a failed suite cannot leave Electron behind.
const running = new Set();

export async function quitAllApps() {
  for (const app of [...running]) {
    try { await app.quit(10000); } catch { /* already gone */ }
  }
}

export class AppDriver {
  constructor({ dataDir, labPort, ffmpeg, window = "1440x900", env = {}, extraArgs = [], log = () => {} }) {
    this.dataDir = dataDir;
    this.labPort = labPort;
    this.ffmpeg = ffmpeg;
    this.window = window;
    this.env = env;
    // SFL_DECODER_PREFERENCE=prefer-hardware measures hardware-only decoding (SL-A01b).
    this.extraArgs = process.env.SFL_DECODER_PREFERENCE ? [...extraArgs, `--decoder-preference=${process.env.SFL_DECODER_PREFERENCE}`] : extraArgs;
    this.log = log;
    this.seq = 0;
    this.waiters = new Map();
    this.marks = [];
    this.stderr = "";
    this.stdoutTail = "";
  }

  start() {
    running.add(this);
    const { binary, extra } = electronCommand();
    // Private control channel: a named pipe on Windows, a Unix socket elsewhere. No TCP.
    const id = randomBytes(8).toString("hex");
    this.pipePath = process.platform === "win32" ? `\\\\.\\pipe\\sfl-bench-${id}` : path.join(os.tmpdir(), `sfl-bench-${id}.sock`);
    this.pending = [];
    this.server = net.createServer((socket) => {
      if (this.socket) { socket.destroy(); return; }
      this.socket = socket;
      for (const line of this.pending) socket.write(line);
      this.pending = [];
      this.attach(socket);
    });
    this.server.listen(this.pipePath);
    this.spawnedAt = Date.now();
    this.proc = spawn(binary, [...extra, ROOT, "--bench=stdio", `--data-dir=${this.dataDir}`, `--lab-port=${this.labPort}`, `--window=${this.window}`, ...this.extraArgs], {
      cwd: ROOT,
      env: { ...process.env, SFL_WORKER: workerBinary(), SFL_FFMPEG_ENGINE: this.ffmpeg, SFL_BENCH_PIPE: this.pipePath, ...this.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.proc.stdout.on("data", (chunk) => { this.stdoutTail = (this.stdoutTail + chunk).slice(-2000); });
    this.proc.stderr.on("data", (c) => { this.stderr = (this.stderr + c).slice(-4000); });
    this.exited = new Promise((resolve) => this.proc.on("exit", (code, signal) => {
      this.exitedAt = Date.now(); this.exitInfo = { code, signal };
      this.server.close();
      if (process.platform !== "win32") fs.rmSync(this.pipePath, { force: true });
      resolve({ code, signal });
    }));
    return this;
  }

  attach(socket) {
    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (!line.startsWith("SFLBENCH ")) continue;
        let record;
        try { record = JSON.parse(line.slice(9)); } catch { continue; }
        if (record.type === "mark") {
          this.marks.push({ ...record, sinceSpawn: record.wall - this.spawnedAt });
          this.waiters.get(`mark:${record.name}`)?.(record);
        } else if (record.type === "result") {
          this.waiters.get(record.seq)?.(record);
          this.waiters.delete(record.seq);
        }
      }
    });
    socket.on("error", () => {});
  }

  waitMark(name, timeoutMs = 60000) {
    const hit = this.marks.find((m) => m.name === name);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const exit = this.exitedAt ? `exited after ${this.exitedAt - this.spawnedAt} ms with ${JSON.stringify(this.exitInfo)}` : "still running";
        reject(new Error(`timeout waiting for ${name}; process ${exit}; marks ${JSON.stringify(this.marks.map((m) => m.name))}; stdout tail ${JSON.stringify(this.stdoutTail.slice(-300))}; stderr ${this.stderr.slice(-1200)}`));
      }, timeoutMs);
      this.waiters.set(`mark:${name}`, (m) => { clearTimeout(timer); resolve({ ...m, sinceSpawn: m.wall - this.spawnedAt }); });
    });
  }

  send(cmd, args = {}, timeoutMs = 120000) {
    const seq = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiters.delete(seq); reject(new Error(`timeout for ${cmd}`)); }, timeoutMs);
      this.waiters.set(seq, (r) => { clearTimeout(timer); resolve(r.result); });
      const line = `${JSON.stringify({ seq, cmd, args })}\n`;
      if (this.socket) this.socket.write(line); else this.pending.push(line);
    });
  }

  async quit(timeoutMs = 20000) {
    const asked = Date.now();
    try { await this.send("quit", {}, 5000); } catch { /* exiting */ }
    const result = await Promise.race([this.exited, new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
    if (!result) this.proc.kill("SIGKILL");
    running.delete(this);
    return { shutdownMs: (this.exitedAt || Date.now()) - asked, exit: result };
  }
}

// Processes whose command line or executable mentions our worker or Electron from this checkout.
export function survivingProcesses() {
  const worker = path.basename(workerBinary());
  try {
    if (process.platform === "win32") {
      const out = execFileSync("powershell.exe", ["-NoProfile", "-Command",
        `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq '${worker}' -or ($_.Name -eq 'electron.exe' -and $_.CommandLine -like '*sentriface-live*') } | Select-Object -ExpandProperty ProcessId`], { encoding: "utf8" });
      return out.split(/\s+/).filter(Boolean).map(Number);
    }
    const out = execFileSync("ps", ["-eo", "pid=,args="], { encoding: "utf8" });
    return out.split("\n").filter((l) => l.includes(worker) || (l.includes("electron") && l.includes("--bench=stdio"))).map((l) => Number(l.trim().split(/\s+/)[0])).filter((p) => p && p !== process.pid);
  } catch {
    return [];
  }
}

export function tempDataDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `sfl-${label}-`));
}
