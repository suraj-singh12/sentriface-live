// Qualification console page. Builds its views with DOM calls (no HTML strings
// from data) and talks to the main process only through window.qualify.
'use strict';
const q = window.qualify;
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const applyScheme = () => { document.documentElement.dataset.mantineColorScheme = dark.matches ? 'dark' : 'light'; };
applyScheme();
dark.addEventListener('change', applyScheme);

const el = (tag, attrs = {}, ...children) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
};

const state = { info: null, view: 'home', run: null, demo: false, camera: false };
const MENU = [
  ['all', 'Run all qualification tests', null],
  ['check', 'Check computer compatibility', '1 min'],
  ['demo', 'Open Live demonstration', 'as long as you like'],
  ['quick', 'Quick qualification', null],
  ['full', 'Full performance qualification', null],
  ['hour', 'One-hour stability test', null],
  ['day', 'Extended 24-hour stability test', null],
  ['camera', 'Optional built-in camera test', 'optional'],
  ['results', 'View and export results', ''],
  ['cleanup', 'Stop and clean up', ''],
];

function renderMenu() {
  const menu = document.getElementById('menu');
  menu.replaceChildren(...MENU.map(([id, title, d], i) => {
    // While a test runs only its own page and the results stay available.
    const locked = Boolean(state.run && !state.run.done) && id !== state.run.profile && id !== 'results';
    const est = d ?? (id === 'all' ? state.info?.campaign?.estimate : state.info?.profiles?.[id]?.estimate) ?? '';
    return el('button', { type: 'button', 'aria-current': state.view === id ? 'page' : null, disabled: locked ? true : null, onclick: () => show(id) },
      el('span', { class: 'n', 'aria-hidden': 'true' }, i + 1), el('span', { class: 't' }, title), el('span', { class: 'd' }, est));
  }));
}

function page(...children) {
  const main = document.getElementById('main');
  main.replaceChildren(el('section', { class: 'page' }, ...children));
  main.focus({ preventScroll: true });
  main.scrollTop = 0;
}

function show(view) {
  state.view = view;
  renderMenu();
  if (view === 'home') { document.getElementById('main').replaceChildren(document.getElementById('tpl-home').content.cloneNode(true)); return; }
  if (view === 'check') return viewCheck();
  if (view === 'demo') return viewDemo();
  if (view === 'all') return state.run && state.run.profile === 'all' && !state.run.done ? viewRun() : viewAll();
  if (['quick', 'full', 'hour', 'day'].includes(view)) return state.run && state.run.profile === view && !state.run.done ? viewRun() : viewProfile(view);
  if (view === 'camera') return viewCamera();
  if (view === 'results') return viewResults();
  if (view === 'cleanup') return viewCleanup();
  return undefined;
}

async function viewCheck() {
  page(el('h1', {}, 'Check computer compatibility'), el('p', { class: 'lede' }, 'Checking the operating system, memory, storage, graphics, decoders and the kit’s own components…'), el('div', { class: 'bar' }, el('i', { style: 'width:40%' })));
  const r = await q.check();
  const items = (r.items || []).map((i) => el('li', {}, el('span', { class: `dot ${i.state}`, 'aria-label': i.state }), el('b', {}, i.label), el('span', {}, i.detail), i.help ? el('span', { class: 'help' }, i.help) : null));
  page(el('h1', {}, 'Check computer compatibility'),
    el('div', { class: `notice ${r.ready ? '' : 'danger'}` }, r.ready ? 'This computer can run the qualification tests.' : 'Something is missing. Follow the advice next to the red items, then check again.'),
    el('h2', {}, 'Details'), el('ul', { class: 'checks' }, items),
    el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: viewCheck }, 'Check again'), r.ready ? el('button', { class: 'btn primary', type: 'button', onclick: () => show('quick') }, 'Continue to the quick qualification') : null));
}

