#!/usr/bin/env node
// Build the self-contained offline HTML engineering report for SL-A01a.
//   node bench/report.mjs --summary summary-all.json --shots DIR --out report.html --revision SHA
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values: o } = parseArgs({ options: { summary: { type: "string" }, shots: { type: "string" }, out: { type: "string" }, revision: { type: "string", default: "" } } });
const S = JSON.parse(fs.readFileSync(o.summary, "utf8"));
const esc = (v) => String(v ?? "—").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const C = S.configs;
const png = (name) => {
  const file = path.join(o.shots, `${name}.png`);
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

const accept = [
  ["Delivered frames ≥ 95% of source", "PASS", "100% in every configuration, including 4 × 1080p25 and 25 minutes of stability"],
  ["Frame interval p95 ≤ 1.5 × nominal", "PASS", `${esc(cfg("matrix-4x1080p25-h264-retina").intervalP95)} ms at 4 × 1080p25 (limit 60)`],
  ["Pipeline latency p95 ≤ 500 ms", "PASS", `${esc(cfg("matrix-4x1080p25-h264-retina").latencyP95)} ms median, ${esc(cfg("matrix-4x1080p25-h264-retina").latencyP95Worst)} ms worst at 4 × 1080p (source to render)`],
  ["Reconnection ≤ 10 s after recovery", "PASS", `${(fault.interrupt5s.recoveryAfterSourceMs / 1000).toFixed(2)} s (5 s outage), ${(fault.interrupt60s.recoveryAfterSourceMs / 1000).toFixed(2)} s (60 s), ${(fault.workerKill.recoveryMs / 1000).toFixed(2)} s (worker killed)`],
  ["Lock hides video ≤ 100 ms", "PASS", `max ${fault.lockCycles.lockToHiddenMax} ms over 10 cycles, zero canvases while locked`],
  ["Zero host crashes", "PASS", "None in any scenario"],
  ["Zero surviving workers after shutdown", "PASS", "0 in every run"],
  ["Worker memory growth ≤ 5% over one hour", "FAIL", `+${stab.workerGrowth.growthPct}% over ${stab.minutes} min (${stab.workerGrowth.firstMiB} → ${stab.workerGrowth.lastMiB} MiB total), flat from minute 10; 60 min not executed`],
  ["M3 ≤ 600 MiB at 4 × 1080p", "NOT EXECUTED", `No M3. Container reference ${esc(cfg("matrix-4x1080p25-h264-retina").treeMemMiB)} MiB PSS`],
  ["Edge interaction regression ≤ 15%", "NOT EXECUTED", "SL-A02"],
  ["Hosted Windows x64 / macOS Apple Silicon", "NOT EXECUTED", "Repository creation refused (HTTP 403): no runner"],
  ["Hardware decoding shown by telemetry", "NOT EXECUTED", "No GPU in the container"],
  ["H.265 Main / Main 10", "PARTIAL", "Ingested by both engines; not decodable without hardware; guidance shown"],
  ["MJPEG", "NOT EXECUTED", "Lab interop failure"],
  ["WebGL painter", "NOT EXECUTED", "WebGL disabled in the container"],
];
const tone = { PASS: "pass", FAIL: "fail", PARTIAL: "part", "NOT EXECUTED": "ne" };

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
<p class="banner">Synthetic streams only. All measurements come from one Linux x86-64 engineering container without a GPU, with software decoding and the Chromium OS sandbox disabled. They do not qualify Windows 11, Intel integrated graphics, the Apple M3 8 GB, hardware H.265, physical cameras, glass-to-glass latency or installed firewall enforcement.</p>
<div class="verdict"><strong>Verdict B · Promising, specific engineering gaps remain.</strong><br>The architecture works end to end: real RTSP over TCP, a sandboxed retina worker per camera, WebCodecs decode and Canvas 2D paint of 1, 2 and 4 moving 720p and 1080p feeds at full frame rate with no dropped frames, 80 ms p95 source-to-render latency at 4 × 1080p, lock within 33 ms and recovery within about 2 s. Gaps: no hosted Windows or macOS run (the repository could not be created), hardware decoding and H.265 unproven, renderer shared memory keeps the tree near 760 MiB on the software path, worker memory grew 9.1% (0.4 MiB) in 25 minutes.</div>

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

<h2>Platform acceptance</h2>
<table>${t(["Platform", "Build", "Unit tests", "Smoke", "Measured", "Notes"], true)}
${t(["Linux x86-64 container", "Yes", "PASS", "PASS", "Full matrix, engines, codecs, faults, 25-min stability", "No GPU, Chromium OS sandbox off, Xvfb"])}
${t(["Windows 11 / hosted Windows x64", "—", "NOT EXECUTED", "NOT EXECUTED", "NOT EXECUTED", "No repository, so no runner; SL-A01b"])}
${t(["macOS Apple Silicon (hosted or M3)", "—", "NOT EXECUTED", "NOT EXECUTED", "NOT EXECUTED", "Same"])}</table>
<h3>Targets</h3><table>${t(["Target", "Result", "Evidence"], true)}${accept.map(([a, r, e]) => t([esc(a), `<span class="${tone[r]}">${r}</span>`, e])).join("")}</table>

<h2>Performance</h2>
${bars("Source-to-render latency p95, retina, H.264 High", mtx.map(([l, k]) => [l, cfg(k).latencyP95]), "ms", { limit: 500 })}
${bars("Live CPU (whole process tree, % of one core)", mtx.map(([l, k]) => [l, cfg(k).treeCpu]), "%", { color: "#2b5c9e" })}
${bars("Lab CPU for the same runs (generators, encoders, MediaMTX; excluded from Live)", mtx.map(([l, k]) => [l, cfg(k).labCpu]), "%", { color: "#9a9a94" })}
${bars("Live memory (PSS, whole tree)", mtx.map(([l, k]) => [l, cfg(k).treeMemMiB]), "MiB", { color: "#8a5a00", limit: 600 })}
<table>${t(["Configuration", "Runs", "Delivered / source fps", "Dropped", "Latency p50 / p95", "Interval p95", "Live CPU", "Live PSS", "Renderer PSS", "Workers", "First frame"], true)}
${mtx.map(([l, k]) => { const c = cfg(k); return t([l, c.reps, `${c.deliveredFpsMin} / ${c.sourceFps}`, `${c.droppedPctMax}%`, `${c.latencyP50} / ${c.latencyP95} ms`, `${c.intervalP95} ms`, `${c.treeCpu}%`, `${c.treeMemMiB} MiB`, `${c.rendererMemMiB} MiB`, `${c.workersCpu}% · ${c.workersMemMiB} MiB`, `${c.firstFrameMs} ms`]); }).join("")}</table>
<p>About 450 MiB of the renderer's PSS is shared memory allocated as soon as decoding starts on this software path, even with one 720p camera (JS heap 17 MiB). Whether the hardware path behaves differently is the main memory question for SL-A01b.</p>

<h2>Engine comparison</h2>
${bars("Latency p95 by engine", engines.flatMap(([l, k]) => [[`retina ${l}`, cfg(`enginecore-retina-${k}-h264-high`).latencyP95, "#0b6e62"], [`FFmpeg ${l}`, cfg(`enginecore-ffmpeg-${k}-h264-high`).latencyP95, "#8a5a00"]]), "ms")}
<table>${t(["Configuration", "Engine", "Latency p50 / p95", "Worker CPU", "Worker memory", "Live CPU"], true)}
${engines.flatMap(([l, k]) => ["retina", "ffmpeg"].map((e) => { const c = cfg(`enginecore-${e}-${k}-h264-high`); return t([l, e === "retina" ? "retina" : "FFmpeg CLI remux", `${c.latencyP50} / ${c.latencyP95} ms`, `${c.workersCpu}%`, `${c.workersMemMiB} MiB`, `${c.treeCpu}%`]); })).join("")}</table>
<p><strong>Selected: retina.</strong> About 80 ms lower latency at every load, first frame about 1.1 s sooner on average (median 1147 versus 2300 ms over randomised GOP phases), 2 to 4 MiB instead of 24 to 61 MiB per camera, one process, and credentials without command-line exposure. B-frame streams added about 160 ms on both engines. H.265 Main and Main 10 were ingested by both engines but cannot be decoded without hardware here; the tile shows H.264 guidance. MJPEG was not executed (lab interop).</p>

<h2>Stability and recovery</h2>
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
${t(["Synthetic labels wrapped onto the next row", "Clipped to the frame"])}</table>

<h2>Remaining limitations and hardware-dependent gates</h2><ul>
<li>No GitHub repository, issues, PR or CI yet: delivered as a Git bundle with a bootstrap script.</li>
<li>Windows 11 and M3: frame delivery, latency, memory (600 MiB M3 figure), hardware decoding with telemetry, H.265, WebGL painter, 60-minute and 24-hour runs.</li>
<li>Physical cameras, ONVIF, USB capture, glass-to-glass latency, firewall enforcement, packaging and signing.</li>
<li>Edge integration is proposed architecture only.</li></ul>

<h2>Recommended next assignment</h2>
<p><strong>SL-A01b · physical Windows 11 and Apple M3 qualification</strong>, starting with one bounded hosted dispatch for Windows and macOS once the repository exists. Acceptance: every target PASS or FAIL on both machines, hardware decoding shown by OS telemetry, H.265 policy decided, renderer memory risk resolved or confirmed, 60-minute stability, raw records preserved on <code>evidence/sl-a01b</code>.</p>
<p class="lede">Generated from ${S.recordCount} measurement records by <code>bench/report.mjs</code>.</p>
</main></body></html>`;
fs.writeFileSync(o.out, html);
console.log(`wrote ${o.out} (${(html.length / 1024).toFixed(0)} KiB)`);
