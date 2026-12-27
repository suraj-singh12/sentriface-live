// Whole-computer load during qualification runs, so that SentriFace Live's own
// resource growth can be told apart from other load on the same computer (the
// owner's one-hour M3 run was taken while other applications were in use).
//
// Aggregates only: total processor use, available memory, memory pressure, swap or
// paging activity, GPU utilisation where the system offers it without
// administrator rights, free storage, and events (sleep gaps, remote-session and
// display changes). Never process names, window titles, users, paths or contents.
//
// One JSON object per line in the output file; the file is size-bounded (the
// previous part is kept as <file>.1 when it would grow past maxBytes).
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

function run(cmd, args, timeout = 5000) {
  return new Promise((resolve) => execFile(cmd, args, { timeout, encoding: "utf8", windowsHide: true, maxBuffer: 4 << 20 }, (e, out) => resolve(e ? null : String(out))));
}

// Windows PowerShell 5.1 started from a PowerShell 7 terminal inherits PowerShell 7's module path and then
// cannot load some of its own commands; let it use its own folders.
const winPsEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => k.toLowerCase() !== "psmodulepath"));

// ---------------------------------------------------------------- parsers (unit tested)

export function parseVmStat(text) {
  if (!text) return null;
  const page = Number(/page size of (\d+) bytes/.exec(text)?.[1]) || 16384;
  const get = (label) => { const m = new RegExp(`${label}:\\s+(\\d+)`).exec(text); return m ? Number(m[1]) : null; };
  const pages = (n) => (n === null ? null : (n * page) / 1048576);
  const free = get("Pages free"), inactive = get("Pages inactive"), spec = get("Pages speculative"), purge = get("Pages purgeable");
  return {
    availableMiB: [free, inactive, spec, purge].every((v) => v === null) ? null : Math.round(pages((free || 0) + (inactive || 0) + (spec || 0) + (purge || 0))),
    compressedMiB: pages(get("Pages occupied by compressor")) === null ? null : Math.round(pages(get("Pages occupied by compressor"))),
    swapins: get("Swapins"), swapouts: get("Swapouts"), pageouts: get("Pageouts"),
  };
}

export function parseSwapUsage(text) {
  const m = /used = ([\d.]+)M/.exec(text || "");
  return m ? Number(m[1]) : null;
}

export function parseMeminfo(text) {
  const get = (k) => { const m = new RegExp(`^${k}:\\s+(\\d+) kB`, "m").exec(text || ""); return m ? Number(m[1]) / 1024 : null; };
  const st = get("SwapTotal"), sf = get("SwapFree");
  return { availableMiB: get("MemAvailable") === null ? null : Math.round(get("MemAvailable")), swapUsedMiB: st === null || sf === null ? null : Math.round(st - sf) };
}

export function parseGpuUtilisation(text) {
  const m = /"Device Utilization %"=(\d+)/.exec(text || "");
  return m ? Number(m[1]) : null;
}

// Processor use of the whole computer between two os.cpus() readings, 0–100.
export function cpuBusyPct(a, b) {
  let busy = 0, total = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const ta = a[i].times, tb = b[i].times;
    const t = Object.keys(tb).reduce((s, k) => s + (tb[k] - (ta[k] || 0)), 0);
    total += t;
    busy += t - (tb.idle - ta.idle);
  }
  return total > 0 ? Math.round((1000 * busy) / total) / 10 : null;
}

// A gap between samples far longer than the interval means this process did not
// run: the computer slept (or was suspended). Measurements across it are invalid.
export function sleepGap(prevWall, wall, intervalMs) {
  const gap = wall - prevWall;
  return gap > 3 * intervalMs + 5000 ? Math.round(gap / 1000) : null;
}

// ---------------------------------------------------------------- monitor

export { winPsEnv };

