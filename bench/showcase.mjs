#!/usr/bin/env node
// Capture actual application screenshots and a short silent walkthrough from
// real running windows fed by the synthetic lab. Usage:
//   node bench/showcase.mjs --out DIR
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Lab, sleep } from "../lab/labctl.mjs";
import { AppDriver, tempDataDir } from "./driver.mjs";

const { values: opt } = parseArgs({ options: { out: { type: "string", default: ".bench/showcase" }, walkthrough: { type: "boolean", default: true } } });
const out = path.resolve(opt.out);
fs.mkdirSync(out, { recursive: true });
const shot = (app, name) => app.send("screenshot", { file: path.join(out, `${name}.png`) });

function writeConfig(dataDir, lab, cams, layout, theme, extra = []) {
  const data = [...cams.map((id, i) => ({ id, name: ["Entrance", "Loading bay", "Corridor", "Reception"][i] + " (synthetic)", url: lab.url(id), engine: "retina", enabled: true })), ...extra];
  fs.writeFileSync(path.join(dataDir, "cameras.json"), JSON.stringify({ format: 1, data }));
  const ids = data.map((d) => d.id);
  fs.writeFileSync(path.join(dataDir, "workspace.json"), JSON.stringify({ format: 1, data: { layout, tiles: [0, 1, 2, 3].map((i) => ids[i] ?? null), theme, idleMinutes: 5, renderer: "2d" } }));
}

async function open(lab, dataDir, window = "1440x900", extraArgs = []) {
  const app = new AppDriver({ dataDir, labPort: lab.port, ffmpeg: lab.runtime.ffmpeg, window, extraArgs: ["--idle-seconds=3600", ...extraArgs] }).start();
  await app.waitMark("loaded", 60000);
  await app.send("wait-renderer");
  return app;
}

