#!/usr/bin/env node
// Test-only (readiness R1b): runs Windows Complete in this process with the fixture bench. In the
// full stage's first attempt, codecs stops before measuring (a retry candidate) and then the storage
// guard cancels the attempt during faults; storage recovers right after. Prints the outcome as JSON.
//   node tests/fixtures/cancel-then-retry.mjs <empty results folder>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const R = path.resolve(process.argv[2]);
Object.assign(process.env, {
  SFL_RESULTS_DIR: R, SFL_QUALIFY_NO_GPU_PROBE: "1", SFL_BENCH_SCRIPT: path.join(ROOT, "tests", "fixtures", "fake-bench.mjs"), SFL_CAMPAIGN_ANY_PLATFORM: "1",
  SFL_CAMPAIGN_RETRY_DELAY_MS: "10", SFL_FAKE_BENCH_COUNTER: path.join(R, "counter"), SFL_QUALIFY_GUARD_MS: "200", SFL_FAKE_TELEMETRY: "1",
  SFL_FAKE_BENCH: "codecs=fail-transient-once,faults=hang",
});
const { runCampaign } = await import("../../qualify/campaign.mjs");
let phase = 0;
const timer = setInterval(() => {
  for (const d of fs.readdirSync(R).filter((x) => x.endsWith("-full"))) {
    let s;
    try { s = JSON.parse(fs.readFileSync(path.join(R, d, "session.json"), "utf8")); } catch { continue; }
    if (phase === 0 && s.steps.find((x) => x.id === "faults")?.status === "running") { process.env.SFL_QUALIFY_SIMULATE_FREE_MIB = "100"; phase = 1; }
    if (phase === 1 && s.status === "cancelled") { delete process.env.SFL_QUALIFY_SIMULATE_FREE_MIB; process.env.SFL_FAKE_BENCH = "codecs=fail-transient-once"; phase = 2; }
  }
}, 50);
const c = await runCampaign({ preset: "windows-complete" });
clearInterval(timer);
const full = c.stages.find((s) => s.id === "full");
const first = JSON.parse(fs.readFileSync(path.join(full.sessions[0], "session.json"), "utf8"));
console.log(JSON.stringify({ phase, first: { status: first.status, cancelReason: first.cancelReason ?? null }, status: c.status, verdict: c.verdict, stopRequested: c.stopRequested ?? null, full: { result: full.result, attempts: full.attempts, sessions: full.sessions.length },
  later: c.stages.filter((s) => ["hour", "day"].includes(s.id)).map((s) => s.status), verified: c.verification?.ok ?? false }));
process.exit(0);