function viewDemo() {
  const running = state.demo;
  page(el('h1', {}, 'Open Live demonstration'),
    el('p', { class: 'lede' }, 'Opens SentriFace Live with four moving synthetic cameras so you can try layouts, full screen and the lock. Nothing is measured. It uses its own settings, so nothing else on this computer changes.'),
    el('div', { class: 'notice' }, 'Start the demonstration session on the welcome screen. It is a labelled demonstration, not a real SentriFace Edge sign-in.'),
    el('div', { class: 'actions' }, running
      ? el('button', { class: 'btn stop', type: 'button', onclick: async () => { await q.demo('stop'); } }, 'Close the demonstration')
      : el('button', { class: 'btn primary', type: 'button', onclick: async () => { const r = await q.demo('start'); if (r.ok) { state.demo = true; viewDemo(); } else page(el('h1', {}, 'Open Live demonstration'), el('div', { class: 'notice warn' }, 'A test is running. Wait for it to finish first.')); } }, 'Open SentriFace Live')),
    running ? el('p', { class: 'now' }, 'Starting the synthetic cameras and SentriFace Live… Close its window when you are done.') : null);
}

const WHAT = {
  quick: ['Start-up and clean shutdown', 'One, two and four synthetic cameras at 720p and 1080p', 'Grid and full screen', 'Lock, recovery after a camera stops, and a worker restart', 'CPU and memory'],
  full: ['The approved camera matrix with repetitions', 'H.265 and MJPEG', 'Decoding with the hardware-only preference', 'Faults: outages, crashes, restarts, lock cycles', 'Resilience: repeated and concurrent outages, camera removal, minimise and restore', 'Frame-pacing comparison and the grid-substream strategy', 'Four cameras from pre-encoded fixtures (light laboratory load)'],
  hour: ['Four 1080p cameras for 60 minutes', 'Memory growth of the camera workers and of the application', 'Stalls, restarts and clean shutdown'],
  day: ['Four 1080p cameras for 24 hours', 'Memory growth, stalls, restarts and clean shutdown', 'Run overnight on mains power'],
};

// One instruction runs every stage in order and ends with one results ZIP.
function viewAll() {
  const c = state.info?.campaign;
  if (!c) { page(el('h1', {}, 'Run all qualification tests'), el('div', { class: 'notice warn' }, 'There is no complete qualification for this computer. It is available on Windows x64 and on Apple Silicon Macs.')); return; }
  page(el('h1', {}, `Run all qualification tests · ${c.title}`), el('p', { class: 'lede' }, c.summary),
    el('div', { class: 'kv' }, el('div', {}, el('b', {}, 'Estimated duration'), c.estimate), el('div', {}, el('b', {}, 'Estimated finish'), new Date(Date.now() + c.estimateS * 1000).toLocaleString()), el('div', {}, el('b', {}, 'Results'), 'one dashboard and one ZIP to share')),
    el('h2', {}, 'Stages, one after another'), el('ol', {}, c.stages.map((st) => el('li', {}, `${st.label} (about ${fmtMin(st.estimateS)})`))),
    el('div', { class: 'notice' }, 'After you press Start nothing else is needed. Keep the computer on mains power. The screen may lock as usual: if it does, the affected stage is marked and the others continue. If the computer restarts, open the kit and start this again: it continues where it stopped. Your own camera is never used.'),
    el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: () => start('all', false) }, 'Start all tests')));
}

function viewProfile(profile) {
  const p = state.info?.profiles?.[profile] || { title: profile, summary: '', estimate: '' };
  const webgl = el('input', { type: 'checkbox', id: 'webgl' });
  page(el('h1', {}, p.title), el('p', { class: 'lede' }, p.summary),
    el('div', { class: 'kv' }, el('div', {}, el('b', {}, 'Estimated duration'), p.estimate), el('div', {}, el('b', {}, 'Results'), 'report, measurements and a ZIP to share')),
    el('h2', {}, 'What it measures'), el('ul', {}, WHAT[profile].map((w) => el('li', {}, w))),
    profile === 'full' && p.webglEstimate ? el('label', { class: 'option', for: 'webgl' }, webgl, `Also compare the optional WebGL painter (about ${p.webglEstimate} more)`) : null,
    el('div', { class: `notice ${profile === 'day' ? 'warn' : ''}` }, profile === 'day'
      ? 'Connect the charger, keep the lid open and turn off automatic sleep for the night. The kit asks the computer not to sleep while it runs, but the screen may still lock as your settings say, and closing the lid still puts a Mac to sleep.'
      : 'Connect the charger and close other applications. SentriFace Live opens in front of this window: leave it there and do not use the computer until the test ends.'),
    el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: () => start(profile, webgl.checked) }, `Start the ${p.title.toLowerCase()}`)));
}

