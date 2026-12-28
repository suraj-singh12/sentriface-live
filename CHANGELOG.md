# Changelog

Unreleased engineering history. There are no releases.

## SL-A01b · corrected kits · 28 December 2026 (later)

### Fixed (qualification tool only; D-L50)
- After a retry, the endurance gate and the safety check ignored a crash measured in the first attempt (R1b).
- A first attempt cancelled by the storage guard could be retried, lose its stop and read PARTIAL instead of INTERRUPTED (R1b).
- A stage interrupted again on resume judged its superseded attempts, so an earlier attempt's failure could make the run FAIL (R3b).
- A planned hardware-only run without a record, or one that did not stream, could be passed by the others (R2b); the same for planned MJPEG scenarios.

### Added
- Fixture bench modes for a fully successful synthetic run, Main 10 and MJPEG failures, orphans and per-suite once/twice failures; packaged verdict cases in the `final-kit` job; Mac Essential background start, stop, crash and resume on hosted macOS; a binary-safe PowerShell download line for the durable kit copy.

### Delivered
- Kits at `80b5372`: Windows Complete `b65f1b83…c5fd`, Mac Essential `1bb967c5…98fd` (run 52237168123). `daf4ed0` superseded and kept.

## SL-A01b · readiness audit · 28 December 2026

### Fixed (qualification tool only; D-L48)
- A retried step in a multi-step stage replaced the stage's verdict, so a failure measured before the retry could be reported as PARTIAL (R1).
- H.265 passed when Main decoded although Main 10 failed without guidance; MJPEG passed when one scenario never streamed (R2).
- The unattended run could never report PASS, even when every measurement met its target, because it required each stage to pass alone (R3).

### Not changed
- The delivered Windows Complete kit at `daf4ed0` (see the tracker for why it is kept).

### Documentation
- SL-A02 integration plan (proposal): minimum integration, authorisation, locking, continuity, prototypes P1–P6, physical dependencies and Edge changes for G3 (`docs/SL-A02-PLAN.md`).
- Durable preservation (D-L49), the D-L48 review procedure (SOP), remaining physical acceptance (HARDWARE_QUALIFICATION), the durable kit download (CODEX-WINDOWS), resume steps (AGENTS, HANDOFF).

## SL-A01b · final pre-physical pass · 27 December 2026

### Fixed
- Independent Linux audit L1: IPv6 addresses are now sanitized in every export (D-L45).
- Independent Linux audit L2: checks no longer pass without measurement coverage (D-L46). This covers uninterrupted monitoring, lock surface counts, missing or failed configurations, missing tiles, suite errors, partial endurance runs and failed hardware runs.
- A minute of an endurance run without any tile report was counted as video.
- A lock left from before a restart could block the next start when its process id was reused. The decoder-telemetry sampler could outlive a crashed engine. Laboratory events grew without bound over 24 hours (D-L47).
- The report's "went to sleep or locked" banner missed sleep gaps found by the whole-computer monitor.

### Changed
- The Codex handoff reads the current kit from the private machine-readable record `records/live-windows-ready.json`. The hosted final-kit job runs the handoff's exact steps.

### Verified
- Kits at `daf4ed0`. Hosted final-kit run 52156719991 passed on the first attempt; evidence `evidence/sl-a01b-prep/final-kit-r4/`. Handoff record READY.

## SL-A01b · unattended qualification · 27 December 2026

### Fixed (later the same day)
- Windows launcher started from PowerShell 7: Windows PowerShell 5.1 inherited PowerShell 7's module path and could not find `Get-FileHash` (final-kit run 52143085481). The bootstrap now hashes and unzips with .NET and uses Windows PowerShell's own module folders; the launchers and the engine clear the inherited path (D-L42). Checksum checks unchanged.
- Windows Complete stopped at its integrity stage on every Windows PC (a second `.exe` on the binary names).
- `--detach` dropped the other options (for example `--rehearsal`); `--plan` waited for a key.

