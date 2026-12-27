'use strict';
// End-to-end driver for the qualification console (test-only Electron entry).
//   electron tests/e2e/console-harness.cjs OUT_DIR SCENARIO
// Loads the real console, clicks through it like the owner would, saves
// screenshots and writes OUT_DIR/console-e2e.json with every check.
// SCENARIO: "tour" (menu, check, profile, results, cleanup, camera with a fake
// device) or "cancel" (start a quick run, cancel it, check partial results).
const { app, BrowserWindow, webContents } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const [out, scenario = 'tour'] = process.argv.slice(-2);
fs.mkdirSync(out, { recursive: true });
// A synthetic camera for the camera experiment; no real device is opened.
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
process.env.SFL_QUALIFY_TEST = '1';
const consoleHost = require('../../qualify/console/main.cjs');

const checks = [];
const ok = (name, pass, detail = '') => { checks.push({ name, pass: Boolean(pass), detail }); console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(win, name) {
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(out, `${name}.png`), img.toPNG());
}
const js = (win, code) => win.webContents.executeJavaScript(code);
const click = (win, label, scope = 'button') => js(win, `(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope)})].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b || b.disabled) return false; b.click(); return true; })()`);
const text = (win) => js(win, 'document.querySelector("main").innerText');
async function waitText(win, needle, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if ((await text(win)).includes(needle)) return true; await sleep(500); }
  return false;
}

