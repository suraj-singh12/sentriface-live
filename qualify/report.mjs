// Owner qualification report: one self-contained offline HTML file (no scripts,
// no network). Built from the sanitized results and records.
import fs from "node:fs";
import path from "node:path";
import { LIMITS, recordMetrics } from "./acceptance.mjs";

export const STYLE = `
:root{--ink:#1c1c1a;--muted:#5c5c57;--line:#e2e2de;--bg:#f5f5f4;--surface:#fff;--accent:#0a5f55;--soft:#e3f1ee}
@media (prefers-color-scheme:dark){:root{--ink:#ecece8;--muted:#a8a8a2;--line:#33332f;--bg:#161615;--surface:#1f1f1d;--accent:#5cc2b2;--soft:#1d302c}svg text{fill:#ecece8!important}th{background:#262624!important}}
*{box-sizing:border-box}body{margin:0;font:15px/1.55 -apple-system,"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1060px;margin:0 auto;padding:26px 18px 70px}h1{font-size:25px;margin:0 0 4px;color:var(--accent)}h2{font-size:19px;margin:34px 0 10px;padding-top:14px;border-top:1px solid var(--line)}h3{font-size:16px;margin:20px 0 8px}
.lede{color:var(--muted);margin:0 0 14px}.verdict{display:flex;gap:14px;align-items:center;background:var(--soft);border:1px solid #9fd8cc;border-radius:12px;padding:14px 16px;margin:14px 0}
.verdict .b{font-size:18px;padding:6px 12px}.banner{border-radius:10px;padding:10px 14px;font-size:13.5px;background:#fbf0d9;border:1px solid #e9cf96;color:#3d2f0b}
table{width:100%;border-collapse:collapse;background:var(--surface);font-size:13.5px;margin:8px 0 16px;display:block;overflow-x:auto}th,td{border:1px solid var(--line);padding:7px 9px;text-align:left;vertical-align:top}th{background:#f3f1ec;white-space:nowrap}
.b{display:inline-block;border-radius:999px;padding:2px 9px;font-weight:650;font-size:12.5px;white-space:nowrap}.pass{background:#e1f3e6;color:#1f6b38}.fail{background:#fbe3e0;color:#a12117}.part{background:#fbefd6;color:#7d5200}.uns{background:#e8e6f6;color:#463b8f}.nt{background:#ececea;color:#4a4a46}.blk{background:#fde7d4;color:#8a3d00}
figure{margin:12px 0;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px}figure svg,figure img{width:100%;height:auto;display:block;border-radius:6px}figcaption{font-size:13px;color:var(--muted);margin-top:6px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}.facts div{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:9px 11px}.facts b{display:block;font-size:12px;color:var(--muted);font-weight:600}
svg text{font:12px -apple-system,"Segoe UI",system-ui,sans-serif;fill:#1c1c1a}svg .v{fill:#5c5c57}svg .m{fill:#8a5a00;font-style:italic}svg .t{font-size:11px;fill:#5c5c57}.legend{display:flex;gap:14px;font-size:12.5px;color:var(--muted);margin-top:6px}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
ol,ul{padding-left:20px}td small{color:var(--muted)}
@media (max-width:640px){table.stack,table.stack tbody,table.stack tr,table.stack td{display:block;width:100%}table.stack tr:first-child{display:none}table.stack tr{border:1px solid var(--line);border-radius:10px;margin:0 0 10px;padding:4px 0;background:var(--surface)}table.stack td{border:0;padding:4px 10px}table.stack td::before{content:attr(data-l);display:block;font-size:11.5px;color:var(--muted);font-weight:600}}code{font:12.5px ui-monospace,Menlo,Consolas,monospace}@media (max-width:640px){body{font-size:14px}main{padding:14px 10px 50px}h1{font-size:21px}.verdict{flex-direction:column;align-items:flex-start}}@media print{figure,table{break-inside:avoid}}
`;