const lab = new Lab();
await lab.start();
const cams = ["cam1", "cam2", "cam3", "cam4"];
cams.forEach((id, i) => { lab.addCamera(id, { number: i + 1, preset: "1080p25" }); lab.startCamera(id); });
lab.addCamera("hevc", { number: 5, preset: "720p25", codec: "h265", profile: "main" });
lab.startCamera("hevc");
for (const id of [...cams, "hevc"]) await lab.waitReady(id);
const captured = [];
try {
  // Start screen and the four-camera workspace in both appearances.
  for (const theme of ["dark", "light"]) {
    const dataDir = tempDataDir("show");
    writeConfig(dataDir, lab, cams, 4, theme);
    const app = await open(lab, dataDir);
    if (theme === "light") { await shot(app, "01-start-screen-light"); captured.push("01-start-screen-light"); }
    await app.send("start-demo");
    await app.send("wait-streaming", { cameras: cams, timeoutMs: 30000 });
    await sleep(1500);
    await shot(app, `02-grid-4x1080p-${theme}`); captured.push(`02-grid-4x1080p-${theme}`);
    if (theme === "dark") {
      await app.send("layout", { layout: 2 }); await app.send("wait-streaming", { cameras: ["cam1", "cam2"] }); await sleep(800);
      await shot(app, "03-grid-2-dark"); captured.push("03-grid-2-dark");
      await app.send("layout", { layout: 1 }); await app.send("wait-streaming", { cameras: ["cam1"] }); await sleep(800);
      await shot(app, "04-single-camera-dark"); captured.push("04-single-camera-dark");
      await app.send("layout", { layout: 4 }); await app.send("wait-streaming", { cameras: cams }); await sleep(800);
      await app.send("fullscreen", { index: 1 }); await app.send("wait-streaming", { cameras: ["cam2"] }); await sleep(800);
      await shot(app, "05-tile-full-screen-dark"); captured.push("05-tile-full-screen-dark");
      await app.send("fullscreen", { index: 1 });
      await app.send("lock"); await sleep(300);
      await shot(app, "06-locked-dark"); captured.push("06-locked-dark");
      await app.send("unlock");
      await app.send("wait-streaming", { cameras: cams });
      await sleep(800);
      await app.send("manage-cameras", { open: true }); await sleep(600);
      await shot(app, "07-manage-cameras-dark"); captured.push("07-manage-cameras-dark");
      await app.send("manage-cameras", { open: false });
      // Source interruption: the tile shows reconnecting, then recovers.
      lab.stopCamera("cam3");
      await sleep(4500);
      await shot(app, "08-reconnecting-tile-dark"); captured.push("08-reconnecting-tile-dark");
      lab.startCamera("cam3");
      await lab.waitReady("cam3");
    }
    await app.quit();
  }
  // Unsupported H.265 stream with fallback guidance, plus an empty position.
  {
    const dataDir = tempDataDir("show");
    writeConfig(dataDir, lab, ["cam1"], 4, "dark", [{ id: "hevc", name: "Gate (synthetic H.265)", url: lab.url("hevc"), engine: "retina", enabled: true }]);
    fs.writeFileSync(path.join(dataDir, "workspace.json"), JSON.stringify({ format: 1, data: { layout: 4, tiles: ["cam1", "hevc", null, null], theme: "dark", idleMinutes: 5, renderer: "2d" } }));
    const app = await open(lab, dataDir);
    await app.send("start-demo");
    await app.send("wait-streaming", { cameras: ["cam1"] });
    await sleep(3000);
    await shot(app, "09-unsupported-and-empty-dark"); captured.push("09-unsupported-and-empty-dark");
    await app.quit();
  }
  // Narrow window: the sidebar collapses to icons and the grid stays usable.
  {
    const dataDir = tempDataDir("show");
    writeConfig(dataDir, lab, cams, 4, "light");
    const app = await open(lab, dataDir, "820x560");
    await app.send("start-demo");
    await app.send("wait-streaming", { cameras: cams });
    await sleep(1200);
    await shot(app, "10-narrow-window-light"); captured.push("10-narrow-window-light");
    await app.quit();
  }
  // Silent walkthrough: frames captured from the real window, encoded with the test-only FFmpeg.
  if (opt.walkthrough) {
    const dataDir = tempDataDir("show");
    writeConfig(dataDir, lab, cams, 4, "dark");
    const app = await open(lab, dataDir, "1280x800");
    const frames = path.join(out, "walkthrough-frames");
    fs.rmSync(frames, { recursive: true, force: true });
    fs.mkdirSync(frames);
    let n = 0;
    let recording = true;
    const recorder = (async () => { while (recording) { await app.send("screenshot", { file: path.join(frames, `f${String(n++).padStart(4, "0")}.png`) }); await sleep(150); } })();
    await sleep(1500);
    await app.send("start-demo");
    await app.send("wait-streaming", { cameras: cams });
    await sleep(3500);
    await app.send("layout", { layout: 2 }); await sleep(2500);
    await app.send("layout", { layout: 1 }); await sleep(2500);
    await app.send("layout", { layout: 4 }); await sleep(2500);
    await app.send("fullscreen", { index: 2 }); await sleep(2500);
    await app.send("fullscreen", { index: 2 }); await sleep(1500);
    await app.send("lock"); await sleep(2000);
    await app.send("unlock"); await sleep(3000);
    recording = false;
    await recorder;
    await app.quit();
    const fps = Math.max(1, Math.round(n / 27));
    execFileSync(lab.runtime.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-framerate", String(fps), "-i", path.join(frames, "f%04d.png"),
      "-vf", "scale=1280:-2,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-an", "-movflags", "+faststart", path.join(out, "walkthrough.mp4")]);
    fs.rmSync(frames, { recursive: true, force: true });
    captured.push(`walkthrough.mp4 (${n} captured frames)`);
  }
} finally {
  await lab.stop();
}
console.log(JSON.stringify({ out, captured }, null, 1));