app.whenReady().then(async () => {
  await sleep(500);
  const win = BrowserWindow.getAllWindows()[0];
  await new Promise((r) => (win.webContents.isLoading() ? win.webContents.once('did-finish-load', r) : r()));
  await sleep(1200);
  try {
    ok('menu lists the ten steps, starting with Run all qualification tests', (await js(win, 'document.querySelectorAll("#menu button").length')) === 10
      && (await js(win, 'document.querySelector("#menu button").innerText')).includes('Run all qualification tests'));
    await shot(win, 'console-01-home');
    if (scenario === 'tour') {
      await click(win, 'Run all qualification tests');
      if (process.platform === 'linux') ok('Run all explains it is for Windows and Mac', await waitText(win, 'no complete qualification for this computer', 5000));
      else {
        ok('Run all shows the stages, duration and estimated finish', await waitText(win, 'Estimated finish', 5000) && (await text(win)).includes(process.platform === 'win32' ? '24-hour endurance' : 'Eight-minute controlled check'));
        ok('Run all offers one Start button', await js(win, '[...document.querySelectorAll("main button")].some((b) => b.textContent === "Start all tests")'));
      }
      await shot(win, 'console-00-run-all');
      await click(win, 'Check computer compatibility');
      ok('compatibility check completes', await waitText(win, 'Details', 60000));
      const gpuLine = await js(win, '[...document.querySelectorAll(".checks li")].map((li) => li.innerText).find((t) => t.includes("Graphics")) || ""');
      ok('graphics and decoder details are reported', gpuLine && !gpuLine.includes('could not be queried'), gpuLine.replace(/\s+/g, ' ').slice(0, 120));
      await shot(win, 'console-02-check');
      await click(win, 'Quick qualification');
      ok('quick profile shows its duration', await waitText(win, 'Estimated duration', 5000));
      await shot(win, 'console-03-quick');
      await click(win, 'Full performance qualification');
      ok('full profile offers the optional WebGL comparison', await waitText(win, 'WebGL', 5000));
      await click(win, 'Extended 24-hour stability test');
      ok('24-hour profile warns about sleep', await waitText(win, 'sleep', 5000));
      await shot(win, 'console-04-day');
      await click(win, 'View and export results');
      await sleep(3000);
      await shot(win, 'console-05-results');
      await click(win, 'Stop and clean up');
      await sleep(500);
      await click(win, 'Stop and clean up', 'main button');
      ok('clean-up reports what it stopped', await waitText(win, 'Done. Stopped', 30000));
      await click(win, 'Optional built-in camera test');
      ok('camera page explains the single-source limit', await waitText(win, 'single-source', 5000));
      await shot(win, 'console-06-camera-info');
      await click(win, 'Open the camera experiment window');
      await sleep(2500);
      const cam = BrowserWindow.getAllWindows().find((w) => w !== win);
      ok('camera window opens', Boolean(cam));
      if (cam) {
        await sleep(800);
        const before = await js(cam, 'document.getElementById("indicator").textContent');
        ok('camera is off until Start', before.includes('off'), before);
        await js(cam, 'document.getElementById("start").click()');
        await sleep(4000);
        const on = await js(cam, 'document.getElementById("indicator").textContent');
        const stats = await js(cam, 'document.getElementById("stats").textContent');
        ok('camera starts only after Start (fake device)', on.includes('on'), stats);
        await js(cam, 'document.querySelector("[data-layout=\\"4\\"]").click()');
        await sleep(3000);
        ok('four tiles share one stream', (await js(cam, 'document.querySelectorAll("video").length')) === 4);
        await shot(cam, 'console-07-camera-on');
        const audio = await js(cam, 'document.querySelector("video").srcObject?.getAudioTracks().length ?? -1');
        ok('no microphone track', audio === 0, String(audio));
        // Lock through the same path as the operating system's lock event.
        consoleHost.simulatePower('lock-screen');
        await sleep(800);
        const live = await js(cam, '[...document.querySelectorAll("video")].filter((v) => v.srcObject).length');
        const off = await js(cam, 'document.getElementById("indicator").textContent');
        ok('lock releases the camera', live === 0 && off.includes('off'), off);
        await shot(cam, 'console-08-camera-released');
        await js(cam, 'document.getElementById("start").click()');
        await sleep(1500);
        const lockedMsg = await js(cam, 'document.getElementById("stats").textContent');
        ok('Start is refused while the computer is locked', lockedMsg.includes('locked') && (await js(cam, 'document.getElementById("indicator").textContent')).includes('off'), lockedMsg);
        consoleHost.simulatePower('unlock-screen');
        await sleep(1500);
        ok('unlocking does not restart the camera', (await js(cam, 'document.getElementById("indicator").textContent')).includes('off'));
        // Record every stream the page obtains, to prove stale ones are released.
        await js(cam, `(() => { window.__streams = []; const md = navigator.mediaDevices; const g = md.getUserMedia.bind(md); md.getUserMedia = async (c) => { const s = await g(c); window.__streams.push(s); return s; }; return true; })()`);
        // Race: Start, then Escape in the same task, while activation is still pending.
        await js(cam, `(() => { document.getElementById("start").click(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); return true; })()`);
        await sleep(3000);
        const race = await js(cam, '({ indicator: document.getElementById("indicator").textContent, shown: [...document.querySelectorAll("video")].filter((v) => v.srcObject).length, live: window.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length, streams: window.__streams.length })');
        ok('Escape during activation leaves no live stream and nothing shown', race.indicator.includes('off') && race.shown === 0 && race.live === 0, JSON.stringify(race));
        // Race: the camera takes a second to open (slow device) and Stop is pressed meanwhile.
        await js(cam, `(() => { const md = navigator.mediaDevices; const g = md.getUserMedia; md.getUserMedia = async (c) => { const s = await g(c); await new Promise((r) => setTimeout(r, 1000)); return s; }; document.getElementById("start").click(); setTimeout(() => document.getElementById("stop").click(), 500); return true; })()`);
        await sleep(3000);
        const race3 = await js(cam, '({ indicator: document.getElementById("indicator").textContent, shown: [...document.querySelectorAll("video")].filter((v) => v.srcObject).length, live: window.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length, streams: window.__streams.length, text: document.getElementById("stats").textContent })');
        ok('Stop while a slow camera is opening releases the stream that arrives late', race3.streams >= 1 && race3.live === 0 && race3.shown === 0 && race3.indicator.includes('off'), JSON.stringify(race3));
        // Race: Start, then a lock while activation is pending.
        await js(cam, 'document.getElementById("start").click()');
        consoleHost.simulatePower('lock-screen');
        await sleep(3000);
        const race2 = await js(cam, '({ indicator: document.getElementById("indicator").textContent, live: window.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length })');
        ok('a lock during activation leaves no live stream', race2.indicator.includes('off') && race2.live === 0, JSON.stringify(race2));
        consoleHost.simulatePower('unlock-screen');
        // Explicit reactivation after unlocking works, and a double click starts only one camera.
        await js(cam, '(() => { const b = document.getElementById("start"); b.click(); b.click(); return true; })()');
        await sleep(3000);
        const again = await js(cam, '({ indicator: document.getElementById("indicator").textContent, live: window.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length })');
        ok('explicit Start after unlocking turns the camera on, once', again.indicator.includes('on') && again.live === 1, JSON.stringify(again));
        await js(cam, 'document.getElementById("stop").click()');
        await sleep(500);
        ok('Stop releases every track', (await js(cam, 'window.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length')) === 0);
        cam.close();
      }
      // A page outside the console must not get the camera even if it asks.
      const denied = await js(win, 'navigator.mediaDevices.getUserMedia({ video: true }).then(() => "granted", (e) => e.name)');
      ok('the console page itself cannot open the camera', denied !== 'granted', denied);
    } else if (scenario === 'cancel') {
      await click(win, 'Quick qualification');
      await sleep(500);
      await click(win, 'Start the quick qualification');
      ok('run starts and shows progress', await waitText(win, 'Testing. Please do not use the computer', 15000));
      ok('other menu steps are locked during a run', await js(win, '[...document.querySelectorAll("#menu button")].filter((b) => b.disabled).length') >= 6);
      await sleep(40000);
      await shot(win, 'console-09-running');
      await click(win, 'Stop the test');
      ok('cancelled run ends with partial results', await waitText(win, 'ended early', 90000));
      await shot(win, 'console-10-cancelled');
      ok('report button offered after cancel', await js(win, '[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Open the report"))'));
    }
  } catch (error) {
    ok('harness', false, String(error.stack || error));
  }
  fs.writeFileSync(path.join(out, 'console-e2e.json'), JSON.stringify({ scenario, checks }, null, 1));
  console.log(checks.every((c) => c.pass) ? 'console e2e passed' : `${checks.filter((c) => !c.pass).length} console check(s) failed`);
  app.exit(checks.every((c) => c.pass) ? 0 : 1);
});
