#!/usr/bin/env node
// Build an owner qualification kit ZIP for one platform.
//   node scripts/kit/build-kit.mjs --platform darwin-arm64|win32-x64 --bin DIR --out DIR [--revision SHA]
// The kit is the tracked source of this revision, the platform's launchers, the
// prebuilt camera worker and probe (our own code, with SHA256SUMS) and a
// manifest. Node.js, Electron, FFmpeg and MediaMTX are not included: the kit
// downloads pinned, checksum-verified copies on first start.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { zipBuffers } from "../../qualify/zip.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { values: o } = parseArgs({ options: { platform: { type: "string" }, bin: { type: "string" }, out: { type: "string", default: "downloads" }, revision: { type: "string", default: "" } } });
const NAMES = { "darwin-arm64": "SentriFace-Live-Qualification-Kit-macOS-AppleSilicon", "win32-x64": "SentriFace-Live-Qualification-Kit-Windows-x64" };
const top = NAMES[o.platform];
if (!top) throw new Error("--platform must be darwin-arm64 or win32-x64");
const windows = o.platform === "win32-x64";
const exe = windows ? ".exe" : "";
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const revision = o.revision || execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();

// Tracked files with their modes.
const tracked = execFileSync("git", ["ls-files", "-s"], { cwd: ROOT, encoding: "utf8" }).trim().split("\n").map((l) => {
  const [meta, file] = l.split("\t");
  return { file, mode: meta.startsWith("100755") ? 0o755 : 0o644 };
});
const exclude = [/^\.github\//, /^tools\/linux-container\//, /^scripts\/github-bootstrap\.sh$/, windows ? /\.command$/ : /\.cmd$/, windows ? /^scripts\/kit\/bootstrap\.sh$/ : /^scripts\/kit\/bootstrap\.ps1$/];
const entries = tracked.filter((t) => !exclude.some((re) => re.test(t.file)) && fs.existsSync(path.join(ROOT, t.file)))
  .map((t) => ({ name: `${top}/${t.file}`, data: fs.readFileSync(path.join(ROOT, t.file)), mode: t.mode }));

// Prebuilt worker and probe.
const binDir = `kit/bin/${o.platform}`;
const sums = [];
for (const name of [`sentriface-live-camera${exe}`, `sentriface-live-probe${exe}`]) {
  const data = fs.readFileSync(path.join(o.bin, name));
  sums.push(`${sha(data)}  ${name}`);
  entries.push({ name: `${top}/${binDir}/${name}`, data, mode: 0o755 });
}
entries.push({ name: `${top}/${binDir}/SHA256SUMS`, data: Buffer.from(`${sums.join("\n")}\n`) });

const manifest = {
  kind: "sentriface-live-qualification-kit", platform: o.platform, revision, builtAt: new Date().toISOString(),
  includes: "tracked source of this revision, launchers for this platform, prebuilt camera worker and memory probe (built from worker/ at this revision)",
  downloadsOnFirstStart: { node: "24.24.0 from nodejs.org, SHA-256 pinned in the launcher", electron: "45.8.2 via npm, checksum-verified by its installer", npm: "packages pinned by package-lock.json with integrity hashes", lab: "FFmpeg and MediaMTX test-only binaries, SHA-256 pinned in lab/runtime.json" },
  binaries: Object.fromEntries(sums.map((l) => l.split(/\s+/).reverse())),
};
entries.push({ name: `${top}/kit/manifest.json`, data: Buffer.from(JSON.stringify(manifest, null, 1)) });
const quick = path.join(ROOT, "user-docs", "qualification", "QUICK-START.html");
if (fs.existsSync(quick)) entries.push({ name: `${top}/QUICK-START.html`, data: fs.readFileSync(quick) });
entries.push({ name: `${top}/READ-ME-FIRST.txt`, data: Buffer.from([
  "SentriFace Live qualification kit", "",
  windows ? "Everything, unattended (about 27 hours, one results ZIP at the end): double-click Run-Full-Qualification.cmd and press Enter. If Windows asks, choose Run (or More info, then Run anyway)." : "Everything for this Mac, unattended (about 20 minutes, one results ZIP at the end): right-click Run-Full-Qualification.command, choose Open, then Open again, and press Return.",
  windows ? "Individual tests: double-click Test-SentriFace-Live.cmd for the testing menu." : "Individual tests: right-click (or Control-click) Test-SentriFace-Live.command, choose Open, then Open again. Later you can double-click it.",
  "The first start downloads about 650 MB of pinned components into this folder (once). Nothing is installed elsewhere and no administrator password is needed.",
  "Open QUICK-START.html for the one-page guide, or user-docs/qualification/ for the full guides.",
  `Revision ${revision}.`, "",
].join(windows ? "\r\n" : "\n")) });

fs.mkdirSync(o.out, { recursive: true });
const zipPath = path.join(o.out, `${top}.zip`);
fs.writeFileSync(zipPath, zipBuffers(entries));
const zipSum = sha(fs.readFileSync(zipPath));
fs.writeFileSync(`${zipPath}.sha256`, `${zipSum}  ${path.basename(zipPath)}\n`);
console.log(JSON.stringify({ zip: zipPath, sha256: zipSum, files: entries.length, bytes: fs.statSync(zipPath).size }));
