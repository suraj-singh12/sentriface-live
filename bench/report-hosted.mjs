// Hosted-runner sections of the SL-A01a report. Reads the per-platform
// summaries (bench/aggregate.mjs output) and raw painter and endurance records.
import fs from "node:fs";
import path from "node:path";

export const PLATFORMS = [["windows", "Windows"], ["macos", "macOS"], ["linux", "Linux"]];

const parseMap = (s) => Object.fromEntries((s || "").split(",").filter(Boolean).map((kv) => kv.split("=")));
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

function rawRecords(dir, prefix) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith(".json")).sort().map((f) => readJson(path.join(dir, f)));
}

const tilesOf = (r) => Object.values(r.grid.tiles);
const worst = (r, k, fn = Math.max) => fn(...tilesOf(r).map((t) => t[k] ?? 0));
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = (v) => Math.round(v * 10) / 10;

export function loadHosted({ hosted, compare, endurance }) {
  const H = parseMap(hosted); const Cp = parseMap(compare); const E = parseMap(endurance);
  const out = {};
  for (const [key] of PLATFORMS) {
    if (!H[key]) continue;
    const S = readJson(H[key]);
    const painter = {};
    for (const kind of ["2d", "webgl"]) {
      const recs = rawRecords(Cp[key], `renderer-${kind}-`).filter((r) => r.ok && r.grid);
      if (!recs.length) continue;
      painter[kind] = {
        runs: recs.length, inUse: [...new Set(recs.map((r) => r.painterInUse || [...new Set(tilesOf(r).map((t) => t.painter))].join(",")))].join(","),
        fps: r1(median(recs.map((r) => worst(r, "deliveredFps", Math.min)))), dropped: r1(median(recs.map((r) => worst(r, "droppedPct")))),
        p95: Math.round(median(recs.map((r) => worst(r, "latencyP95")))), interval: r1(median(recs.map((r) => worst(r, "intervalP95")))),
        cpu: r1(median(recs.map((r) => r.grid.processes.appTree.cpuMean))), mem: Math.round(median(recs.map((r) => r.grid.processes.appTree.memMeanMiB))),
        cpuModel: recs[0].environment.cpuModel.trim(), revision: recs[0].environment.gitRevision.slice(0, 7),
      };
    }
    const end = rawRecords(E[key], "stability-")[0] || null;
    out[key] = { S, painter, endurance: end };
  }
  return out;
}

const fmt = (v, unit = "") => (v === null || v === undefined ? "—" : `${v}${unit}`);

