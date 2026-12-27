// Cross-platform process helpers for separating lab costs from Live costs.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pidusage = require("pidusage");

export function childPids(pid) {
  try {
    if (process.platform === "win32") {
      const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid}").ProcessId`], { encoding: "utf8" });
      return out.split(/\s+/).filter(Boolean).map(Number);
    }
    const out = execFileSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" });
    return out.split("\n").map((l) => l.trim().split(/\s+/).map(Number)).filter(([, ppid]) => ppid === pid).map(([p]) => p);
  } catch {
    return [];
  }
}

export function labPids(lab) {
  const pids = [];
  if (lab.server?.pid) pids.push(lab.server.pid);
  for (const cam of lab.cameras.values()) {
    if (!cam.proc?.pid) continue;
    pids.push(cam.proc.pid, ...childPids(cam.proc.pid));
  }
  // MJPEG fixture encoders run under the lab process itself.
  for (const st of lab.mjpeg?.streams.values() ?? []) if (st.enc?.pid) pids.push(st.enc.pid);
  return pids;
}

export async function usage(pids) {
  if (!pids.length) return { cpu: 0, mem: 0 };
  try {
    const stats = await pidusage(pids);
    let cpu = 0;
    let mem = 0;
    for (const v of Object.values(stats)) { cpu += v.cpu; mem += v.memory / 1048576; }
    return { cpu, mem };
  } catch {
    return { cpu: 0, mem: 0 };
  }
}

// Sample lab processes once per second until stopped.
export function labSampler(lab) {
  const samples = [];
  let running = true;
  // Look the lab processes up once per window: on Windows each child lookup is a
  // synchronous PowerShell query that would stall the bench every sample.
  const pids = labPids(lab);
  (async () => {
    while (running) {
      samples.push(await usage(pids));
      // On Windows every sample starts a PowerShell WMI query; sample less often there.
      await new Promise((r) => setTimeout(r, process.platform === "win32" ? 5000 : 1000));
    }
  })();
  return { stop: () => { running = false; return samples; } };
}
