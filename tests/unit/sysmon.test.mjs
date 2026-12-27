// Whole-computer load diagnostics: aggregates only, parsed from the system's own
// tools; sleep detection; attribution of other load; bounded files.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { attributeMinutes, cpuBusyPct, parseGpuUtilisation, parseMeminfo, parseSwapUsage, parseVmStat, readSystemFile, sleepGap, startSystemMonitor } from "../../qualify/sysmon.mjs";
import { rotatingLog } from "../../qualify/engine.mjs";
import { evaluate } from "../../qualify/acceptance.mjs";

test("macOS and Linux memory figures are parsed from vm_stat, sysctl and /proc", () => {
  const vm = `Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:                               10000.\nPages inactive:                           20000.\nPages speculative:                         1000.\nPages purgeable:                            500.\nPages occupied by compressor:              6400.\nSwapins:                                     12.\nSwapouts:                                    34.\nPageouts:                                     5.\n`;
  const v = parseVmStat(vm);
  assert.equal(v.availableMiB, Math.round((31500 * 16384) / 1048576));
  assert.equal(v.compressedMiB, 100);
  assert.equal(v.swapouts, 34);
  assert.equal(parseSwapUsage("total = 2048.00M  used = 513.25M  free = 1534.75M  (encrypted)"), 513.25);
  assert.deepEqual(parseMeminfo("MemTotal: 8000000 kB\nMemAvailable: 4194304 kB\nSwapTotal: 2097152 kB\nSwapFree: 1048576 kB\n"), { availableMiB: 4096, swapUsedMiB: 1024 });
  assert.equal(parseGpuUtilisation('"PerformanceStatistics" = {"Device Utilization %"=37,"Renderer Utilization %"=20}'), 37);
});

test("processor use and sleep gaps", () => {
  const a = [{ times: { user: 100, nice: 0, sys: 100, idle: 800, irq: 0 } }];
  const b = [{ times: { user: 200, nice: 0, sys: 200, idle: 1400, irq: 0 } }];
  assert.equal(cpuBusyPct(a, b), 25);
  assert.equal(sleepGap(0, 15_000, 10_000), null);
  assert.equal(sleepGap(0, 600_000, 10_000), 600, "a ten-minute gap is a sleep");
});

test("other load is the computer's total minus SentriFace Live and the laboratory", () => {
  const at = Date.parse("2026-12-27T10:00:00Z");
  const samples = [0, 10, 20, 30, 40, 50].map((s) => ({ type: "sample", wall: at + s * 1000, cores: 8, cpuPct: 25, availableMiB: 2000 + s }));
  const [m] = attributeMinutes([{ minute: 1, at: new Date(at).toISOString(), seconds: 60, appTreeCpu: 60, labCpu: 40 }], samples);
  assert.equal(m.externalCpuCorePct, 100, "25% of 8 cores = 200% of one core, minus 100% for Live and the lab");
  assert.equal(m.minAvailableMiB, 2000);
});

test("the monitor writes aggregates only and stays within its size bound", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-sysmon-"));
  const file = path.join(d, "system.jsonl");
  const m = startSystemMonitor({ file, intervalMs: 50, maxBytes: 600, watchDir: d });
  await new Promise((r) => setTimeout(r, 500));
  m.stop();
  const rows = readSystemFile(file);
  assert.ok(rows.length >= 2);
  assert.ok(fs.statSync(file).size <= 600);
  const text = fs.readFileSync(file, "utf8") + (fs.existsSync(`${file}.1`) ? fs.readFileSync(`${file}.1`, "utf8") : "");
  assert.ok(!text.includes(os.hostname()) && !text.includes(os.homedir()), "no computer name or home folder");
  // The first sample may have no processor interval yet (Windows counts processor time in 15.6 ms ticks, so a
  // reading taken right after the start can show no change and is recorded as null). Later samples have one.
  assert.ok(rows.filter((r) => r.type === "sample").some((r) => Number.isFinite(r.cpuPct)));
});

test("step logs rotate instead of growing without bound", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "sfl-log-"));
  const f = path.join(d, "x.log");
  const log = rotatingLog(f, 1000);
  for (let i = 0; i < 30; i++) log.write(Buffer.alloc(100, 65));
  log.end();
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(fs.statSync(f).size <= 1000 && fs.existsSync(`${f}.1`));
});

test("a lock or sleep recorded by SentriFace Live itself makes the run BLOCKED, never PASS", () => {
  const rec = { name: "stability-4x1080p25-60min", environment: {}, windows: [{ minute: 1, events: ["lock-screen"], at: "2026-12-27T10:00:00Z" }] };
  const e = evaluate([rec], { platform: "win32", arch: "x64" });
  assert.equal(e.checks.find((c) => c.id === "uninterrupted").state, "BLOCKED");
  const g = { name: "quick-1x720p25", environment: {}, grid: { tiles: {}, hostEvents: [{ kind: "display-added", wall: Date.now() }] } };
  const e2 = evaluate([g], { platform: "win32", arch: "x64" });
  assert.equal(e2.checks.find((c) => c.id === "uninterrupted").state, "PASS");
  assert.match(e2.checks.find((c) => c.id === "uninterrupted").detail, /display-added/, "display changes are reported");
  const e3 = evaluate([], { platform: "win32", arch: "x64", powerEvents: [{ kind: "suspend-gap", at: "2026-12-27T10:00:00Z" }] });
  assert.equal(e3.checks.find((c) => c.id === "uninterrupted").state, "BLOCKED");
});