export const esc = (v) => String(v ?? "—").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const TONE = { PASS: "pass", FAIL: "fail", PARTIAL: "part", UNSUPPORTED: "uns", "NOT TESTED": "nt", BLOCKED: "blk", INTERRUPTED: "blk", REHEARSAL: "uns" };
export const badge = (s) => `<span class="b ${TONE[s] || "nt"}">${esc(s)}</span>`;
export const t = (cells, head = false) => `<tr>${cells.map((c) => (head ? `<th>${c}</th>` : `<td>${c}</td>`)).join("")}</tr>`;
// A table that becomes labelled cards on narrow screens.
export function stack(head, rows) {
  const plain = head.map((h) => String(h).replace(/<[^>]+>/g, ""));
  return `<table class="stack">${t(head, true)}${rows.map((cells) => `<tr>${cells.map((c, i) => `<td data-l="${esc(plain[i])}">${c}</td>`).join("")}</tr>`).join("")}</table>`;
}
const parts = (c) => [["delivery", c.delivery], ["smoothness", c.interval], ["latency", c.latency]].filter(([, s]) => s !== "PASS").map(([n, s]) => `${n} ${s}`).join(", ");
const fmt = (v, unit = "") => (v === null || v === undefined || Number.isNaN(v) ? "—" : `${v}${unit}`);

export function bars(title, rows, unit, { limit = null, limitLabel = "target", max = null, color = "#0b6e62" } = {}) {
  if (!rows.length) return "";
  const w = 640; const rowH = 26; const left = 150; const h = rows.length * rowH + 40;
  const top = (max ?? Math.max(...rows.map((r) => r[1] ?? 0), limit ?? 0) * 1.12) || 1;
  const x = (v) => left + ((w - left - 70) * v) / top;
  let g = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>`;
  rows.forEach(([label, v, c], i) => {
    const y = 18 + i * rowH;
    g += `<text x="${left - 8}" y="${y + 15}" text-anchor="end" class="l">${esc(label)}</text>`;
    if (v === null || v === undefined) { g += `<text x="${left + 4}" y="${y + 15}" class="m">not measured</text>`; return; }
    g += `<rect x="${left}" y="${y + 3}" width="${Math.max(1, x(v) - left)}" height="16" rx="3" fill="${c || color}"/><text x="${x(v) + 6}" y="${y + 15}" class="v">${esc(v)} ${esc(unit)}</text>`;
  });
  if (limit) g += `<line x1="${x(limit)}" x2="${x(limit)}" y1="10" y2="${h - 16}" stroke="#b3261e" stroke-dasharray="4 3"/><text x="${x(limit)}" y="${h - 3}" text-anchor="middle" class="t">${esc(limitLabel)} ${esc(limit)} ${esc(unit)}</text>`;
  return `<figure>${g}</svg><figcaption>${esc(title)}</figcaption></figure>`;
}

export function line(title, series, unit) {
  const pts = series.flatMap((s) => s.points.map((p) => p[1])).filter(Number.isFinite);
  if (pts.length < 2) return "";
  const w = 640; const h = 210; const l = 54; const b = 30;
  const min = Math.min(...pts) * 0.95; const max = Math.max(...pts) * 1.05 || 1;
  const n = Math.max(...series.map((s) => s.points.length));
  const X = (i) => l + ((w - l - 20) * i) / Math.max(1, n - 1);
  const Y = (v) => h - b - ((h - b - 16) * (v - min)) / Math.max(1e-9, max - min);
  let g = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><line x1="${l}" x2="${w - 20}" y1="${h - b}" y2="${h - b}" stroke="#ccc"/>`;
  g += `<text x="${l - 6}" y="${Y(max) + 4}" text-anchor="end" class="t">${max.toFixed(1)}</text><text x="${l - 6}" y="${Y(min) + 4}" text-anchor="end" class="t">${min.toFixed(1)}</text>`;
  for (const s of series) {
    const d = s.points.map((p, i) => (Number.isFinite(p[1]) ? `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p[1]).toFixed(1)}` : "")).join(" ");
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2"/>`;
  }
  g += `<text x="${l}" y="${h - 8}" class="t">minute 1</text><text x="${w - 20}" y="${h - 8}" text-anchor="end" class="t">minute ${n}</text></svg>`;
  const legend = series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
  return `<figure>${g}${legend}<figcaption>${esc(title)} (${esc(unit)})</figcaption></figure>`;
}

