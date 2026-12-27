#!/usr/bin/env node
// Build the self-contained offline HTML engineering report for SL-A01a.
//   node bench/report.mjs --summary summary-all.json --shots DIR --out report.html --revision SHA
//     [--hosted windows=FILE,macos=FILE,linux=FILE] [--compare windows=DIR,...] [--endurance windows=DIR,...] [--hosted-shots DIR]
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { hostedSections, loadHosted } from "./report-hosted.mjs";

const { values: o } = parseArgs({ options: { summary: { type: "string" }, shots: { type: "string" }, out: { type: "string" }, revision: { type: "string", default: "" }, hosted: { type: "string", default: "" }, compare: { type: "string", default: "" }, endurance: { type: "string", default: "" }, "hosted-shots": { type: "string", default: "" } } });
const H = loadHosted(o);
const S = JSON.parse(fs.readFileSync(o.summary, "utf8"));
const esc = (v) => String(v ?? "—").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const C = S.configs;
const png = (name, dir = o.shots) => {
  const file = path.join(dir, `${name}.png`);
  return fs.existsSync(file) ? `data:image/png;base64,${fs.readFileSync(file).toString("base64")}` : null;
};
const video = fs.existsSync(path.join(o.shots, "walkthrough.mp4")) ? `data:video/mp4;base64,${fs.readFileSync(path.join(o.shots, "walkthrough.mp4")).toString("base64")}` : null;