export function hostedSections({ H, esc, t, bars, line }) {
  const keys = PLATFORMS.filter(([k]) => H[k]);
  if (!keys.length) return "";
  const cfg = (k, name) => H[k].S.configs[name] || {};
  const env = (k) => H[k].S.environment;
  const M = [["1 × 720p25", "matrix-1x720p25-h264-retina"], ["4 × 720p25", "matrix-4x720p25-h264-retina"], ["2 × 1080p25", "matrix-2x1080p25-h264-retina"], ["2 × 1080p30", "matrix-2x1080p30-h264-retina"], ["4 × 1080p25", "matrix-4x1080p25-h264-retina"]];
  const colors = { windows: "#2b5c9e", macos: "#0b6e62", linux: "#8a5a00" };
  let h = `<h2>Hosted runners</h2>
<p class="lede">GitHub-hosted virtual machines, synthetic lab on the same machine. Medians across repetitions of the worst tile per run.</p>
<table>${t(["Runner", "Machine", "Graphics (Chromium)", "Memory basis", "Revision"], true)}
${keys.map(([k, n]) => { const e = env(k); const d = H[k].S.diagnostics?.featureStatus || {}; return t([n, esc(`${e.cpuModel.trim()}, ${e.cpus} vCPU, ${e.totalMemGiB} GiB, OS ${e.release}`), esc(`video_decode ${d.video_decode}, webgl ${d.webgl}`), esc(cfg(k, "matrix-1x720p25-h264-retina").memoryBasis), `<code>${esc(e.gitRevision.slice(0, 7))}</code>`]); }).join("")}</table>`;
  h += bars("Latency p95 at 4 × 720p25 (retina, H.264 High)", keys.map(([k, n]) => [n, cfg(k, "matrix-4x720p25-h264-retina").latencyP95, colors[k]]), "ms", { limit: 500 });
  h += bars("Latency p95 at 4 × 1080p25 (median of five runs)", keys.map(([k, n]) => [n, cfg(k, "matrix-4x1080p25-h264-retina").latencyP95, colors[k]]), "ms", { limit: 500 });
  h += bars("Delivered fps at 4 × 1080p25 (source 25)", keys.map(([k, n]) => [n, cfg(k, "matrix-4x1080p25-h264-retina").deliveredFpsMin, colors[k]]), "fps", { limit: 23.75, max: 27 });
  h += `<table>${t(["Configuration", ...keys.map(([, n]) => `${n}: fps · dropped · p95 · interval p95`)], true)}
${M.map(([l, m]) => t([l, ...keys.map(([k]) => { const c = cfg(k, m); return c.reps ? `${c.deliveredFpsMin} · ${c.droppedPctMax}% · ${c.latencyP95} ms (worst ${c.latencyP95Worst}) · ${c.intervalP95} ms` : "—"; })])).join("")}</table>
<p>Four 1080p feeds are at the limit of these machines. Windows passed in four of five runs, the virtual M1 played unevenly (interval p95 above 60 ms), and the 4-vCPU Linux runner without a GPU dropped about half the frames. The lab's encoders used up to 1.8 cores of the same machine.</p>`;

  h += `<h3>Engines on hosted runners</h3><table>${t(["Configuration", ...keys.map(([, n]) => `${n}: retina / FFmpeg p95 · workers MiB`)], true)}
${[["1 × 720p25", "1x720p25"], ["4 × 720p25", "4x720p25"], ["4 × 1080p25", "4x1080p25"]].map(([l, s]) => t([l, ...keys.map(([k]) => { const a = cfg(k, `enginecore-retina-${s}-h264-high`); const b = cfg(k, `enginecore-ffmpeg-${s}-h264-high`); return `${fmt(a.latencyP95)} / ${fmt(b.latencyP95)} ms · ${fmt(a.workersMemMiB)} / ${fmt(b.workersMemMiB)}`; })])).join("")}</table>
<p>retina is lower in latency and worker memory on every runner. The selection stands.</p>`;

  h += `<h3>H.265 on hosted runners</h3><table>${t(["Runner", "Main", "Main 10"], true)}
${keys.map(([k, n]) => { const c = (name) => { const r = H[k].S.codecs.find((x) => x.name === name); const m = cfg(k, name); return r && r.decoded === false ? `not decodable (${esc(r.reason)}), guidance shown` : m.reps ? `${m.deliveredFpsMin} fps, p95 ${m.latencyP95} ms` : "—"; }; return t([n, `retina ${c("codec-h265-main-retina")}; FFmpeg ${c("codec-h265-main-ffmpeg")}`, `retina ${c("codec-h265-main10-retina")}; FFmpeg ${c("codec-h265-main10-ffmpeg")}`]); }).join("")}</table>`;

  h += `<h3>Painter comparison · 4 × 1080p25, three runs each</h3><table>${t(["Runner", "Painter requested", "Painter in use", "fps", "Dropped", "Latency p95", "Interval p95", "Live CPU", "Live memory", "CPU"], true)}
${keys.flatMap(([k, n]) => ["2d", "webgl"].map((kind) => { const p = H[k].painter[kind]; return p ? t([n, kind === "2d" ? "Canvas 2D" : "WebGL", esc(p.inUse), p.fps, `${p.dropped}%`, `${p.p95} ms`, `${p.interval} ms`, `${p.cpu}%`, `${p.mem} MiB`, esc(`${p.cpuModel} · ${p.revision}`)]) : ""; })).join("")}</table>`;

  h += `<h3>Faults, lock and lifecycle on hosted runners (2 × 720p25)</h3><table>${t(["Scenario", ...keys.map(([, n]) => n)], true)}`;
  const F = (k) => H[k].S.faults.at(-1);
  const rows = [
    ["Recovery after a 5 s outage", (f) => `${(f.interrupt5s.recoveryAfterSourceMs / 1000).toFixed(2)} s`],
    ["Recovery after a 60 s outage", (f) => `${(f.interrupt60s.recoveryAfterSourceMs / 1000).toFixed(2)} s`],
    ["Source restarted", (f) => `${f.sourceRestart.recoveryAfterSourceMs} ms`],
    ["Worker killed", (f) => `${(f.workerKill.recoveryMs / 1000).toFixed(2)} s`],
    ["Renderer crash: detected · reloaded behind lock", (f) => `${f.rendererCrash.phases?.goneMs} ms · ${f.rendererCrash.reloadMs} ms`],
    ["Lock to hidden, 10 cycles (max)", (f) => `${f.lockCycles.lockToHiddenMax} ms, ${f.lockCycles.canvasesWhileLockedTotal} canvases`],
    ["Shutdown · survivors", (f) => `${f.end.shutdownMs} ms · ${f.end.survivingProcesses}`],
  ];
  h += rows.map(([l, fn]) => t([l, ...keys.map(([k]) => fn(F(k)))])).join("");
  h += t(["Six launches: ready-to-show", ...keys.map(([k]) => { const v = H[k].S.launchCycles[0].map((r) => r.readyToShowMs); return `${Math.min(...v)}–${Math.max(...v)} ms`; })]);
  h += `</table>`;

  h += `<h3>Stability on hosted runners · 4 × 1080p25</h3><table>${t(["Runner", "Run", "Delivered fps per minute", "Latency p95 per minute", "Worker memory growth", "Tree growth", "Restarts"], true)}`;
  for (const [k, n] of keys) {
    for (const st of [H[k].S.stability[0], H[k].endurance].filter(Boolean)) {
      const w = st.windows;
      h += t([n, `${st.minutes} min`, `${Math.min(...w.map((x) => x.deliveredFpsMean))}–${Math.max(...w.map((x) => x.deliveredFpsMean))}`, `${Math.min(...w.map((x) => x.latencyP95Max))}–${Math.max(...w.map((x) => x.latencyP95Max))} ms`, `${st.workerGrowth.firstMiB} → ${st.workerGrowth.lastMiB} MiB (${st.workerGrowth.growthPct > 0 ? "+" : ""}${st.workerGrowth.growthPct}%)`, `${st.treeGrowth.growthPct > 0 ? "+" : ""}${st.treeGrowth.growthPct}%`, Object.values(st.restarts).reduce((a, b) => a + b, 0)]);
    }
  }
  h += `</table>`;
  for (const [k, n] of keys) {
    const st = H[k].endurance || H[k].S.stability[0];
    if (st) h += line(`${n}: worker memory over ${st.minutes} minutes, 4 × 1080p25`, st.windows.map((w) => [w.minute, w.workersMemMiB]), "MiB, four workers", colors[k]);
  }
  return h;
}