async function start(profile, webgl) {
  const r = await q.run(profile, webgl);
  if (!r.ok) { page(el('h1', {}, 'Cannot start'), el('div', { class: 'notice warn' }, r.reason === 'busy' ? 'Another test or the demonstration is running. Wait for it or use Stop and clean up.' : 'Unknown test.')); return; }
  const campaign = profile === 'all';
  state.run = { profile, campaign, startedAt: Date.now(), steps: campaign ? state.info.campaign.stages : [], stepIndex: 0, now: 'Preparing…', estimateS: campaign ? state.info.campaign.estimateS : state.info?.profiles?.[profile]?.estimateS || 600, done: null, minute: null };
  renderMenu();
  viewRun();
}

function fmtMin(s) { if (s >= 3600) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`; return `${Math.max(1, Math.round(s / 60))} min`; }

function viewRun() {
  const r = state.run;
  if (!r) return show('home');
  if (state.view !== r.profile) return undefined;
  if (r.done) return viewDone();
  const elapsed = (Date.now() - r.startedAt) / 1000;
  const fraction = r.minute ? r.minute.minute / r.minute.of : Math.min(0.97, elapsed / r.estimateS);
  const left = Math.max(0, r.estimateS - elapsed);
  page(el('h1', {}, r.campaign ? `Run all qualification tests · ${state.info.campaign.title}` : state.info?.profiles?.[r.profile]?.title || 'Test'),
    el('div', { class: 'notice warn' }, 'Testing. Please do not use the computer. SentriFace Live windows open and close by themselves.'),
    el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(fraction * 100)) }, el('i', { style: `width:${Math.round(fraction * 100)}%` })),
    el('p', { class: 'now' }, `${r.now} · about ${fmtMin(left)} left`),
    el('ul', { class: 'steps' }, r.steps.map((s, i) => el('li', {}, el('span', { class: `dot ${i + 1 < r.stepIndex ? 'ok' : i + 1 === r.stepIndex ? 'run' : ''}` }), el('span', {}, s.label), el('small', {}, fmtMin(s.estimateS))))),
    el('div', { class: 'actions' }, el('button', { class: 'btn stop', type: 'button', onclick: async () => { r.now = 'Stopping safely…'; await q.cancel(); viewRun(); } }, 'Stop the test')));
  return undefined;
}

function viewDone() {
  const d = state.run.done;
  page(el('h1', {}, state.run.campaign ? `Run all qualification tests · ${state.info.campaign.title}` : state.info?.profiles?.[state.run.profile]?.title || 'Test'),
    el('p', {}, el('span', { class: `badge ${d.verdict || 'NONE'}` }, d.verdict || '—'), ' ', d.status === 'completed' ? 'The test has finished.' : `The test ended early (${d.status}). Everything measured so far is in the report.`),
    el('div', { class: 'actions' },
      d.report ? el('button', { class: 'btn primary', type: 'button', onclick: () => q.open(d.report) }, 'Open the report') : null,
      d.zip ? el('button', { class: 'btn', type: 'button', onclick: () => q.open(d.zip, true) }, 'Show the results ZIP') : null),
    el('div', { class: 'notice' }, 'Share the results ZIP with the engineer. It holds the report, the measurements and the logs, without personal details.'));
}

async function viewResults() {
  page(el('h1', {}, 'View and export results'), el('p', { class: 'lede' }, 'Loading…'));
  const list = await q.sessions();
  const rows = list.map((s) => el('tr', {},
    el('td', {}, (s.startedAt || '').slice(0, 16).replace('T', ' ')), el('td', {}, s.title || s.profile), el('td', {}, s.status),
    el('td', {}, el('span', { class: `badge ${s.verdict || 'NONE'}` }, s.verdict || '—')),
    el('td', {}, s.report ? el('button', { class: 'btn', type: 'button', onclick: () => q.open(s.report) }, 'Report') : '', ' ', s.zip ? el('button', { class: 'btn', type: 'button', onclick: () => q.open(s.zip, true) }, 'ZIP') : '')));
  page(el('h1', {}, 'View and export results'),
    el('p', { class: 'lede' }, 'Each test keeps a report and a results ZIP in the kit’s results folder. Results are never uploaded.'),
    list.length ? el('table', {}, el('tr', {}, ...['Started (UTC)', 'Test', 'Status', 'Verdict', ''].map((h) => el('th', {}, h))), rows) : el('div', { class: 'notice' }, 'No tests yet.'));
}

async function viewCleanup() {
  page(el('h1', {}, 'Stop and clean up'),
    el('p', { class: 'lede' }, 'Stops any SentriFace Live, worker or synthetic-camera process this kit started, removes temporary test data, and keeps all results. Use it after an interrupted test or before deleting the kit.'),
    el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: async () => {
      if (state.run && !state.run.done) await q.cancel();
      const r = await q.cleanup();
      page(el('h1', {}, 'Stop and clean up'), el('div', { class: 'notice' }, r.reason === 'busy' ? 'A test is stopping. Try again in a moment.' : `Done. Stopped ${r.stopped || 0} leftover process${r.stopped === 1 ? '' : 'es'}.${r.recovered ? ' The interrupted test’s partial results were kept and reported.' : ''}`));
    } }, 'Stop and clean up')));
}

function viewCamera() {
  page(el('h1', {}, 'Optional built-in camera test'),
    el('p', { class: 'lede' }, 'A separate, development-only experiment that shows this computer’s own camera in one, two or four tiles and measures how smoothly it is drawn. You choose whether to run it.'),
    el('ul', {}, ['Camera only: the microphone is never requested', 'Nothing is recorded, saved, sent or logged; no picture leaves the window', 'The camera starts only when you press Start, and stops on Stop, on lock or sleep, on an error and when the window closes', 'One camera in several tiles is a single-source experiment. It does not test security cameras, RTSP, ONVIF or USB capture devices'].map((t) => el('li', {}, t))),
    el('div', { class: 'notice' }, 'macOS asks once whether this kit may use the camera. You can refuse; the rest of the kit works without it.'),
    el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: async () => { const r = await q.camera(); if (!r.ok) page(el('h1', {}, 'Camera test'), el('div', { class: 'notice warn' }, 'Wait for the running test to finish.')); } }, 'Open the camera experiment window')),
    state.camera ? el('p', { class: 'now' }, '● The camera is on in the experiment window.') : null);
}

q.onEvent((e) => {
  const r = state.run;
  if (e.type === 'demo-exit') { state.demo = false; if (state.view === 'demo') viewDemo(); return; }
  if (e.type === 'camera-state') { state.camera = e.active; if (state.view === 'camera') viewCamera(); return; }
  if (!r) return;
  if (r.campaign) {
    // Stages drive the progress; each stage's own steps only name what is running now.
    if (e.type === 'stage') { r.stepIndex = e.index; r.now = e.label; r.minute = null; r.estimateS = (Date.now() - r.startedAt) / 1000 + e.remainingS; }
    else if (e.type === 'step') r.now = `${r.steps[r.stepIndex - 1]?.label || ''}: ${e.label}`;
    else if (e.type === 'bench' && e.event?.type === 'minute') r.now = `${r.steps[r.stepIndex - 1]?.label || ''}: minute ${e.event.minute} of ${e.event.of}`;
    else if (e.type === 'message') r.now = e.text;
    else if (e.type === 'campaign-done') { r.done = { status: e.status, verdict: e.verdict, zip: e.zip, report: e.report }; renderMenu(); }
    else if (e.type === 'error') { r.done = { status: `error: ${e.message}`, verdict: null }; renderMenu(); }
    else if (e.type === 'engine-exit' && !r.done) { r.done = { status: 'stopped', verdict: null }; renderMenu(); }
    if (state.view === r.profile) viewRun();
    return;
  }
  if (e.type === 'session') { r.steps = e.steps; r.estimateS = e.estimateS; r.now = 'Checking this computer…'; }
  else if (e.type === 'step') { r.stepIndex = e.index; r.now = e.label; r.minute = null; }
  else if (e.type === 'bench' && e.event?.type === 'scenario') r.now = `${r.steps[r.stepIndex - 1]?.label || ''}: ${e.event.name}`;
  else if (e.type === 'bench' && e.event?.type === 'minute') { r.minute = e.event; r.now = `Minute ${e.event.minute} of ${e.event.of}`; }
  else if (e.type === 'message') r.now = e.text;
  else if (e.type === 'done') { r.done = e; renderMenu(); }
  else if (e.type === 'error') { r.done = { status: `error: ${e.message}`, verdict: null }; renderMenu(); }
  else if (e.type === 'engine-exit' && !r.done) { r.done = { status: 'stopped', verdict: null }; renderMenu(); }
  if (state.view === r.profile) viewRun();
});

setInterval(() => { if (state.run && !state.run.done && state.view === state.run.profile) viewRun(); }, 5000);

q.info().then((info) => { state.info = info; renderMenu(); show('home'); });
