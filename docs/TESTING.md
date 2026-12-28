# Testing and measurement

[Performance results](PERFORMANCE.md) · [Hardware qualification](HARDWARE_QUALIFICATION.md) · [Development](DEVELOPMENT.md)

## Test layers

| Layer | Command | What it covers |
|---|---|---|
| Rust unit tests | `cd worker && cargo test --release --locked` | Framing, destination policy, Annex B and codec strings, H.265 CRA key frames, MPEG-TS demux |
| Node unit tests | `node --test tests/unit/*.test.cjs tests/unit/*.test.mjs` | Framing parser, window and asset policy, CSP, validation, store, launch options, camera session backpressure and backoff, measurement stamp, bench statistics |
| End-to-end smoke | `node tests/e2e/smoke.mjs` | Real window and authenticated synthetic RTSP: video renders, stamps decode, frames are closed, workers report restrictions, no secret in worker argv or environment, lock within 100 ms with zero canvases, unlock restores, no surviving processes, only configuration files written, no credential in host output |
| Qualification kit unit tests | included in the Node unit tests (`tests/unit/qualify.test.mjs`, `mjpeg.test.mjs`) | ZIP writer and modes, results ZIP verification and tampering, sanitizer (whole-word names), acceptance rules (including sleep and lock during a run, closed console, macOS decoder observation), profiles, finalize, interrupted-run recovery, missing worker, failing step, second instance, MJPEG packetization, stamp-miss accounting |
| Camera experiment unit tests | `tests/unit/camera.test.cjs` | Mocked devices and host: stop of every kind during activation, late streams released, overlapping starts refused, refused and failed requests, no restart after the camera ends, one-shot gate and lock rules |
| Qualification console end-to-end | `electron tests/e2e/console-harness.cjs OUT tour` (or `cancel`) | Real console window: menu, compatibility check, profiles, results, clean-up, camera experiment with Chromium's fake camera (starts only on Start, no microphone, released on lock, console page itself refused); `cancel` starts a quick run, stops it and checks the partial report |
| macOS decoder observation | `tests/unit/ioclients.test.cjs` | IOKit user-client parsing: only Live's own pids are attributed; other processes recorded by name only |
| Results ZIP integrity | `node qualify/engine.mjs verify --zip FILE` | Every file against `SHA256SUMS`, the ZIP against its `.sha256`; changed files named; exit code 1 on any problem |
| Unattended qualification | `tests/unit/campaign.test.mjs` (fixture bench `tests/fixtures/fake-bench.mjs`, selected with `SFL_BENCH_SCRIPT`, test-only) | Windows Complete end to end in seconds, retry of a step that measured nothing, no retry of a measured FAIL, endurance gate, stop from another window, crash and resume, low storage, Mac Essential reuse and its 20-minute limit, no start without `--yes` |
| System load and logs | `tests/unit/sysmon.test.mjs` | vm_stat, sysctl and /proc parsing, sleep gaps, other-load attribution, bounded files, no host or home in the output, log rotation, lock events making a run BLOCKED |
| Audit L1 and L2 | `tests/unit/qualify.test.mjs` (L1, L2 and equivalent cases), `tests/unit/campaign.test.mjs` (address scan of the consolidated ZIP, restart locks) | Every IPv6 form, exports of a real `finalize`; absent, empty-but-monitored and interrupted sessions; lock pairs; missing and failed configurations, missing tiles, suite errors, partial endurance runs; stale locks with a reused process id |
| Windows launch paths | `tests/unit/windows-launch.test.mjs`; on the hosted runner, the `final-kit` Windows steps | .NET hashing and unzip, module-path isolation in the bootstrap, launchers and engine. Hosted: the cause reproduced, setup through Windows PowerShell 5.1 with PowerShell 7's module path (fresh Node.js download), PowerShell 7 and CMD, a damaged binary refused, compressed-duration campaigns through the launcher (stop, crash and resume, clean-up, ZIP verification), the detached Codex command with the real bench, the handoff's exact retrieval and command from `CODEX-WINDOWS.md` (download of the run's own artifact, damaged kit refused, Windows PowerShell 5.1, fresh setup, detached start, stop, clean-up), compressed-duration failure, retry, interruption and gate runs, and a damaged results ZIP refused. Branch `bench/…-finalkit…-winonly` runs Windows only |
| Packaged verdict cases (hosted) | `final-kit` job, Windows: fixture bench through `Run-Full-Qualification.cmd` | A fully successful synthetic run gives PASS; R1, R1b, R2 (H.265 Main 10, MJPEG) give FAIL; a lock gives a BLOCKED gate and a NOT TESTED 24-hour stage; low storage stops (INTERRUPTED). macOS: Mac Essential started in the background, stop, crash and resume, damaged ZIP and worker refused. The durable download line is run byte for byte in Windows PowerShell 5.1 and 7 |
| Launcher rehearsal (hosted) | `final-kit` job: `Run-Full-Qualification.cmd --yes --rehearsal` from the fresh kit | The real launcher path with shortened stages; the consolidated ZIP is verified. Never qualification evidence |
| Measurements | `node bench/run.mjs --suite …` | See below |
| Hosted CI | PRs into and pushes to `integration/standalone-live` | Unit tests, the smoke test and the qualification console end-to-end test (fake camera) on `windows-latest`, `macos-15` and `ubuntu-24.04` |
| Hosted measurement | Push to `bench/<name>` (all platforms, full suites), `bench/<name>-windows-…` (Windows only), `bench/…-diag…` (smoke suite only), `bench/…-compare…` (painter comparison only), `bench/…-finalkit…` (both owner kits built at that revision and verified from a fresh extraction), `bench/…-campaign…` (SL-A01b preparation: kit build and self-test on macOS and Windows, targeted suites, Windows 60-minute stability), `bench/…-endurance…` (60-minute 4 × 1080p stability only) | Artifacts for 30 days; copy accepted results to an `evidence/*` branch |

`./run.sh test` and `.\run.ps1 test` run all three test layers. On Linux without a display use `xvfb-run -a`.

## Bench suites

| Suite | Content | Typical length |
|---|---|---|
| `smoke` | 2 × 720p, one run | 30 s |
| `matrix` | 1×720p, 4×720p, 4×1080p with five repetitions; 2×720p, 1×1080p, 2×1080p, 1×720p30, 4×720p15, 2×1080p30 once. Grid, full screen, lock, unlock and layout timings | 12 min |
| `engines` | retina and FFmpeg over H.264 profiles, B-frames, GOP 1/2/4 s, 15/25/30 fps | 15 min |
| `enginecore` | retina and FFmpeg at 1×720p, 4×720p, 4×1080p with worker children counted | 3 min |
| `codecs` | H.265 Main and Main 10 on both engines, unsupported path | 2 min |
| `faults` | 5 s and 60 s outages, source restart, worker kill, renderer crash, lock cycles, layout and full-screen churn, idle lock, missing stream, six launch cycles | 6 min |
| `compare` | Canvas 2D versus WebGL at 4 × 1080p, three runs each | 4 min |
| `stability` | 4 × 1080p25 (`--stability-preset`) for `--stability-minutes`; records stalls over 2 s, worker private memory and live heap, warm-up-adjusted growth (diagnostic only) | as set |
| `quick` | 1×720p, 2×720p, 4×720p, 1×1080p, 4×1080p with full screen and lock, then a 5 s outage and a worker kill | 3–6 min |
| `pacing` | 4 × 1080p, `immediate` against `vsync` presentation, interleaved repetitions | 1 min per run |
| `substream` | 4 × 1080p with 640 × 360 substreams in the grid and the main stream full screen; switch times | 1 min per run |
| `capacity` | 4 × 1080p grid only (with `--lab-mode replay` in the full profile) | 30 s per run |
| `hardware` | 1 × 1080p, 4 × 1080p H.264 and 1 × 720p H.265 with the decoder preference from `SFL_DECODER_PREFERENCE` | 2 min |
| `mjpeg` | 1 × 720p25 and 4 × 720p15 through the lab's RFC 2435 fixture | 1 min |
| `resilience` | five repeated outages, a concurrent outage, camera removal and return, minimise and restore, rapid switching, quitting while reconnecting | 2 min |

Options: `--presentation immediate|vsync`, `--lab-mode live|replay` (replay records carry `labMode: "replay"` and no latency), `--progress` (machine-readable progress lines and `cancel` on stdin for the qualification console).

Diagnostics outside the bench: `node bench/stamp-check.mjs` (stamp readability after software decoding of H.264, H.265 Main and Main 10 and MJPEG at several bitrates) and `node bench/worker-soak.mjs` (workers only, live heap and memory every second).

Each measurement window also records where frames went missing: generator frames and lag, worker drops, host credit drops and renderer receipts (`grid.pipeline`).

Outputs go to `.bench/<timestamp>/` (or `--out DIR`): one JSON per scenario and `summary.json`. Aggregate several directories with `node bench/aggregate.mjs OUT.json DIR…` and print a digest with `node bench/digest.mjs DIR`. Screenshots and the walkthrough come from `node bench/showcase.mjs --out DIR`.

## Methodology notes

- Timing and stamp methodology: [PERFORMANCE · method](PERFORMANCE.md#method).
- Frame rate uses the time actually spanned by the reports. The first version used the nominal window and under-reported (22 of 25 fps); the regression test in `tests/unit/stats.test.mjs` fails on that formula.
- Engine first-frame runs randomise the start phase within one GOP.
- Endurance runs set the inactivity limit to twice the planned duration plus an hour (`--idle-seconds`, at most 48 hours) because nobody touches the window. A hosted Windows run whose measurement windows overran (about 87 s each) was locked by the earlier fixed 3600 s limit at minute 41, as designed.

## Regression tests added for defects found here

| Defect | Test | Shown failing before the fix |
|---|---|---|
| Encoded `%2e%2e` asset paths were normalised rather than refused | `asset mapping refuses traversal and encoded separators` | Yes (returned a path inside the root) |
| `//server/share` data directories normalised to `/server/share` on POSIX | `launch options refuse packaged runs, network data paths and unknown scopes` | Yes |
| H.265 CRA key frames not recognised, so every H.265 frame was dropped | `hevc_cra_pictures_are_random_access_points` (Rust) | Observed 0 of 76 frames delivered before the fix |
| Delivered fps under-reported | `delivered fps uses the span between the first and last report` | Yes (22 instead of 25) |
| Worker crash after earlier outages waited the full 5 s backoff | `a successful connection resets the backoff so a later crash restarts quickly` | Yes |
| retina H.265 key frames reached WebCodecs without VPS/SPS/PPS (macOS hosted: retina H.265 never decoded, FFmpeg did) | `detects_missing_parameter_sets` (Rust); hosted macOS rerun decoded retina H.265 at 25 fps | Shown on hosted macOS before and after |
| Worker environment unreadable on non-root Linux made the smoke check fail | Smoke test accepts EACCES (the worker is non-dumpable) | Failed on the first Linux PR run |
| Short stalls froze tiles for a GOP; the bench's synchronous PowerShell call caused such stalls on Windows | Pipeline counters; Windows diagnostic rerun 25 of 25 fps, 0 gaps | Windows diag run before: 24 host drops per camera in 9 s |

## Evidence custody

- Sanitized results live on the branch `evidence/sl-a01a` under `evidence/sl-a01a/`: per-run JSON, `summary-all.json`, digests, screenshots, the walkthrough, the HTML report and `SHA256SUMS`.
- The evidence branch is append-only and is never merged into product branches.
- Records contain no credentials, no camera addresses other than loopback, no personal data and no frames other than the synthetic screenshots and walkthrough.
- Each record names its revision and environment, including whether the Chromium OS sandbox was active.
- Never rely only on CI artifacts (30-day retention); copy accepted results to an evidence branch.
