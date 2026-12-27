// Qualification profiles. Each step is one run of bench/run.mjs with its own
// output folder. Estimates are for a typical laptop and include start-up.

export const PROFILES = {
  quick: {
    title: "Quick qualification",
    summary: "One, two and four cameras at 720p and 1080p, grid and full screen, lock, recovery and clean shutdown.",
    steps: [
      { id: "quick", label: "Playback, lock and recovery", args: ["--suite", "quick"], estimateS: 330 },
    ],
  },
  full: {
    title: "Full performance qualification",
    summary: "The approved matrix with repetitions, H.265 and MJPEG, hardware-preferred decoding, faults, resilience, frame pacing and the grid-substream strategy.",
    steps: [
      { id: "matrix", label: "Camera matrix (1, 2 and 4 cameras, 720p and 1080p)", args: ["--suite", "matrix", "--reps", "3"], estimateS: 900, telemetry: true },
      { id: "codecs", label: "H.265 Main and Main 10", args: ["--suite", "codecs"], estimateS: 150 },
      { id: "mjpeg", label: "MJPEG", args: ["--suite", "mjpeg"], estimateS: 70 },
      { id: "hardware", label: "Hardware-preferred decoding", args: ["--suite", "hardware"], env: { SFL_DECODER_PREFERENCE: "prefer-hardware" }, estimateS: 150, telemetry: true },
      { id: "faults", label: "Faults, lock cycles and restarts", args: ["--suite", "faults"], estimateS: 260 },
      { id: "resilience", label: "Repeated and concurrent outages, camera removal, minimise", args: ["--suite", "resilience"], estimateS: 130 },
      { id: "pacing", label: "Frame pacing comparison (immediate and per-refresh painting)", args: ["--suite", "pacing", "--reps", "2"], estimateS: 180 },
      { id: "substream", label: "Grid substream with full-screen main stream", args: ["--suite", "substream", "--reps", "2"], estimateS: 150 },
      { id: "replay", label: "Four 1080p cameras from pre-encoded fixtures (light laboratory load)", args: ["--suite", "capacity", "--lab-mode", "replay"], estimateS: 120 },
    ],
    optional: {
      webgl: { id: "webgl", label: "WebGL painter comparison (optional)", args: ["--suite", "compare"], estimateS: 240 },
    },
  },
  hour: {
    title: "One-hour stability test",
    summary: "Four 1080p cameras for 60 minutes: memory growth, stalls, restarts and clean shutdown.",
    steps: [
      { id: "stability", label: "Four 1080p cameras for 60 minutes", args: ["--suite", "stability", "--stability-minutes", "60"], estimateS: 3780, telemetry: true },
    ],
  },
  // Used by the Mac Essential preset only (not a menu item): eight minutes of four
  // 1080p cameras with whole-computer load recorded, to compare with a one-hour run
  // that was taken while other applications were in use. Not an endurance test.
  soak: {
    title: "Eight-minute controlled check",
    summary: "Four 1080p cameras for eight minutes with the computer otherwise idle, recording whole-computer load.",
    hidden: true,
    steps: [
      { id: "stability", label: "Four 1080p cameras for 8 minutes", args: ["--suite", "stability", "--stability-minutes", "8"], estimateS: 570 },
    ],
  },
  day: {
    title: "Extended 24-hour stability test",
    summary: "Four 1080p cameras for 24 hours. Keep the computer on mains power and prevent sleep.",
    steps: [
      { id: "stability", label: "Four 1080p cameras for 24 hours", args: ["--suite", "stability", "--stability-minutes", "1440"], estimateS: 86_700, telemetry: true },
    ],
  },
};

export function stepsFor(profile, { webgl = false } = {}) {
  const p = PROFILES[profile];
  if (!p) throw new Error(`Unknown profile ${profile}`);
  return [...p.steps, ...(webgl && p.optional?.webgl ? [p.optional.webgl] : [])];
}

export function estimateSeconds(profile, options) {
  return stepsFor(profile, options).reduce((a, s) => a + s.estimateS, 0);
}

export function formatDuration(seconds) {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}