function png(file) {
  try { return `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`; } catch { return null; }
}

const PLAIN = {
  PASS: "This computer met every target that was tested.",
  FAIL: "At least one target was not met. The sections below show which, by how much and the likely cause.",
  PARTIAL: "Not a pass: some targets were met only in part, could not be measured conclusively, or were not part of this test.",
  BLOCKED: "The test could not run: the compatibility check found a missing requirement.",
  "NOT TESTED": "Nothing was measured.",
};

export function renderReport({ results, records, screenshotsDir }) {
  const ev = results.evaluation;
  const f = results.computer?.facts || {};
  const cap = ev.capacity;
  const scen = records.filter((r) => r.grid).map(recordMetrics);
  const durationMin = results.startedAt && results.finishedAt ? Math.round((Date.parse(results.finishedAt) - Date.parse(results.startedAt)) / 60000) : null;
  // Same rule as the "uninterrupted" check (console, SentriFace Live and whole-computer monitors).
  const slept = ev.checks.find((c) => c.id === "uninterrupted")?.state === "BLOCKED";
  const statusNote = (slept ? `<p class="banner warn">The computer went to sleep or locked during this test. Measurements around it are not reliable; run the test again with automatic sleep and the screen lock turned off.</p>` : "") + (results.status === "completed" ? "" : `<p class="banner warn">This test ended early (${esc(results.status)}). Every measurement taken before it stopped is included; untested items are marked NOT TESTED.</p>`);
  const gpuDevices = (f.gpu?.gpu || []).map((d) => `vendor 0x${Number(d.vendorId).toString(16)}, device 0x${Number(d.deviceId).toString(16)}${d.active ? " (active)" : ""}${d.driverVersion ? `, driver ${d.driverVersion}` : ""}`).join("; ") || "not reported";
  const fs4 = cap.find((c) => c.key === "4x1080p25");
  const incomplete = (ev.incomplete || []).filter((c) => c.state !== "FAIL");
  const summary = [
    PLAIN[ev.verdict] || "",
    incomplete.length ? `Still needed for a full qualification: ${incomplete.map((c) => c.title.replace(/ \(.*\)$/, "")).join("; ")}.` : "",
    ev.recommended,
    fs4 ? `With four 1080p cameras SentriFace Live used ${fmt(fs4.treeCpu, "%")} CPU and ${fmt(fs4.treeMemMiB, " MiB")} memory (${esc(fs4.memoryBasis)}); the synthetic camera laboratory used another ${fmt(fs4.labCpu, "%")} CPU.` : "",
  ].filter(Boolean);

  const pacing = scen.filter((m) => m.name.startsWith("pacing-"));
  const pacingRows = ["immediate", "vsync"].map((p) => {
    const rs = pacing.filter((m) => m.presentation === p);
    if (!rs.length) return null;
    const med = (k) => { const v = rs.map((m) => m[k]).filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; };
    return t([p === "vsync" ? "Once per display refresh" : "As soon as decoded (default)", rs.length, fmt(med("deliveredFps")), fmt(med("droppedPct"), "%"), fmt(med("intervalP95"), " ms"), fmt(med("intervalP99"), " ms"), fmt(med("latencyP95"), " ms"), fmt(med("treeCpu"), "%")]);
  }).filter(Boolean);
  const sub = scen.filter((m) => m.name.startsWith("substream-"));
  const replay = scen.filter((m) => m.labMode === "replay");
  const mj = scen.filter((m) => m.name.startsWith("mjpeg-"));
  const webgl = scen.filter((m) => m.name.startsWith("renderer-"));
  const hw = records.filter((r) => r.name?.startsWith("hw-"));
  const dec = f.gpu?.decoders || {};
  const stab = records.find((r) => r.name?.startsWith("stability-") && r.windows?.length);
  const w = stab?.windows || [];
  const shots = screenshotsDir && fs.existsSync(screenshotsDir) ? fs.readdirSync(screenshotsDir).filter((x) => x.endsWith(".png")).slice(0, 8) : [];
  const failed = ev.checks.filter((c) => ["FAIL", "PARTIAL", "BLOCKED"].includes(c.state));

  return `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>SentriFace Live qualification report · ${esc(results.title)}</title><style>${STYLE}</style></head><body><main>
<h1>SentriFace Live qualification report</h1>
<p class="lede">${esc(results.title)} · ${esc((results.startedAt || "").slice(0, 16).replace("T", " "))} UTC${durationMin !== null ? ` · ${durationMin} min` : ""} · revision <code>${esc(String(results.revision).slice(0, 12))}</code></p>
${statusNote}
<p class="banner">Synthetic test cameras only, generated on this computer. Latency is measured from frame creation to painting (source to render), not from a real camera lens to the screen. These are owner results; an engineer reviews them before they count as evidence.</p>
<div class="verdict">${badge(ev.verdict)}<div>${summary.map(esc).join("<br>")}</div></div>

<h2>This computer</h2>
<div class="facts">
<div><b>System</b>${esc(f.platform === "darwin" ? "macOS" : f.platform === "win32" ? "Windows" : f.platform)} ${esc(f.arch)}, kernel ${esc(f.osRelease)}</div>
<div><b>Processor</b>${esc(f.cpuModel)}, ${esc(f.cores)} cores</div>
<div><b>Memory</b>${esc(f.memGiB)} GB</div>
<div><b>Free storage</b>${esc(f.diskFreeGiB)} GB</div>
<div><b>Power</b>${f.onBattery === null || f.onBattery === undefined ? "not reported" : f.onBattery ? "battery" : "mains"}</div>
<div><b>Graphics</b>${esc(gpuDevices)}</div>
<div><b>Chromium video decoding</b>${esc(f.gpu?.featureStatus?.video_decode)}</div>
<div><b>Test</b>${esc(results.profile)}${results.options?.webgl ? " with WebGL comparison" : ""}, ${esc(results.recordCount)} measurements</div>
</div>

<h2>Results against the targets</h2>
${stack(["Target", "Result", "Measured", "Limit", "Notes"], ev.checks.map((c) => [`<b>${esc(c.title)}</b>`, badge(c.state), esc(c.value), esc(c.limit), esc(c.detail)]))}

<h2>Camera capacity</h2>
<p class="lede">Main streams, H.264, cameras generated live with timestamps. Medians over repetitions of the worst camera in each run.</p>
${stack(["Cameras", "Runs", "Result", "Delivered fps", "Dropped", "Interval p50 / p95 / p99", "Latency p50 / p95 / p99", "First frame", "CPU app · lab", "Memory", "Full screen fps"],
  cap.map((c) => [`<b>${c.cams} × ${c.preset}</b>`, c.runs, `${badge(c.overall)}${parts(c) ? `<br><small>${esc(parts(c))}</small>` : ""}`, `${fmt(c.deliveredFps)} of ${c.fps}`, fmt(c.droppedPct, "%"),
  `${fmt(c.intervalP50)} / ${fmt(c.intervalP95)} / ${fmt(c.intervalP99)} ms <small>limit ${c.intervalLimit}</small>`, `${fmt(c.latencyP50)} / ${fmt(c.latencyP95)} / ${fmt(c.latencyP99)} ms`, fmt(c.firstFrameMs, " ms"),
  `${fmt(c.treeCpu, "%")} · ${fmt(c.labCpu, "%")}`, `${fmt(c.treeMemMiB, " MiB")} <small>${esc(c.memoryBasis)}</small>`, fmt(c.fullscreenFps)]))}
<div class="grid">
${bars("Delivered frame rate as a share of the source", cap.map((c) => [`${c.cams} × ${c.preset}`, c.deliveredRatio === null ? null : Math.round(c.deliveredRatio * 1000) / 10]), "%", { limit: 95, max: 105 })}
${bars("Latency p95 (source to render)", cap.map((c) => [`${c.cams} × ${c.preset}`, c.latencyP95]), "ms", { limit: LIMITS.latencyP95Ms, color: "#2b5c9e" })}
${bars("Frame interval p95", cap.map((c) => [`${c.cams} × ${c.preset}`, c.intervalP95]), "ms", { limit: cap.find((c) => c.fps === 25)?.intervalLimit, limitLabel: "limit at 25 fps", color: "#6a4c93" })}
${bars("CPU: SentriFace Live (100% = one core)", cap.map((c) => [`${c.cams} × ${c.preset}`, c.treeCpu]), "%", { color: "#0b6e62" })}
${bars("CPU: synthetic laboratory, not part of Live", cap.map((c) => [`${c.cams} × ${c.preset}`, c.labCpu]), "%", { color: "#9a9a94" })}
${bars("Memory: every SentriFace Live process", cap.map((c) => [`${c.cams} × ${c.preset}`, c.treeMemMiB]), "MiB", { limit: f.platform === "darwin" ? LIMITS.m3TreeMiB : null, limitLabel: "M3 target", color: "#8a5a00" })}
</div>

<h2>Hardware decoding evidence</h2>
<p class="lede">A hardware-decoding PASS needs operating-system decoder telemetry: the GPU Video Decode engine of SentriFace Live's own processes busy while that codec was measured. Decoding with the hardware-only preference is necessary but not proof, and what the browser engine advertises is not evidence at all. H.264 and H.265 are judged separately.</p>
${stack(["Codec", "Result", "Evidence", "Notes", "Advertised (not evidence)"], ["hw-h264", "hw-h265"].map((id) => {
  const c = ev.checks.find((x) => x.id === id) || { state: "NOT TESTED" };
  const d = dec[id === "hw-h264" ? "H.264 High 1080p" : "H.265 Main"] || {};
  const adv = d["prefer-hardware"] === undefined ? "—" : d["prefer-hardware"] ? "hardware decoder advertised" : d["no-preference"] ? "software only" : "not supported";
  return [`<b>${id === "hw-h264" ? "H.264" : "H.265"}</b>`, badge(c.state), esc(c.value), esc(c.detail), esc(adv)];
}))}
${results.telemetry ? `<p class="lede">Decoder telemetry: ${results.telemetry.available ? `${esc(results.telemetry.decodeSamples)} samples, peak ${esc(results.telemetry.decodePeakPct)}% (all processes)` : "counters not available"}; adapters: ${esc((results.telemetry.adapters || []).map((a) => a.Name).join(", ") || "—")}.</p>` : `<p class="lede">No decoder telemetry was collected${f.platform === "darwin" ? ": macOS offers none without administrator rights, so hardware decoding on a Mac stays unverified by this kit" : ""}.</p>`}
${hw.filter((r) => r.grid).length ? `<table>${t(["Hardware-only run", "Delivered fps", "Latency p95", "App CPU", "GPU use"], true)}${hw.filter((r) => r.grid).map(recordMetrics).map((m) => t([esc(m.name), fmt(m.deliveredFps), fmt(m.latencyP95, " ms"), fmt(m.treeCpu, "%"), fmt(m.gpuUtilizationPct, "%")])).join("")}</table>` : ""}

${pacingRows.length || sub.length || replay.length || mj.length || webgl.length ? `<h2>Experiments (measurements only)</h2><p class="lede">These have no acceptance target of their own. They show which settings suit this computer and are never counted as main-stream results.</p>` : ""}
${pacingRows.length ? `<h3>Frame pacing · four 1080p cameras</h3><table>${t(["Painting", "Runs", "Delivered fps", "Dropped", "Interval p95", "Interval p99", "Latency p95", "App CPU"], true)}${pacingRows.join("")}</table>` : ""}
${sub.length ? `<h3>Grid substream · four cameras, 640 × 360 in the grid, 1080p main stream when full screen</h3><table>${t(["Run", "Grid fps", "Dropped", "Interval p95", "Latency p95", "App CPU", "Memory", "Full screen fps", "Switch to main / back"], true)}${sub.map((m) => t([esc(m.name), fmt(m.deliveredFps), fmt(m.droppedPct, "%"), fmt(m.intervalP95, " ms"), fmt(m.latencyP95, " ms"), fmt(m.treeCpu, "%"), fmt(m.treeMemMiB, " MiB"), fmt(m.fullscreenFps), `${fmt(m.substreamSwitch?.toMainMs, " ms")} / ${fmt(m.substreamSwitch?.toSubMs, " ms")}`])).join("")}</table>` : ""}
${replay.length ? `<h3>Pre-encoded fixtures · four 1080p cameras with almost no laboratory load</h3><p class="lede">Delivery and smoothness only: the fixtures were made earlier, so latency cannot be measured. Not comparable with the live results above for latency.</p><table>${t(["Run", "Delivered fps", "Dropped", "Interval p95", "App CPU", "Lab CPU", "Memory"], true)}${replay.map((m) => t([esc(m.name), fmt(m.deliveredFps), fmt(m.droppedPct, "%"), fmt(m.intervalP95, " ms"), fmt(m.treeCpu, "%"), fmt(m.labCpu, "%"), fmt(m.treeMemMiB, " MiB")])).join("")}</table>` : ""}
${mj.length ? `<h3>MJPEG</h3><table>${t(["Run", "Delivered fps", "Dropped", "Interval p95", "Latency p95", "App CPU"], true)}${mj.map((m) => t([esc(m.name), fmt(m.deliveredFps), fmt(m.droppedPct, "%"), fmt(m.intervalP95, " ms"), fmt(m.latencyP95, " ms"), fmt(m.treeCpu, "%")])).join("")}</table>` : ""}
${webgl.length ? `<h3>WebGL painter comparison</h3><table>${t(["Run", "Painter in use", "Delivered fps", "Interval p95", "Latency p95", "Memory"], true)}${webgl.map((m) => t([esc(m.name), esc(m.painter), fmt(m.deliveredFps), fmt(m.intervalP95, " ms"), fmt(m.latencyP95, " ms"), fmt(m.treeMemMiB, " MiB")])).join("")}</table>` : ""}

${w.length ? `<h2>Stability timeline</h2><p class="lede">${w.length} minutes with four ${esc(stab.preset)} cameras. Growth compares the first and last three minutes.</p>
<div class="grid">
${line("Worker memory, four cameras", [{ name: "acceptance basis", color: "#0b6e62", points: w.map((x) => [x.minute, x.workersMemMiB]) }, { name: "private", color: "#2b5c9e", points: w.map((x) => [x.minute, x.workersPrivateMiB]) }], "MiB")}
${line("SentriFace Live memory", [{ name: "all processes", color: "#8a5a00", points: w.map((x) => [x.minute, x.appTreeMemMiB]) }], "MiB")}
${line("Delivered frame rate (mean of cameras)", [{ name: "fps", color: "#0b6e62", points: w.map((x) => [x.minute, x.deliveredFpsMean]) }], "fps")}
${line("Latency p95 (worst camera)", [{ name: "ms", color: "#2b5c9e", points: w.map((x) => [x.minute, x.latencyP95Max]) }], "ms")}
${line("Renderer memory and script heap", [{ name: "renderer process", color: "#6a4c93", points: w.map((x) => [x.minute, x.rendererMemMiB]) }, { name: "script heap", color: "#9a9a94", points: w.map((x) => [x.minute, x.rendererHeapMiB]) }], "MiB")}
${results.systemMinutes?.length ? line("Other load on this computer (everything except SentriFace Live and the laboratory, including the system's display work)", [{ name: "% of one core", color: "#b3261e", points: results.systemMinutes.map((x) => [x.minute, x.externalCpuCorePct]) }], "% of one core") : ""}
</div>
${stab.diagnostics?.belowMinimumCauses ? `<p class="lede">Minutes outside a target, with the explanation the measurements of that minute support: below minimum delivery ${esc(JSON.stringify(stab.diagnostics.belowMinimumCauses))}; frame interval over the limit ${esc(JSON.stringify(stab.diagnostics.intervalOverCauses))}; above the source rate ${esc(JSON.stringify(stab.diagnostics.aboveSourceCauses))}. "late" means every source frame reached the screen but later than real time; "catch-up" means that backlog was then shown faster than real time; "source-behind" means the synthetic laboratory itself fell behind. These labels explain; they do not change any target.</p>` : ""}
<table>${t(["Measure", "Value"], true)}
${t(["Worker memory growth (target basis)", esc(stab.workerGrowth ? `${stab.workerGrowth.firstMiB?.toFixed?.(1)} → ${stab.workerGrowth.lastMiB?.toFixed?.(1)} MiB (${stab.workerGrowth.growthPct}%)` : "—")])}
${t(["After warm-up (minutes 10–12 against the last three)", esc(stab.diagnostics?.workerGrowthAfterWarmup ? `${stab.diagnostics.workerGrowthAfterWarmup.growthPct}%` : "—")])}
${t(["Worker live heap growth", esc(stab.diagnostics?.workerHeapGrowth ? `${stab.diagnostics.workerHeapGrowth.growthPct}%` : "—")])}
${t(["Application memory growth", esc(stab.treeGrowth ? `${stab.treeGrowth.growthPct}%` : "—")])}
${t(["Stalls over 2 s · minutes without video", esc(stab.diagnostics ? `${stab.diagnostics.stallsOver2s} · ${stab.diagnostics.minutesWithoutVideo}` : "—")])}
${t(["Camera restarts", esc(Object.values(stab.restarts || {}).reduce((a, b) => a + b, 0))])}
${t(["Shutdown", esc(stab.end ? `${stab.end.shutdownMs} ms, ${stab.end.survivingProcesses} left over` : "—")])}</table>` : ""}

<h2>What did not pass, and why</h2>
${failed.length || ev.causes.length ? `<ul>${failed.map((c) => `<li>${badge(c.state)} <b>${esc(c.title)}</b>: ${esc(c.value)}${c.detail ? ` · ${esc(c.detail)}` : ""}</li>`).join("")}</ul>${ev.causes.length ? `<h3>Likely causes</h3><ul>${ev.causes.map((c) => `<li><b>${esc(c.config)}</b>: ${c.causes.map((x) => esc(String(x).replace(/\.$/, ""))).join("; ")}.</li>`).join("")}</ul>` : ""}` : "<p>Everything that was tested passed.</p>"}

<h2>Recommended operating configuration</h2>
<p>${esc(ev.recommended)}</p>

<h2>Not verified by this test</h2>
<ul>${ev.unverified.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>

<h2>Next steps</h2>
<ol>
<li>Keep the results ZIP that sits next to this report. It contains this report, the measurements (JSON and CSV) and the logs, with personal details removed.</li>
<li>Give the ZIP to the engineering agent working on SentriFace Live. It needs no explanation: the ZIP describes the computer, the test and the revision.</li>
${results.profile === "quick" ? "<li>When convenient, run the full performance qualification and then the one-hour stability test.</li>" : ""}
${results.profile === "full" ? "<li>Run the one-hour stability test next, then the 24-hour test overnight if you can leave the computer on mains power.</li>" : ""}
<li>Nothing was uploaded. The results stay in the kit folder until you delete them.</li>
</ol>

${shots.length ? `<h2>Screenshots</h2><div class="grid">${shots.map((s) => { const src = png(path.join(screenshotsDir, s)); return src ? `<figure><img src="${src}" alt="${esc(s)}"><figcaption>${esc(s.replace(/\.png$/, ""))} (synthetic test pattern)</figcaption></figure>` : ""; }).join("")}</div>` : ""}
<p class="lede">Generated by SentriFace Live's qualification kit from ${esc(results.recordCount)} measurement records.</p>
</main></body></html>`;
}