function bars(title, rows, unit, { max = null, limit = null, color = "#0b6e62" } = {}) {
  const w = 640; const rowH = 26; const left = 200; const h = rows.length * rowH + 40;
  const top = max ?? Math.max(...rows.map((r) => r[1] ?? 0), limit ?? 0) * 1.1;
  const x = (v) => left + ((w - left - 60) * v) / top;
  let g = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>`;
  rows.forEach(([label, v, c], i) => {
    const y = 20 + i * rowH;
    g += `<text x="${left - 8}" y="${y + 15}" text-anchor="end" class="l">${esc(label)}</text>`;
    if (v === null || v === undefined) { g += `<text x="${left + 4}" y="${y + 15}" class="m">not executed</text>`; return; }
    g += `<rect x="${left}" y="${y + 3}" width="${Math.max(1, x(v) - left)}" height="16" rx="3" fill="${c || color}"/><text x="${x(v) + 6}" y="${y + 15}" class="v">${esc(v)} ${unit}</text>`;
  });
  if (limit) g += `<line x1="${x(limit)}" x2="${x(limit)}" y1="12" y2="${h - 14}" stroke="#b3261e" stroke-dasharray="4 3"/><text x="${x(limit)}" y="${h - 2}" text-anchor="middle" class="t">target ${limit} ${unit}</text>`;
  return `<figure>${g}</svg><figcaption>${esc(title)}</figcaption></figure>`;
}

function line(title, points, unit, color = "#2b5c9e") {
  const w = 640; const h = 200; const l = 50; const b = 30;
  const ys = points.map((p) => p[1]);
  const min = Math.min(...ys) * 0.95; const max = Math.max(...ys) * 1.05;
  const X = (i) => l + ((w - l - 20) * i) / Math.max(1, points.length - 1);
  const Y = (v) => h - b - ((h - b - 20) * (v - min)) / Math.max(1e-9, max - min);
  const d = points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ");
  return `<figure><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>
  <line x1="${l}" x2="${w - 20}" y1="${h - b}" y2="${h - b}" stroke="#ccc"/><text x="${l - 6}" y="${Y(max) + 4}" text-anchor="end" class="t">${max.toFixed(1)}</text><text x="${l - 6}" y="${Y(min) + 4}" text-anchor="end" class="t">${min.toFixed(1)}</text>
  <path d="${d}" fill="none" stroke="${color}" stroke-width="2"/><text x="${l}" y="${h - 8}" class="t">minute 1</text><text x="${w - 20}" y="${h - 8}" text-anchor="end" class="t">minute ${points.length}</text>
  </svg><figcaption>${esc(title)} (${esc(unit)})</figcaption></figure>`;
}

const cfg = (k) => C[k] || {};
const mtx = [["1 × 720p25 (5 runs)", "matrix-1x720p25-h264-retina"], ["2 × 720p25", "matrix-2x720p25-h264-retina"], ["4 × 720p25 (5 runs)", "matrix-4x720p25-h264-retina"],
  ["1 × 1080p25", "matrix-1x1080p25-h264-retina"], ["2 × 1080p25", "matrix-2x1080p25-h264-retina"], ["4 × 1080p25 (5 runs)", "matrix-4x1080p25-h264-retina"],
  ["1 × 720p30", "matrix-1x720p30-h264-retina"], ["2 × 1080p30", "matrix-2x1080p30-h264-retina"], ["4 × 720p15", "matrix-4x720p15-h264-retina"]];
const engines = [["1 × 720p25", "1x720p25"], ["4 × 720p25", "4x720p25"], ["4 × 1080p25", "4x1080p25"]];
const stab = S.stability.find((s) => s.name.includes("1080p25") && s.windows?.every((w) => w.deliveredFpsMean)) || S.stability[0];
const fault = S.faults.at(-1);
const shots = [
  ["02-grid-4x1080p-dark", "Four synthetic 1080p cameras, dark appearance"], ["02-grid-4x1080p-light", "The same workspace in the light appearance"],
  ["03-grid-2-dark", "Two-camera layout"], ["04-single-camera-dark", "One-camera layout"], ["05-tile-full-screen-dark", "A camera in full screen"],
  ["08-reconnecting-tile-dark", "A source stopped: that tile reconnects while the others keep playing"], ["09-unsupported-and-empty-dark", "H.265 stream that this computer cannot decode, with H.264 guidance, and empty positions"],
  ["06-locked-dark", "Locked: video hidden"], ["07-manage-cameras-dark", "Administrator camera management"], ["01-start-screen-light", "Start screen of the demonstration session"],
  ["10-narrow-window-light", "820 × 560 window: the sidebar becomes an icon rail"],
];

// Per-environment results: C container, W hosted Windows, M hosted macOS, L hosted Linux.
const accept = [
  ["Delivered frames ≥ 95%, up to 4 × 720p and 2 × 1080p", "PASS · 100%", "PASS", "PARTIAL · one 2 × 1080p25 run 94.8%", "PASS"],
  ["Delivered frames ≥ 95% at 4 × 1080p25", "PASS · 100%", "PARTIAL · median 99.2%, one run in five 87.6%", "PARTIAL · median 95.6%, runs at 81% and 94%", "FAIL · 52%, CPU-bound"],
  ["Frame interval p95 ≤ 1.5 × nominal at 4 × 1080p25", `PASS · ${esc(cfg("matrix-4x1080p25-h264-retina").intervalP95)} ms`, "PARTIAL · 47.5 ms median, 70.3 ms in one run", "FAIL · 93.1 ms median", "FAIL · 80.0 ms"],
  ["Latency p95 ≤ 500 ms at 4 × 1080p25 (≤ 96 ms up to 4 × 720p everywhere)", `PASS · ${esc(cfg("matrix-4x1080p25-h264-retina").latencyP95)} ms`, "PARTIAL · 415 ms median, 793 ms in one run", "PARTIAL · 460 ms median, 731 ms in one run", "FAIL · 840 ms"],
  ["Reconnection ≤ 10 s after recovery", `PASS · ≤ ${(fault.workerKill.recoveryMs / 1000).toFixed(1)} s`, "PASS · ≤ 5.9 s", "PASS · ≤ 6.0 s", "PASS · ≤ 5.9 s"],
  ["Lock hides video ≤ 100 ms", `PASS · ${fault.lockCycles.lockToHiddenMax} ms`, "PASS · 28.9 ms", "PASS · 34.2 ms", "PASS · 32.9 ms"],
  ["Zero host crashes", "PASS", "PASS", "PASS", "PASS"],
  ["Zero surviving workers after shutdown", "PASS", "PASS", "PASS", "PASS"],
  ["Worker memory growth ≤ 5% over one hour", `FAIL · +${stab.workerGrowth.growthPct}% in ${stab.minutes} min (+0.4 MiB)`, ...["windows", "macos", "linux"].map((k) => { const e = H[k]?.endurance; if (!e) return "NOT EXECUTED"; return `${e.workerGrowth.growthPct <= 5 && e.minutes >= 60 ? "PASS" : e.minutes >= 60 ? "FAIL" : "PARTIAL"} · ${e.workerGrowth.growthPct > 0 ? "+" : ""}${e.workerGrowth.growthPct}% in ${e.minutes} min`; })],
  ["M3 ≤ 600 MiB at 4 × 1080p", "NOT EXECUTED", "—", "NOT EXECUTED · virtual M1 679 MiB working set", "—"],
  ["Hardware decoding shown by OS telemetry", "NOT EXECUTED", "NOT EXECUTED · counters, 0 samples", "NOT EXECUTED", "NOT EXECUTED"],
  ["H.265 Main / Main 10", "FAIL · no decoder, guidance shown", "FAIL · no decoder, guidance shown", "PASS · 25 fps, p95 ≤ 26 ms", "FAIL · no decoder, guidance shown"],
  ["WebGL painter comparison", "NOT EXECUTED · WebGL off", H.windows?.painter.webgl?.inUse === "webgl" ? "EXECUTED · software WebGL slower than 2D" : "NOT EXECUTED", H.macos?.painter.webgl?.inUse === "webgl" ? "EXECUTED · see painter table" : "NOT EXECUTED", "NOT EXECUTED · WebGL off"],
  ["MJPEG", "NOT EXECUTED · lab interop", "NOT EXECUTED", "NOT EXECUTED", "NOT EXECUTED"],
  ["Edge interaction regression ≤ 15%", "NOT EXECUTED · SL-A02", "—", "—", "—"],
];
const tone = { PASS: "pass", FAIL: "fail", PARTIAL: "part", "NOT EXECUTED": "ne", EXECUTED: "pass" };
const cell = (v) => { const k = Object.keys(tone).find((x) => v.startsWith(x)); return k ? `<span class="${tone[k]}">${k}</span>${esc(v.slice(k.length))}` : esc(v); };

const archSvg = `<svg viewBox="0 0 760 250" role="img" aria-label="Process architecture"><title>Process architecture</title>
<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#1c1c1a"/></marker></defs>
<rect x="10" y="20" width="140" height="70" rx="8" class="crit"/><text x="80" y="50" class="b">RTSP cameras</text><text x="80" y="70" class="s">untrusted</text>
<rect x="190" y="20" width="160" height="70" rx="8" class="warn"/><text x="270" y="45" class="b">Camera workers</text><text x="270" y="63" class="s">Rust · retina · one each</text><text x="270" y="79" class="s">no files · bounded queue</text>
<rect x="390" y="20" width="160" height="70" rx="8" class="box"/><text x="470" y="45" class="b">Electron main</text><text x="470" y="63" class="s">policy · sessions</text><text x="470" y="79" class="s">10 bridge operations</text>
<rect x="590" y="20" width="160" height="70" rx="8" class="info"/><text x="670" y="45" class="b">Sandboxed renderer</text><text x="670" y="63" class="s">React · Mantine</text><text x="670" y="79" class="s">no Node · strict CSP</text>
<rect x="590" y="150" width="160" height="70" rx="8" class="box"/><text x="670" y="178" class="b">WebCodecs decode</text><text x="670" y="196" class="s">Canvas 2D · frame closed</text>
<rect x="390" y="150" width="160" height="70" rx="8" class="box"/><text x="470" y="178" class="b">Configuration</text><text x="470" y="196" class="s">cameras · layout only</text>
<line x1="150" y1="55" x2="188" y2="55" stroke="#1c1c1a" marker-end="url(#a)"/><text x="169" y="47" class="s">TCP</text>
<line x1="350" y1="55" x2="388" y2="55" stroke="#1c1c1a" marker-end="url(#a)"/><text x="369" y="47" class="s">pipe</text>
<line x1="550" y1="55" x2="588" y2="55" stroke="#1c1c1a" marker-end="url(#a)"/><text x="569" y="47" class="s">port</text>
<line x1="670" y1="90" x2="670" y2="148" stroke="#1c1c1a" marker-end="url(#a)"/>
<line x1="470" y1="90" x2="470" y2="148" stroke="#1c1c1a" marker-end="url(#a)"/>
</svg>`;

const t = (cells, head = false) => `<tr>${cells.map((c) => (head ? `<th>${c}</th>` : `<td>${c}</td>`)).join("")}</tr>`;
const html = `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src data:">
<title>SentriFace Live · SL-A01a engineering report</title><style>
:root{--ink:#1c1c1a;--muted:#5c5c57;--line:#e2e2de;--bg:#f5f5f4;--surface:#fff;--accent:#0a5f55;--soft:#e3f1ee}
*{box-sizing:border-box}body{margin:0;font:15px/1.55 -apple-system,"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1080px;margin:0 auto;padding:28px 20px 80px}h1{font-size:26px;margin:0 0 6px;color:var(--accent)}h2{font-size:19px;margin:36px 0 10px;padding-top:14px;border-top:1px solid var(--line)}
h3{font-size:16px;margin:22px 0 8px}.lede{color:var(--muted);margin:0 0 18px}.verdict{background:var(--soft);border:1px solid #9fd8cc;border-radius:12px;padding:14px 18px;margin:16px 0}
.verdict strong{font-size:17px}.banner{background:#fbf0d9;border:1px solid #e9cf96;border-radius:10px;padding:10px 14px;font-size:13.5px}
table{width:100%;border-collapse:collapse;background:var(--surface);font-size:13.5px;margin:10px 0 18px;display:block;overflow-x:auto}th,td{border:1px solid var(--line);padding:7px 9px;text-align:left;vertical-align:top}th{background:#f3f1ec}
.pass{color:#1f7a3d;font-weight:650}.fail{color:#b3261e;font-weight:650}.part{color:#8a5a00;font-weight:650}.ne{color:#5c5c57;font-weight:650}
figure{margin:14px 0;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px}figure svg,figure img,figure video{width:100%;height:auto;display:block;border-radius:6px}
figcaption{font-size:13px;color:var(--muted);margin-top:6px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}
svg text{font:12px -apple-system,"Segoe UI",system-ui,sans-serif;fill:#1c1c1a}svg .l{font-size:12px}svg .v{font-size:11.5px;fill:#5c5c57}svg .m{fill:#8a5a00;font-style:italic}svg .t{font-size:11px;fill:#5c5c57}
svg .b{font-weight:650;text-anchor:middle;font-size:13px}svg .s{text-anchor:middle;font-size:11px;fill:#5c5c57}svg .box{fill:#fff;stroke:#1c1c1a}svg .crit{fill:#fbe9e7;stroke:#b3261e}svg .warn{fill:#fbf0d9;stroke:#8a5a00}svg .info{fill:#e6eef9;stroke:#2b5c9e}
code{font:12.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:#efede7;padding:1px 4px;border-radius:4px}ul{padding-left:20px}
@media (max-width:640px){body{font-size:14px}main{padding:16px 12px 60px}h1{font-size:22px}}@media print{figure,table{break-inside:avoid}}
</style></head><body><main>
<h1>SentriFace Live · SL-A01a engineering report</h1>
<p class="lede">Hosted synthetic media prototype · ${esc(S.generatedAt.slice(0, 10))} · code revision <code>${esc(o.revision)}</code></p>
<p class="banner">Synthetic streams only. Measured on GitHub-hosted Windows Server 2025, macOS 15 (virtual M1) and Ubuntu 24.04 runners and on one Linux x86-64 engineering container. None of these is a physical Windows 11 PC with Intel integrated graphics or the Apple M3 8 GB, and only the macOS runner has a GPU. These results do not qualify physical hardware, hardware H.264 decoding, physical cameras, glass-to-glass latency or installed firewall enforcement.</p>
<div class="verdict"><strong>Verdict B · Promising, specific engineering gaps remain.</strong><br>The prototype runs end to end on Windows, macOS and Linux: real RTSP over TCP, a sandboxed retina worker per camera, WebCodecs and Canvas 2D. Up to four 720p feeds and two 1080p feeds play at full frame rate with source-to-render latency p95 under 100 ms on every platform, lock hides video within 35 ms, recovery after an outage takes at most 6 s and no process survives quitting. Gaps: four 1080p feeds exceed the small hosted machines with software decoding (Windows four of five runs inside the targets, macOS uneven, Linux half the frames dropped), hardware decoding is not shown by OS telemetry anywhere, H.265 decodes only on macOS, and the M3 memory figure and physical hardware are untested.</div>

<h2>What was built</h2>
<ul><li>Electron 45.8.2 host on <code>app://live</code>: strict CSP, in-memory session, denied permissions and navigation, ten validated bridge operations.</li>
<li>Rust camera worker per camera with retina 0.4.21 (selected) and a test-only FFmpeg remux engine; bounded queue, loopback IP-literal destinations, secrets on stdin only, OS restrictions.</li>
<li>React 19 and Mantine 9.3 interface on SentriFace Edge's r4 tokens: layouts, full screen, states, lock, demonstration session, camera management, light and dark.</li>
<li>Synthetic lab: MediaMTX on loopback (RTSP over TCP only) and generators that stamp wall-clock time and frame counters into every frame.</li>
<li>Unit tests, a real-window smoke test, the bench harness, launchers for PowerShell and POSIX shells, a CI workflow and continuity records.</li></ul>

<h2>Architecture</h2><figure>${archSvg}<figcaption>Process architecture. Camera bytes are parsed only in a worker; the renderer receives encoded frames over a per-tile MessagePort.</figcaption></figure>

<h2>Screenshots and walkthrough</h2><p class="lede">Captured from the running application with <code>webContents.capturePage()</code>. Every picture is a synthetic test pattern.</p>
${video ? `<figure><video controls muted playsinline src="${video}"></video><figcaption>Silent walkthrough: session start, layouts 2 → 1 → 4, full screen, lock and unlock (captured at a few frames per second, so motion looks stepped).</figcaption></figure>` : ""}
<div class="grid">${shots.map(([n, cap]) => { const src = png(n); return src ? `<figure><img src="${src}" alt="${esc(cap)}" loading="lazy"><figcaption>${esc(cap)}</figcaption></figure>` : ""; }).join("")}</div>
${o["hosted-shots"] ? `<h3>On hosted runners</h3><div class="grid">${o["hosted-shots"].split(",").map((spec) => { const [label, dir] = spec.split("="); return [["02-grid-4x1080p-dark", "four 1080p cameras"], ["09-unsupported-and-empty-dark", "H.265 and empty positions"]].map(([n, cap]) => { const src = png(n, dir); return src ? `<figure><img src="${src}" alt="${esc(`${label}: ${cap}`)}" loading="lazy"><figcaption>${esc(`${label}: ${cap}`)}</figcaption></figure>` : ""; }).join(""); }).join("")}</div>` : ""}

<h2>Platform acceptance</h2>
<table>${t(["Platform", "Build", "Unit tests", "Smoke", "Measured", "Notes"], true)}
${t(["Linux x86-64 container", "Yes", "PASS", "PASS", "Full matrix, engines, codecs, faults, painter, 25-min stability", "No GPU, Chromium OS sandbox off, Xvfb"])}
${t(["Hosted Windows Server 2025 x64", "Yes", "PASS", "PASS", "Full matrix, engines, codecs, faults, painter, 15- and 60-min stability, GPU telemetry", "Hyper-V video, no GPU. Not Windows 11, not an iGPU"])}
${t(["Hosted macOS 15, virtual M1", "Yes", "PASS", "PASS", "Same", "3 vCPU, 7 GiB, paravirtual Metal. Not the M3"])}
${t(["Hosted Ubuntu 24.04 x64", "Yes", "PASS", "PASS", "Same", "No GPU, Chromium OS sandbox active"])}
${t(["Physical Windows 11 iGPU PC and Apple M3 8 GB", "—", "NOT EXECUTED", "NOT EXECUTED", "NOT EXECUTED", "SL-A01b"])}</table>
<h3>Targets</h3><table>${t(["Target", "Container", "Windows (hosted)", "macOS (hosted)", "Linux (hosted)"], true)}${accept.map(([a, ...cells]) => t([esc(a), ...cells.map(cell)])).join("")}</table>

${hostedSections({ H, esc, t, bars, line })}

<h2>Container performance</h2>
${bars("Source-to-render latency p95, retina, H.264 High", mtx.map(([l, k]) => [l, cfg(k).latencyP95]), "ms", { limit: 500 })}
${bars("Live CPU (whole process tree, % of one core)", mtx.map(([l, k]) => [l, cfg(k).treeCpu]), "%", { color: "#2b5c9e" })}
${bars("Lab CPU for the same runs (generators, encoders, MediaMTX; excluded from Live)", mtx.map(([l, k]) => [l, cfg(k).labCpu]), "%", { color: "#9a9a94" })}
${bars("Live memory (PSS, whole tree)", mtx.map(([l, k]) => [l, cfg(k).treeMemMiB]), "MiB", { color: "#8a5a00", limit: 600 })}
<table>${t(["Configuration", "Runs", "Delivered / source fps", "Dropped", "Latency p50 / p95", "Interval p95", "Live CPU", "Live PSS", "Renderer PSS", "Workers", "First frame"], true)}
${mtx.map(([l, k]) => { const c = cfg(k); return t([l, c.reps, `${c.deliveredFpsMin} / ${c.sourceFps}`, `${c.droppedPctMax}%`, `${c.latencyP50} / ${c.latencyP95} ms`, `${c.intervalP95} ms`, `${c.treeCpu}%`, `${c.treeMemMiB} MiB`, `${c.rendererMemMiB} MiB`, `${c.workersCpu}% · ${c.workersMemMiB} MiB`, `${c.firstFrameMs} ms`]); }).join("")}</table>
<p>About 450 MiB of the renderer's PSS is shared memory allocated as soon as decoding starts on this software path, even with one 720p camera (JS heap 17 MiB). Whether the hardware path behaves differently is the main memory question for SL-A01b.</p>

<h2>Container engine comparison</h2>
${bars("Latency p95 by engine", engines.flatMap(([l, k]) => [[`retina ${l}`, cfg(`enginecore-retina-${k}-h264-high`).latencyP95, "#0b6e62"], [`FFmpeg ${l}`, cfg(`enginecore-ffmpeg-${k}-h264-high`).latencyP95, "#8a5a00"]]), "ms")}
<table>${t(["Configuration", "Engine", "Latency p50 / p95", "Worker CPU", "Worker memory", "Live CPU"], true)}
${engines.flatMap(([l, k]) => ["retina", "ffmpeg"].map((e) => { const c = cfg(`enginecore-${e}-${k}-h264-high`); return t([l, e === "retina" ? "retina" : "FFmpeg CLI remux", `${c.latencyP50} / ${c.latencyP95} ms`, `${c.workersCpu}%`, `${c.workersMemMiB} MiB`, `${c.treeCpu}%`]); })).join("")}</table>
<p><strong>Selected: retina.</strong> About 80 ms lower latency at every load, first frame about 1.1 s sooner on average (median 1147 versus 2300 ms over randomised GOP phases), 2 to 4 MiB instead of 24 to 61 MiB per camera, one process, and credentials without command-line exposure. B-frame streams added about 160 ms on both engines. H.265 Main and Main 10 were ingested by both engines but cannot be decoded without hardware here; the tile shows H.264 guidance. MJPEG was not executed (lab interop).</p>

<h2>Container stability and recovery</h2>
${stab ? line(`Live tree memory over ${stab.minutes} minutes, 4 × ${stab.preset}`, stab.windows.map((w) => [w.minute, w.appTreeMemMiB]), "MiB PSS") + line("Worst-tile latency p95 per minute", stab.windows.map((w) => [w.minute, w.latencyP95Max]), "ms", "#0b6e62") : ""}
<table>${t(["Scenario", "Result"], true)}
${t(["Source stopped 5 s", `Recovered ${fault.interrupt5s.recoveryAfterSourceMs} ms after it returned; other tile kept playing`])}
${t(["Source stopped 60 s", `Recovered ${fault.interrupt60s.recoveryAfterSourceMs} ms after it returned`])}
${t(["Source restarted", `${fault.sourceRestart.recoveryAfterSourceMs} ms`])}
${t(["Worker killed", `${fault.workerKill.recoveryMs} ms (6068 ms before the backoff fix)`])}
${t(["Renderer crash", `Reloaded behind the lock, no stale video. Chromium reported the crash ${Math.round(fault.rendererCrash.phases?.goneMs ?? 0)} ms after it was forced in this container; Live's reload then took about 0.35 s`])}
${t(["10 lock cycles", `p50 ${fault.lockCycles.lockToHiddenP50} ms, max ${fault.lockCycles.lockToHiddenMax} ms, ${fault.lockCycles.canvasesWhileLockedTotal} canvases while locked`])}
${t(["20 layout and 20 full-screen changes", `p50 ${fault.churn.layoutP50} / ${fault.churn.fullscreenP50} ms, streaming afterwards`])}
${t(["Inactivity lock with frames flowing", `Locked ${S.idle[0]?.lockedAfterMs} ms after the last input (limit ${S.idle[0]?.idleLimitSeconds} s); also at the default 5 minutes during a 4-stream run`])}
${t(["Six launches", `Ready-to-show ${S.launchCycles[0]?.map((r) => r.readyToShowMs).join(", ")} ms; shutdown ${S.launchCycles[0]?.map((r) => r.shutdownMs).join(", ")} ms; zero survivors`])}</table>

<h2>Security findings</h2><ul>
<li>Verified: no secret in worker command line or environment, no credential in host output, only configuration files written, zero canvases while locked, inactivity measured from input only, packaged launch refused.</li>
<li>Implemented, unit-tested: CSP, origin and asset rules (including encoded traversal), permission denial, bridge validation, IP-literal destination policy, framing limits.</li>
<li>Worker restrictions reported by every Linux worker: no file writes, no core dumps, fd limit, exit with host, no new privileges, not dumpable, 2 GiB address space. Windows job object and macOS limits are implemented but not executed.</li>
<li>Requires installed-build qualification: OS firewall rules, signed binaries, Electron fuses, Windows standard-user runs.</li></ul>

<h2>Defects found and fixed</h2><table>${t(["Defect", "Fix and evidence"], true)}
${t(["Encoded <code>%2e%2e</code> asset paths normalised instead of refused", "Refused; regression test failed before"])}
${t(["Network data directories accepted on POSIX", "Raw value checked; regression test failed before"])}
${t(["H.265 CRA key frames not recognised: 0 of 76 frames delivered", "NAL-type check added; Rust regression test"])}
${t(["Delivered fps under-reported (22 of 25)", "Uses report timestamps; regression test failed before"])}
${t(["FFmpeg child and shared pages mis-accounted", "Children counted, Linux PSS"])}
${t(["Worker crash waited the full 5 s backoff (6.07 s)", "Backoff resets on success (2.07 s); regression test failed before"])}
${t(["WebGL fallback reported as WebGL", "Painter in use reported"])}
${t(["Narrow window scrollbar and clipped dots", "Automatic icon rail"])}
${t(["Hosted: Electron 45 runtime not downloaded by <code>npm ci</code>", "Explicit install step in setup and CI"])}
${t(["Hosted: bench messages over stdout lost on Windows", "Private named pipe or Unix socket (D-L18)"])}
${t(["Hosted: smoke failed on non-root Linux (worker environment unreadable)", "Unreadable non-dumpable worker accepted as the stronger outcome"])}
${t(["Hosted: retina H.265 key frames without VPS/SPS/PPS, so no H.265 frame decoded on macOS", "Parameter sets prepended; Rust regression test"])}
${t(["Hosted: one short stall froze a tile for up to a GOP", "Host in-flight 24 frames, decoder backlog 12 (D-L17)"])}
${t(["Hosted: the bench's synchronous PowerShell call caused the Windows drops it measured", "Asynchronous child lookup"])}
${t(["Hosted: generator and renderer clocks drifted on macOS", "Latency on the wall clock"])}
${t(["Hosted: the WebGL comparison always used Canvas 2D (painter requested before the session; canvas reused after a 2D context)", "Painter written into the saved workspace; fresh canvas per painter; smoke check of the painter in use"])}
${t(["Synthetic labels wrapped onto the next row", "Clipped to the frame"])}</table>

<h2>Remaining limitations and hardware-dependent gates</h2><ul>
<li>Physical Windows 11 with Intel integrated graphics and the Apple M3 8 GB: 4 × 1080p targets with hardware decoding, OS decode telemetry, the 600 MiB M3 figure, H.265 on Windows, 24-hour run.</li>
<li>Hosted runner hardware varies between jobs (Windows ran on AMD EPYC 9V45 and on the slower EPYC 7763); single hosted runs are indicative, not qualification.</li>
<li>macOS 4 × 1080p frame pacing (interval p95 93 ms) needs profiling on the M3.</li>
<li>Physical cameras, ONVIF, USB capture, MJPEG, glass-to-glass latency, firewall enforcement, packaging and signing.</li>
<li>Edge integration is proposed architecture only. Owner decisions D1 to D18 remain open.</li></ul>

<h2>Recommended next assignment</h2>
<p><strong>SL-A01b · physical Windows 11 and Apple M3 qualification</strong> (issue #4). Acceptance: every target PASS or FAIL on both machines, hardware decoding shown by OS telemetry, H.265 policy decided, the M3 memory figure measured as footprint, 60-minute stability, raw records preserved on <code>evidence/sl-a01b</code>.</p>
<p class="lede">Generated by <code>bench/report.mjs</code> from ${S.recordCount} container records and ${Object.values(H).reduce((a, h) => a + (h.S.recordCount || 0), 0)} hosted records plus the hosted painter and endurance records.</p>
</main></body></html>`;
fs.writeFileSync(o.out, html);
console.log(`wrote ${o.out} (${(html.length / 1024).toFixed(0)} KiB)`);
