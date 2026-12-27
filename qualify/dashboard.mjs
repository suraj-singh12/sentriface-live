// Executive dashboard for an unattended qualification run: one offline HTML file
// (no scripts, no network) at the top of the final results ZIP. Each stage's own
// detailed report sits next to it in stages/<stage>/report.html.
import { LIMITS, recordMetrics } from "./acceptance.mjs";
import { STYLE, badge, bars, esc, line, stack, t } from "./report.mjs";

const fmt = (v, unit = "") => (v === null || v === undefined || Number.isNaN(v) ? "—" : `${v}${unit}`);
const dur = (a, b) => (a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000)) : null);
const human = (min) => (min === null ? "—" : min >= 90 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);

const PLAIN = {
  PASS: "Every stage met every target it tested, with conclusive evidence.",
  FAIL: "At least one target was not met. The stage table and the diagnostics below show which, by how much and the likely cause.",
  PARTIAL: "Not a pass: some stages were interrupted, not run, inconclusive or only partly met their targets. Everything that was measured is included.",
  REHEARSAL: "A shortened rehearsal that checks the procedure only. It is not qualification evidence.",
};

export function renderDashboard({ results, stageResults, combined, records, preset }) {
  const f = results.computer?.facts || {};
  const sys = results.system || {};
  const stages = results.stages || [];
  const stab = records.filter((r) => r.name?.startsWith("stability-") && r.windows?.length).sort((a, b) => b.windows.length - a.windows.length);
  const longest = stab[0];
  const w = longest?.windows || [];
  const stageOf = (name) => Object.entries(stageResults).find(([k]) => k === name || k.startsWith(`${name}-`))?.[1];
  const minutes = (() => { for (const r of Object.values(stageResults)) if (r.systemMinutes?.length && r.systemMinutes.length === w.length) return r.systemMinutes; return []; })();
  const scen = records.filter((r) => r.grid).map(recordMetrics);
  const renderers = scen.filter((m) => m.name.startsWith("renderer-"));
  const checkIds = [...new Set(Object.values(stageResults).flatMap((r) => (r.evaluation?.checks || []).map((c) => c.id)))];
  const stageNames = Object.keys(stageResults);
  const cov = (refs) => refs.map((ref) => {
    const [sid, step] = ref.split(":");
    if (sid === "reused") { const e = (results.reused || []).find((x) => x.profile === step); return e ? `reused ${esc(e.profile)} ${badge(e.verdict)}` : `<small>no earlier ${esc(step)} results found</small>`; }
    const s = stages.find((x) => x.id === sid);
    if (!s) return "—";
    let state = s.result || s.status;
    if (step) {
      const r = stageOf(sid);
      const st = r?.steps?.find((x) => x.id === step);
      if (!st) return `${esc(sid)}: <small>not part of this run</small>`;
      state = st.status === "completed" ? s.result : st.status.toUpperCase();
    }
    return `${esc(sid)}${step ? ` › ${esc(step)}` : ""} ${badge(state)}`;
  }).join("<br>");
  const events = [...(sys.events || [])];
  const unverified = [...new Set([...(combined.unverified || []),
    "Physical security cameras, RTSP and ONVIF interoperability, USB capture devices and glass-to-glass latency (synthetic streams only)",
    ...(f.platform === "darwin" ? ["Hardware decoding on macOS: no decoder telemetry without administrator rights (the decoder observation is not proof)"] : []),
    ...(results.rehearsal ? ["Everything: this was a shortened rehearsal"] : [])])];

  return `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>SentriFace Live · ${esc(results.title)} qualification</title><style>${STYLE}</style></head><body><main>
<h1>SentriFace Live · ${esc(results.title)} qualification</h1>
<p class="lede">${esc((results.startedAt || "").slice(0, 16).replace("T", " "))} UTC · ${human(dur(results.startedAt, results.finishedAt))} · revision <code>${esc(String(results.revision).slice(0, 12))}</code> · ${esc(results.status)}</p>
${results.rehearsal ? `<p class="banner warn"><b>Rehearsal.</b> Every stage was shortened to check the procedure. Nothing here is qualification evidence.</p>` : ""}
<p class="banner">Synthetic test cameras only, generated on this computer. Latency is measured from frame creation to painting, not from a camera lens to the screen. These are owner results; an engineer reviews them before they count as evidence.</p>
<div class="verdict">${badge(results.evaluation.verdict)}<div>${esc(PLAIN[results.evaluation.verdict] || "")}<br>${esc(combined.recommended || "")}</div></div>

<h2>Stages</h2>
${stack(["Stage", "Status", "Result", "Time", "Attempts", "Details"], stages.map((s) => [`<b>${esc(s.label)}</b>`, esc(s.status), badge(s.result || "NOT TESTED"), human(dur(s.startedAt, s.finishedAt)), esc(s.attempts ?? (s.kind === "profile" ? 0 : 1)),
  `${esc([s.note, ...(s.detail || [])].filter(Boolean).join("; "))}${(s.sessions || []).length ? `<br><small>Report: ${(s.sessions || []).map((_, i) => `stages/${esc(s.sessions.length > 1 ? `${s.id}-${i + 1}` : s.id)}/report.html`).join(", ")}</small>` : ""}`]))}

<h2>What was covered</h2>
${stack(["Capability", "Where it was tested"], (preset.coverage || []).map(([what, refs]) => [esc(what), cov(refs)]))}
${(results.reused || []).length ? `<p class="lede">Reused earlier results (included unchanged in reused/, each verified against its own checksums): ${results.reused.map((e) => `${esc(e.name)} · ${esc(e.profile)} ${esc(e.verdict)} · revision ${esc(String(e.revision).slice(0, 7))} · SHA-256 ${esc(e.sha256.slice(0, 16))}…`).join("; ")}.</p>` : ""}

<h2>Acceptance: all stages together</h2>
<p class="lede">Every measurement of every stage judged against the approved targets at once. The stage table above and the matrix below show where each result came from.</p>
${stack(["Target", "Result", "Measured", "Limit", "Notes"], combined.checks.map((c) => [`<b>${esc(c.title)}</b>`, badge(c.state), esc(c.value), esc(c.limit), esc(c.detail)]))}
<h3>Stage-by-stage matrix</h3>
<table>${t(["Check", ...stageNames.map(esc)], true)}${checkIds.map((id) => t([esc(id), ...stageNames.map((n) => { const c = stageResults[n].evaluation?.checks?.find((x) => x.id === id); return c && c.state !== "NOT TESTED" ? badge(c.state) : "<small>—</small>"; })])).join("")}</table>

<h2>This computer</h2>
<div class="facts">
<div><b>System</b>${esc(f.platform === "darwin" ? "macOS" : f.platform === "win32" ? "Windows" : f.platform)} ${esc(f.arch)}, kernel ${esc(f.osRelease)}</div>
<div><b>Processor</b>${esc(f.cpuModel)}, ${esc(f.cores)} cores</div>
<div><b>Memory</b>${esc(f.memGiB)} GB</div>
<div><b>Free storage at start</b>${esc(f.diskFreeGiB)} GB</div>
<div><b>Graphics</b>${esc((f.gpu?.gpu || []).map((d) => `vendor 0x${Number(d.vendorId).toString(16)} device 0x${Number(d.deviceId).toString(16)}${d.driverVersion ? ` driver ${d.driverVersion}` : ""}`).join("; ") || "not reported")}</div>
<div><b>Chromium video decoding</b>${esc(f.gpu?.featureStatus?.video_decode)}</div>
<div><b>Remote session</b>${sys.remoteSession ? "yes (Windows reported a remote session)" : sys.remoteDesktopHost ? "Chrome Remote Desktop host present" : "not detected"}</div>
<div><b>Whole-computer load</b>CPU mean ${fmt(sys.cpuPctMean, "%")}, peak ${fmt(sys.cpuPctMax, "%")}; least free memory ${fmt(sys.availableMiBMin, " MiB")}</div>
</div>

<h2>Camera capacity and recommendation</h2>
<p>${esc(combined.recommended)}</p>
${stack(["Cameras", "Runs", "Result", "Delivered fps", "Interval p95", "Latency p95", "CPU app · lab", "Memory"], (combined.capacity || []).map((c) => [`<b>${c.cams} × ${c.preset}</b>`, c.runs, badge(c.overall), `${fmt(c.deliveredFps)} of ${c.fps}`, `${fmt(c.intervalP95, " ms")} <small>limit ${c.intervalLimit}</small>`, fmt(c.latencyP95, " ms"), `${fmt(c.treeCpu, "%")} · ${fmt(c.labCpu, "%")}`, `${fmt(c.treeMemMiB, " MiB")} <small>${esc(c.memoryBasis)}</small>`]))}
<div class="grid">
${bars("Delivered frames as a share of the source", (combined.capacity || []).map((c) => [`${c.cams} × ${c.preset}`, c.deliveredRatio === null ? null : Math.round(c.deliveredRatio * 1000) / 10]), "%", { limit: 95, max: 105 })}
${bars("Latency p95 (source to render)", (combined.capacity || []).map((c) => [`${c.cams} × ${c.preset}`, c.latencyP95]), "ms", { limit: LIMITS.latencyP95Ms, color: "#2b5c9e" })}
</div>

<h2>Renderer comparison</h2>
${renderers.length ? `<table>${t(["Run", "Painter in use", "Delivered fps", "Interval p95", "Latency p95", "App CPU", "Memory"], true)}${renderers.map((m) => t([esc(m.name), esc(m.painter), fmt(m.deliveredFps), fmt(m.intervalP95, " ms"), fmt(m.latencyP95, " ms"), fmt(m.treeCpu, "%"), fmt(m.treeMemMiB, " MiB")])).join("")}</table>` : "<p>The renderer comparison was not part of this run.</p>"}

<h2>Hardware decoder evidence</h2>
<p class="lede">A hardware-decoding PASS needs operating-system telemetry: the GPU Video Decode engine of SentriFace Live's own processes busy while that codec was measured (Windows). Decoding with the hardware-only preference, low processor use or what the browser advertises are not proof. macOS offers no such telemetry without administrator rights.</p>
${stack(["Codec", "Result", "Evidence", "Notes"], ["hw-h264", "hw-h265"].map((id) => { const c = combined.checks.find((x) => x.id === id) || { state: "NOT TESTED" }; return [`<b>${id === "hw-h264" ? "H.264" : "H.265"}</b>`, badge(c.state), esc(c.value), esc(c.detail)]; }))}

<h2>Stability, memory growth and resource attribution</h2>
${w.length ? `<p class="lede">Longest run: ${w.length} minutes with four ${esc(longest.preset)} cameras${longest.minutes ? ` (planned ${esc(longest.minutes)})` : ""}. "Other load" is the computer's total processor use minus SentriFace Live and the synthetic laboratory. It includes the operating system's own display work and the test harness, so it is never zero; a rise during the run shows that something else was using the computer.</p>
<div class="grid">
${line("Delivered frame rate (mean and lowest camera)", [{ name: "mean", color: "#0b6e62", points: w.map((x) => [x.minute, x.deliveredFpsMean]) }, { name: "lowest camera", color: "#b3261e", points: w.map((x) => [x.minute, x.minDeliveredFps]) }], "fps")}
${line("Frame interval p95 (worst camera)", [{ name: "ms", color: "#6a4c93", points: w.map((x) => [x.minute, x.intervalP95Max]) }], "ms")}
${line("SentriFace Live memory", [{ name: "all processes", color: "#8a5a00", points: w.map((x) => [x.minute, x.appTreeMemMiB]) }, { name: "renderer", color: "#6a4c93", points: w.map((x) => [x.minute, x.rendererMemMiB]) }, { name: "renderer script heap", color: "#9a9a94", points: w.map((x) => [x.minute, x.rendererHeapMiB]) }], "MiB")}
${line("Camera workers (four)", [{ name: "acceptance basis", color: "#0b6e62", points: w.map((x) => [x.minute, x.workersMemMiB]) }, { name: "private", color: "#2b5c9e", points: w.map((x) => [x.minute, x.workersPrivateMiB]) }, { name: "live heap", color: "#9a9a94", points: w.map((x) => [x.minute, x.workersHeapLiveMiB]) }], "MiB")}
${minutes.length ? line("Other load on this computer", [{ name: "% of one core", color: "#b3261e", points: minutes.map((x) => [x.minute, x.externalCpuCorePct]) }], "% of one core") : ""}
${minutes.length ? line("Free memory on this computer", [{ name: "available", color: "#2b5c9e", points: minutes.map((x) => [x.minute, x.availableMiB]) }], "MiB") : ""}
</div>
<table>${t(["Measure", "Value"], true)}
${t(["Worker memory growth (target basis, first 3 against last 3 minutes)", esc(longest.workerGrowth ? `${longest.workerGrowth.growthPct}%` : "—")])}
${t(["Worker private memory growth · live heap growth", esc(`${longest.diagnostics?.workerPrivateGrowth?.growthPct ?? "—"}% · ${longest.diagnostics?.workerHeapGrowth?.growthPct ?? "—"}%`)])}
${t(["Application memory growth", esc(longest.treeGrowth ? `${longest.treeGrowth.growthPct}%` : "—")])}
${t(["Minutes below minimum delivery, by cause", esc(JSON.stringify(longest.diagnostics?.belowMinimumCauses || {}))])}
${t(["Minutes over the frame-interval limit, by cause", esc(JSON.stringify(longest.diagnostics?.intervalOverCauses || {}))])}
${t(["Minutes above the source rate, by cause", esc(JSON.stringify(longest.diagnostics?.aboveSourceCauses || {}))])}
${t(["Other load (mean · highest minute)", esc(minutes.length ? `${Math.round(minutes.reduce((a, x) => a + (x.externalCpuCorePct || 0), 0) / minutes.length)}% · ${Math.max(...minutes.map((x) => x.externalCpuCorePct || 0))}% of one core` : "not recorded")])}
${t(["Memory pressure (highest) · swap used (highest)", esc(`${sys.memoryPressureMax ?? "—"} · ${sys.swapUsedMiBMax ?? "—"} MiB`)])}</table>
<p class="lede">Causes: "late" means every source frame reached the screen, but later than real time; "catch-up" means such a backlog was then shown faster than real time; "loss" means source frames never reached the screen; "source-behind" means the synthetic laboratory fell behind; "interrupted" means sleep, a lock, a display or graphics change. They explain; they never change a target.</p>` : "<p>No stability run was part of this run.</p>"}

<h2>Failure diagnostics</h2>
${(() => {
  const failed = combined.checks.filter((c) => ["FAIL", "PARTIAL", "BLOCKED"].includes(c.state));
  const st = stages.filter((s) => ["FAIL", "BLOCKED", "INTERRUPTED"].includes(s.result) || s.status === "failed");
  return failed.length || st.length || (combined.causes || []).length ? `<ul>${st.map((s) => `<li>${badge(s.result)} stage <b>${esc(s.label)}</b>: ${esc([s.note, ...(s.detail || [])].filter(Boolean).join("; ") || s.status)}</li>`).join("")}${failed.map((c) => `<li>${badge(c.state)} <b>${esc(c.title)}</b>: ${esc(c.value)}${c.detail ? ` · ${esc(c.detail)}` : ""}</li>`).join("")}</ul>${(combined.causes || []).length ? `<h3>Likely causes</h3><ul>${combined.causes.map((c) => `<li><b>${esc(c.config)}</b>: ${c.causes.map((x) => esc(String(x).replace(/\.$/, ""))).join("; ")}.</li>`).join("")}</ul>` : ""}` : "<p>Nothing failed.</p>";
})()}
${events.length ? `<h3>Events recorded on this computer</h3><table>${t(["Time (UTC)", "Event"], true)}${events.slice(0, 200).map((e) => t([esc(String(e.at).slice(0, 19).replace("T", " ")), esc(e.kind)])).join("")}</table>` : ""}

<h2>Not verified by this run</h2>
<ul>${unverified.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>

<h2>Revision and configuration</h2>
<table>${t(["Item", "Value"], true)}
${t(["Revision", `<code>${esc(results.revision)}</code>`])}
${t(["Preset", esc(`${results.title} (${results.profile})`)])}
${t(["Stages", esc(stages.map((s) => s.id).join(", "))])}
${t(["Contents", "dashboard.html (this page), results.json, environment.json, acceptance-matrix.csv, campaign.log, stages/ (every stage's report, measurements, logs, system load), SHA256SUMS"])}</table>
<p class="lede">Generated by SentriFace Live's qualification kit. Nothing was uploaded.</p>
</main></body></html>`;
}