### Added
- Owner M3 records analysed as mixed-workload evidence (D-L43).
- One-click unattended qualification: `Run-Full-Qualification.cmd` / `.command`, the console item **Run all qualification tests**, and `node qualify/engine.mjs campaign --preset windows-complete|mac-essential|auto [--yes] [--status] [--stop] [--new]`. Presets Windows Complete (about 26 hours) and Mac Essential (about 20 minutes, no endurance). Checkpoints, resume after interruption, safe stop from another window, one retry only for steps that measured nothing, a safety review before 24 hours, storage and memory safeguards, bounded log rotation, a temporary no-sleep request, and one consolidated ZIP with an executive dashboard, verified before the run reports success (D-L36, D-L39).
- `--detach` for automation agents (started through Windows Explorer, so it does not depend on the agent's terminal) and the [Codex handoff](user-docs/qualification/CODEX-WINDOWS.md).
- Whole-computer load diagnostics with "other load" attribution per minute (D-L38); sleep, lock, display, power and graphics events recorded by SentriFace Live itself while it measures.
- Per-window catch-up, source-shown and laboratory-rate diagnostics; minute classification for endurance runs (D-L37).
- Compressed-duration orchestration tests with a fixture bench (whole sequence, retry, measured failure, endurance gate, stop, crash and resume, low storage, reuse).

### Fixed
- Frame rates used the renderer's wall clock; now monotonic time.
- Stamp reads allocated a new buffer for every measured frame; buffers are reused.
- Windows decoder telemetry grew without bound on long steps (D-L40).
- The console kept the display awake, which can prevent the screen lock; it now only prevents sleep (D-L39).

## SL-A01b preparation · final non-physical pass · 27 December 2026

### Fixed
- macOS memory: the process-tree total mixed the application's physical footprint with the workers' resident size; it now uses the workers' own footprint (D-L34).
- A sleep or screen lock during a measured test was not recorded; it now makes the mandatory check `uninterrupted` BLOCKED (D-L33).
- Closing the qualification console during a run left the run going; it now cancels with partial results.
- The results sanitizer replaced short user or computer names inside other words (for example in `maxOpenFrames`); names are now replaced as whole words only (D-L35).

### Added
- `node qualify/engine.mjs verify --zip FILE`: checks a results ZIP against its `SHA256SUMS` and `.sha256` and names changed files.
- Stamp diagnostics for unreadable H.265 frames: miss reasons and decoded-frame format in every record.
- macOS decoder observation during hardware-only runs: IOKit user clients held by SentriFace Live's own processes, recorded as an observation, not proof (D-L32). The `final-kit` CI job records it on hosted macOS.
- [SL-A02 integration experiment specification](docs/SL-A02-SPEC.md) (proposal only).

## SL-A01b preparation · final correction pass · 27 December 2026

### Fixed
- Camera experiment activation race: Stop, Escape, lock, sleep, cancellation or closing the window while the camera was starting could let it come back on (reproduced on `3dacaa1`). Starts are now invalidated by any stop and a late stream is released at once; only one start at a time; the host grants one video-only request per Start press, refuses arming while locked and never re-arms on unlock. 12 unit tests with mocked devices and new end-to-end checks.
- Hardware decoding verdict: decoding under the hardware-only preference was reported as a hardware-decoding PASS. A PASS now needs Windows GPU Video Decode telemetry from SentriFace Live's own GPU process during that codec's measurement window, with the preference set; otherwise the result is inconclusive (PARTIAL). H.264 without a hardware decoder is FAIL, H.265 UNSUPPORTED; each codec is judged on its own.
- Overall verdict: missing or inconclusive mandatory evidence can no longer give a PASS (a quick test is PARTIAL; a Mac cannot reach PASS without decoder telemetry).
- Windows decoder telemetry now covers the whole step and is written incrementally, with process ids, so it can be attributed.
- Report wording ("1 cameras", double full stop).

### Changed
- Windows worker memory is described as open: allocator retention is the leading, unconfirmed explanation. No optimization was made and the acceptance definition is unchanged.
- CI: `bench/*-finalkit*` builds both owner kits at the pushed revision and verifies them from a fresh extraction.

## SL-A01b preparation · pre-physical engineering and owner qualification kit · 27 December 2026

### Added
- Owner qualification kit for the Apple M3 and Windows 11: `Test-`/`Start-SentriFace-Live` launchers, setup without administrator rights (pinned Node.js, npm, Electron, prebuilt and checksum-verified worker, lab runtime), qualification console with the nine-step menu, quick/full/one-hour/24-hour profiles, automatic offline reports, JSON, CSV, sanitized logs, SHA256SUMS and results ZIPs, interrupted-run recovery and clean-up.
- Optional built-in camera experiment in the console (video only, isolated session, nothing saved).
- Worker self-reported memory, CPU and live heap; `sentriface-live-probe` for the macOS physical footprint.
- Presentation option (immediate or per-refresh), grid-substream strategy, replay fixtures, MJPEG RTSP fixture, new bench suites (quick, pacing, substream, capacity, hardware, mjpeg, resilience), stamp check and worker soak tools.
- Hosted campaign job building and self-testing the kits on macOS and Windows.

### Fixed
- Saving the camera list froze the tiles of cameras that had not changed (no port after the session restart). Only changed cameras restart; recreated sessions reopen their tile's port. Smoke test added.
- Stamp misses on hardware-decoded H.265 were counted as dropped frames (23–28% reported; actually 0.44%).
- The bench's external worker sampling (PowerShell on Windows, `ps` on macOS) ran on the measurement path; workers now report themselves.
- Scenarios that could not stream left their application running.
- Survivor detection could count the bench's own parent shells.
- Windows lab runtime extraction failed in folders with long paths (FFmpeg archive beyond 260 characters).
- GPU probe output was lost on Windows; feature status was read before the GPU process started.

## SL-A01a · hosted synthetic media prototype · 26 December 2026

### Added

- Electron host with `app://live`, strict CSP, in-memory session, denied permissions and navigation, and a ten-operation typed preload bridge.
- Per-camera Rust ingest worker with the retina engine (selected) and a test-only FFmpeg remux engine; bounded output queue, IP-literal destination policy, secrets on stdin only, self-applied OS restrictions.
- React and Mantine interface using SentriFace Edge's r4 tokens: 1, 2 and 4 layouts, full screen, connection states, unsupported-stream guidance, manual and inactivity lock, demonstration session, camera management, light and dark appearance.
- WebCodecs decoding with a bounded decode queue, Canvas 2D painter and a WebGL painter for comparison.
- Synthetic camera lab (MediaMTX on loopback, stamped generator frames) with SHA-256-pinned test binaries.
- Unit tests, a real-window end-to-end smoke test, the bench harness, showcase capture, a CI workflow prepared for Windows, macOS and Linux, launchers for PowerShell and POSIX shells.
- Continuity records: tracker, handoff, roadmap, decisions, architecture, testing, performance, security model, Edge integration proposal, limitations and operator guide.

### Fixed during qualification

- Asset paths with encoded dots were normalised instead of refused.
- Network data directories (`//server/share`) were accepted on POSIX.
- H.265 open-GOP (CRA) key frames were not recognised, so no H.265 frame reached the decoder.
- The bench under-reported delivered frame rate (22 of 25 fps).
- The bench did not count the FFmpeg engine's child process or apportion shared memory.
- A worker crash after earlier outages waited the full 5 s backoff (6.07 s measured, now 2.07 s).
- WebGL fallback to Canvas 2D was reported as WebGL.
- The narrow-window sidebar showed a horizontal scrollbar and clipped status dots.
- Synthetic camera labels wrapped onto the next pixel row.

### Fixed during hosted qualification (Windows, macOS, Linux runners)

- Electron 45 no longer downloads its runtime on install; setup and CI now fetch it explicitly.
- Bench messages over Electron's stdout did not arrive on Windows; the bench uses a private named pipe or Unix socket.
- The smoke test failed on non-root Linux because the non-dumpable worker's environment is unreadable; that is now accepted as the stronger outcome.
- retina H.265 key frames lacked parameter sets, so retina H.265 never decoded where hardware HEVC exists (macOS).
- One short stall froze a tile for up to a GOP; stall tolerance widened (host 24 frames, decoder backlog 12).
- The bench's synchronous PowerShell call blocked the main process on Windows and caused the drops it measured.
- Renderer and generator clocks: latency now uses the wall clock (macOS drift).
- The WebGL painter comparison never used WebGL. The bench requested the painter before the session started, the host refused the change and the bench ignored the refusal; the bench now writes the painter into the saved workspace before launch and records the painter in use. Separately, switching painter at run time reused a canvas that already held a 2D context, which by specification cannot then give a WebGL context; each painter now gets a fresh canvas, and the smoke test checks that a run-time switch uses WebGL wherever a fresh canvas can (true on hosted Windows and macOS).
- Hosted Windows endurance runs: the bench waited on PowerShell process queries during sampling, a failed suite left the application running until the job limit, the fixed one-hour inactivity limit locked long runs, and samples taken before the first worker figures counted as zero memory. Sampling no longer waits on those queries, the bench always quits and exits, the endurance inactivity limit follows the run length (override now up to 48 hours), and incomplete samples are left out (unit tests added).