export function startSystemMonitor({ file, intervalMs = process.platform === "win32" ? 15_000 : 10_000, maxBytes = 8 << 20, watchDir = null, onEvent = () => {} } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let latest = null;
  let prevCpu = os.cpus();
  let prevWall = Date.now();
  let stopped = false;
  let winLatest = null;
  let winProc = null;
  let lastDisplays = null;
  let lastRemote = null;
  const events = [];
  const write = (obj) => {
    try {
      const line = `${JSON.stringify(obj)}\n`;
      if (fs.existsSync(file) && fs.statSync(file).size + line.length > maxBytes) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, line);
    } catch { /* storage full: the disk check reports it */ }
  };
  const event = (kind, data = {}) => {
    const e = { type: "event", kind, wall: Date.now(), ...data };
    events.push(e);
    write(e);
    onEvent(e);
  };
  if (process.platform === "win32") {
    const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "windows-system-monitor.ps1");
    winProc = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-IntervalSeconds", String(Math.round(intervalMs / 1000)), "-ParentPid", String(process.pid)],
      { stdio: ["ignore", "pipe", "ignore"], windowsHide: true, env: winPsEnv() });
    let buf = "";
    winProc.stdout.on("data", (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        try { winLatest = JSON.parse(l); } catch { /* partial */ }
      }
    });
    winProc.on("error", () => { winProc = null; });
  }
  async function sample() {
    if (stopped) return;
    const wall = Date.now();
    const gap = sleepGap(prevWall, wall, intervalMs);
    if (gap) event("suspend-gap", { gapS: gap });
    prevWall = wall;
    const cpus = os.cpus();
    const s = { type: "sample", wall, cores: cpus.length, cpuPct: cpuBusyPct(prevCpu, cpus), totalMiB: Math.round(os.totalmem() / 1048576), freeMiB: Math.round(os.freemem() / 1048576) };
    prevCpu = cpus;
    if (process.platform !== "win32") s.load1 = Math.round(os.loadavg()[0] * 100) / 100;
    if (watchDir) { try { const st = fs.statfsSync(watchDir); s.diskFreeMiB = Math.round((st.bavail * st.bsize) / 1048576); } catch { /* unsupported */ } }
    if (process.platform === "darwin") {
      const [vm, sw, pressure, gpu] = await Promise.all([run("/usr/bin/vm_stat", []), run("/usr/sbin/sysctl", ["-n", "vm.swapusage"]), run("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"]), run("/usr/sbin/ioreg", ["-r", "-d", "1", "-c", "IOAccelerator"])]);
      Object.assign(s, parseVmStat(vm) || {});
      s.swapUsedMiB = parseSwapUsage(sw);
      // 1 normal, 2 warning, 4 critical (the level macOS itself acts on).
      s.memoryPressure = pressure ? Number(pressure.trim()) || null : null;
      s.gpuPct = parseGpuUtilisation(gpu);
    } else if (process.platform === "linux") {
      try { Object.assign(s, parseMeminfo(fs.readFileSync("/proc/meminfo", "utf8"))); } catch { /* none */ }
      try {
        const vm = fs.readFileSync("/proc/vmstat", "utf8");
        s.swapins = Number(/^pswpin (\d+)/m.exec(vm)?.[1]) || 0;
        s.swapouts = Number(/^pswpout (\d+)/m.exec(vm)?.[1]) || 0;
      } catch { /* none */ }
      try { s.memoryPressureAvg10 = Number(/some avg10=([\d.]+)/.exec(fs.readFileSync("/proc/pressure/memory", "utf8"))?.[1]); } catch { /* none */ }
    } else if (process.platform === "win32" && winLatest) {
      const w = winLatest;
      Object.assign(s, { cpuPct: w.cpuPct ?? s.cpuPct, availableMiB: w.availableMiB ?? null, commitPct: w.commitPct ?? null, pagesInPerSec: w.pagesInPerSec ?? null,
        pagingFilePct: w.pagingFilePct ?? null, gpuPct: w.gpu3dPct ?? null, gpuVideoDecodePct: w.gpuVideoDecodePct ?? null, remoteSession: w.remoteSession ?? null, remoteDesktopHost: w.remoteDesktopHost ?? null });
      if (lastDisplays !== null && w.displays !== undefined && w.displays !== lastDisplays) event("display-change", { displays: w.displays });
      if (lastRemote !== null && w.remoteDesktopHost !== undefined && w.remoteDesktopHost !== lastRemote) event(w.remoteDesktopHost ? "remote-desktop-started" : "remote-desktop-stopped");
      if (w.displays !== undefined) lastDisplays = w.displays;
      if (w.remoteDesktopHost !== undefined) lastRemote = w.remoteDesktopHost;
      s.displays = w.displays ?? null;
    }
    latest = s;
    write(s);
  }
  sample();
  const timer = setInterval(sample, intervalMs);
  timer.unref?.();
  return {
    latest: () => latest,
    events: () => events.slice(),
    event,
    stop() {
      stopped = true;
      clearInterval(timer);
      if (winProc && winProc.exitCode === null) { try { winProc.kill(); } catch { /* gone */ } }
    },
  };
}

// Read a monitor file (and its rotated part) back.
export function readSystemFile(file) {
  const out = [];
  for (const f of [`${file}.1`, file]) {
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, "utf8").split("\n")) { try { if (line.trim()) out.push(JSON.parse(line)); } catch { /* partial line */ } }
  }
  return out;
}

function delta(list, key) {
  const v = list.map((s) => s[key]).filter(Number.isFinite);
  return v.length >= 2 ? Math.max(0, v.at(-1) - v[0]) : null;
}

// Join the system samples to the minutes of an endurance run. External load is the
// computer's total processor use minus SentriFace Live and the synthetic laboratory,
// in percent of one core. Positive values mean something else was using the computer.
export function attributeMinutes(windows, samples) {
  const sys = samples.filter((s) => s.type === "sample");
  return windows.map((w) => {
    const from = Date.parse(w.at);
    const to = from + (w.seconds || 60) * 1000;
    const inside = Number.isFinite(from) ? sys.filter((s) => s.wall >= from && s.wall <= to) : [];
    const avg = (k) => { const v = inside.map((s) => s[k]).filter(Number.isFinite); return v.length ? Math.round((10 * v.reduce((a, b) => a + b, 0)) / v.length) / 10 : null; };
    const max = (k) => { const v = inside.map((s) => s[k]).filter(Number.isFinite); return v.length ? Math.max(...v) : null; };
    const cores = inside[0]?.cores ?? null;
    const cpu = avg("cpuPct");
    const totalCorePct = cpu !== null && cores ? cpu * cores : null;
    const external = totalCorePct === null ? null : Math.max(0, Math.round(totalCorePct - (w.appTreeCpu || 0) - (w.labCpu || 0)));
    return { minute: w.minute, samples: inside.length, systemCpuPct: cpu, externalCpuCorePct: external, availableMiB: avg("availableMiB"), minAvailableMiB: max("availableMiB") === null ? null : Math.min(...inside.map((s) => s.availableMiB).filter(Number.isFinite)),
      memoryPressureMax: max("memoryPressure"), swapUsedMiB: max("swapUsedMiB"), pagesInPerSec: avg("pagesInPerSec"), gpuPct: avg("gpuPct"),
      swapOutsInMinute: delta(inside, "swapouts"), swapInsInMinute: delta(inside, "swapins") };
  });
}
