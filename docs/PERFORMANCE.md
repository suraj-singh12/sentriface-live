# SentriFace Live performance record

[Project state](PROJECT_STATE.md) · [Testing](TESTING.md) · [Known limitations](KNOWN_LIMITATIONS.md)

## Read this first

Every figure on this page was **measured on one Linux x86-64 engineering container** on 26 December 2026: Intel Xeon Platinum 8488C, 8 vCPU, 30 GiB, **no GPU**, Xvfb display, software decoding and software compositing, and the **Chromium OS sandbox disabled** because the container can only run as root. The synthetic lab (MediaMTX, generators and x264/x265 encoders) ran on the same machine; its cost is reported separately and excluded from Live's figures.

These results establish that the architecture works end to end and where its costs sit. They do **not** qualify physical Windows 11, Intel integrated graphics, the Apple M3 8 GB, real hardware decoding, physical cameras, glass-to-glass latency or installed firewall enforcement. Hosted Windows and macOS runs were **not executed**: the repository could not be created from this environment (GitHub returned HTTP 403), so no GitHub Actions runner was available.

Raw records, per-run JSON and the aggregated `summary-all.json` are on the evidence branch `evidence/sl-a01a` (see [Testing · evidence custody](TESTING.md#evidence-custody)).

## Method

| Item | How it is measured |
|---|---|
| Source-to-render latency | The generator writes wall-clock milliseconds and a frame counter into a 2×40-cell luma stamp in every frame before encoding. The renderer reads the stamp back from each decoded `VideoFrame` (`copyTo` of the stamp rows) and subtracts it from the paint time. Same machine, same clock. Covers generator pipe, encoder, RTSP server, worker, host, bridge, decode and paint. Excludes display scan-out, so it is **not glass-to-glass** |
| Delivered fps | Painted frames divided by the time actually spanned by the first and last per-second report in the window |
| Dropped frames | Gaps in the stamped frame counter among painted frames |
| Frame interval | Time between successive paints, p95 |
| CPU | Electron `app.getAppMetrics()` per process (percent of one core), plus `pidusage` for each worker and its children. 100% = one core |
| Memory | Linux PSS from `/proc/<pid>/smaps_rollup` (shared pages apportioned). Windows and macOS runs would use private bytes |
| Lab cost | `pidusage` over MediaMTX, generator and encoder processes |
| Lock to hidden | From the lock request to the second animation frame after the lock screen is committed, with zero canvases left in the document |
| First frame | From session start to the first painted frame of every camera. Bounded by the key-frame interval (GOP), so engine runs randomise the start phase |
| Repetitions | Five repetitions for 1×720p, 4×720p and 4×1080p (retina, H.264 High, 25 fps); one run for secondary combinations; three for the renderer comparison |

## Camera matrix · retina engine, H.264 High, Canvas 2D

Medians across repetitions. Worst tile per run, then median across runs.

| Cameras × preset | Runs | Delivered / source fps | Dropped | Latency p50 / p95 ms | Interval p95 ms (limit) | Live CPU % | Live PSS MiB (peak) | Worker CPU % / MiB | Lab CPU % |
|---|---:|---|---:|---|---|---:|---|---|---:|
| 1 × 720p25 | 5 | 25 / 25 | 0% | 50.5 / 52.7 | 42.1 (60) | 3.9 | 723 (770) | 0.4 / 2.1 | 23 |
| 1 × 720p30 | 1 | 30 / 30 | 0% | 43.7 / 46.3 | 35.9 (50) | 4.5 | 724 (757) | 0.4 / 2.1 | 26 |
| 1 × 1080p25 | 1 | 25 / 25 | 0% | 54.5 / 56.8 | 42.4 (60) | 4.5 | 783 (844) | 0.4 / 2.2 | 40 |
| 2 × 720p25 | 1 | 25 / 25 | 0% | 53.5 / 56.3 | 45.8 (60) | 5.5 | 768 (787) | 0.7 / 2.7 | 45 |
| 2 × 1080p25 | 1 | 25 / 25 | 0% | 61.8 / 64.8 | 44.5 (60) | 9.2 | 787 (858) | 0.9 / 3.0 | 83 |
| 2 × 1080p30 | 1 | 30 / 30 | 0% | 55.5 / 58.8 | 42.0 (50) | 10.7 | 771 (855) | 1.0 / 2.9 | 99 |
| 4 × 720p15 | 1 | 15 / 15 | 0% | 82.6 / 86.8 | 72.9 (100) | 6.8 | 719 (805) | 1.1 / 3.7 | 55 |
| 4 × 720p25 | 5 | 25 / 25 | 0% | 58.5 / 62.6 | 47.0 (60) | 10.5 | 718 (807) | 1.5 / 3.8 | 93 |
| 4 × 1080p25 | 5 | 25 / 25 | 0% | 69.0 / 79.6 | 50.6 (60) | 18.5 | 759 (881) | 1.6 / 4.2 | 173 |

Per process at 4 × 1080p25 (median of five): renderer 13.3% CPU and 569 MiB, GPU process 1.5% and 36 MiB, browser 0.6% and ~100 MiB, four workers 1.6% and 4.2 MiB in total. Worst single-run latency p95 at 4 × 1080p: 81.5 ms.

Full screen (one tile shown, the others stop decoding): entering took 9 to 34 ms; the full-screen tile kept 25 fps with latency p95 60 to 63 ms at 4 × 1080p.

**Memory finding.** About 450 MiB of the renderer's PSS is shared memory that Chromium allocates once decoding starts, even with one 720p camera (JS heap 17 MiB, anonymous 62 MiB). It is the software decode and composite path of this GPU-less container. It is the main reason the container tree sits at 720 to 780 MiB regardless of camera count, above the proposed 600 MiB M3 figure. Whether the hardware path on Windows and the M3 behaves differently is an open SL-A01b question (risk R-3).

## Engine comparison · retina versus FFmpeg (same streams)

FFmpeg engine = test-only FFmpeg 8.1.4 CLI under the worker, `-c copy` remux to MPEG-TS, no decode. Worker figures include the ffmpeg child process (accounting fixed during this assignment).

| Configuration | Engine | Latency p50 / p95 ms | Worker CPU % | Worker MiB | Live CPU % | First frame median (range) ms |
|---|---|---|---:|---:|---:|---|
| 1 × 720p25 | retina | 50.3 / 52.4 | 0.4 | 2.1 | 3.9 | 1147 (222–2077) across all 25 fps runs |
| 1 × 720p25 | FFmpeg | 130.2 / 132.8 | 0.6 | 24.1 | 4.0 | 2300 (1292–2617) across all 25 fps runs |
| 4 × 720p25 | retina | 58.9 / 62.9 | 1.4 | 3.7 | 10.6 | |
| 4 × 720p25 | FFmpeg | 131.3 / 133.8 | 2.3 | 60.9 | 11.6 | |
| 4 × 1080p25 | retina | 75.2 / 84.9 | 1.6 | 4.2 | 18.7 | |
| 4 × 1080p25 | FFmpeg | 157.6 / 167.8 | 2.5 | 55.8 | 19.4 | |

First-frame times sample a random start phase within the 2 s GOP. Retina's first frame is bounded by connection plus the wait for the next key frame. FFmpeg adds its probe (about 1 s here).

Profile and stream-structure coverage (one run each, 1 × 720p25 unless noted, both engines, all at 100% delivered and 0% dropped):

| Stream | Codec string seen | retina p50 ms | FFmpeg p50 ms | Note |
|---|---|---:|---:|---|
| H.264 Constrained Baseline | avc1.42C01F | 49.4 | 129.6 | |
| H.264 Main | avc1.4D401F | 50.5 | 130.8 | |
| H.264 High | avc1.64001F | 50.4 | 130.7 | |
| H.264 High 1080p | avc1.640028 | — | — | in the matrix |
| H.264 Main, 2 B-frames | avc1.4D401F | 210.9 | 291.1 | Decoder holds about 165 ms for reordering. Prefer camera profiles without B-frames |
| GOP 1 s / 4 s | avc1.64001F | 50.7 / 50.4 | 130.1 / 130.5 | GOP changes the first-frame wait, not steady latency |
| 15 fps / 30 fps | avc1.64001F | 77.4 / 43.8 | 210.7 / 110.4 | Latency scales with frame period in both |
| H.265 Main / Main 10 | hvc1.1.6.L93.90 / hvc1.2.4.L93.90 | not decodable | not decodable | No software HEVC decoder in Chromium. Both engines delivered the stream; the tile showed the H.264 fallback guidance and stopped retrying |
| MJPEG | — | not executed | not executed | Lab interop: MediaMTX rejected FFmpeg's RFC 2435 packets ("received wrong fragment") |

**Selection: retina.** About 80 ms lower latency at every load, roughly 1.1 s faster first frame on average, 2 to 4 MiB instead of 24 to 61 MiB per camera, one process instead of two, and it is the only engine that can take credentials without exposing them on a command line. FFmpeg remains the compatibility fallback to evaluate against physical cameras in SL-A05. See [D-L05](DECISIONS.md).

## Renderer comparison

| Painter | 4 × 1080p25, three runs | Result |
|---|---|---|
| Canvas 2D | 25 fps, latency p95 79.1 ms, Live CPU 18.5% | Measured |
| WebGL | — | **Not executed.** WebGL is disabled in this container (`webgl: disabled_off`). The painter fell back to Canvas 2D, so those three runs repeat the Canvas 2D measurement. The tile now reports the painter actually in use |

WebGPU was not evaluated: no measured bottleneck justified it.

## Bridge

The typed MessagePort bridge carried 4 × 1080p at 25 fps with worker-to-paint p95 of 25 to 35 ms (including decode and paint). No bottleneck was observed, so the alternative private-protocol bridge was not built. Recorded as [D-L07](DECISIONS.md).

## Faults and recovery · 2 × 720p25

Run at `39f3e89` after the backoff fix (the first run at `9e405cb` is kept in evidence).

| Scenario | Result |
|---|---|
| Source stopped 5 s | Recovered 1.91 s after the source returned. Other tile kept playing |
| Source stopped 60 s | Recovered 1.92 s after the source returned. Tile alternated reconnecting and offline, as designed |
| Source restarted at once | Recovered in 55 ms |
| Worker killed (SIGKILL) | Video back after 2.07 s (6.07 s before the fix) |
| Renderer crash (forced) | App reloaded behind the lock screen, no stale video. Chromium reported the crash 24.7 to 41.4 s after it was forced in this container; Live's own reload then took about 0.35 s and video returned 1.5 to 2.0 s after unlock. The detection delay needs checking on a normal desktop |
| 10 lock and unlock cycles | Lock to hidden p50 31.3 ms, max 32.6 ms. Zero canvases while locked |
| 20 layout changes, 20 full-screen transitions | p50 32 ms each, max 33.8 ms. Streaming afterwards |
| Inactivity lock with frames flowing | Locked 6.03 s after the last input with a 6 s limit. A separate 25-minute run with the default 5-minute limit also auto-locked at minute 5 while all four streams played, and stopped the workers 2 minutes later |
| Missing stream path | Tile offline with guidance, retrying (4 restarts in 9 s), other tile streaming |
| Six launches and shutdowns | Ready-to-show 260 to 272 ms. Shutdown 118 to 140 ms. Zero surviving processes |

## Stability · 4 × 1080p25, 25 minutes

| Measure | Minute 1 | Minute 25 | Result |
|---|---|---|---|
| Delivered fps (mean of tiles) | 25 | 25 | every minute 25 |
| Latency p95 (worst tile) | 77.5 ms | 78.5 ms | 76.9 to 79.1 ms throughout |
| Dropped frames | 0 | 0 | 0 in 25 minutes |
| Live tree PSS | 722 MiB | 710 MiB | first three minutes 720, last three 719 (−0.1%) |
| Workers total | 4.4 MiB | 4.8 MiB | +9.1% (+0.4 MiB), flat from minute 10 to 25 |
| Restarts | — | — | 0 |
| Shutdown | — | 93 ms | 0 survivors |

A 60-minute run was not possible: one command in this environment is limited to 30 minutes and background processes do not survive between commands. The 24-hour procedure is in [HARDWARE_QUALIFICATION.md](HARDWARE_QUALIFICATION.md).

## Startup and shutdown

| Measure | Value |
|---|---|
| Spawn to ready-to-show | 259 to 335 ms across all runs (median about 290 ms) |
| Spawn to interface answering | about 1.27 s (quantised by the harness's 1 s readiness poll) |
| Session start to first frame | 104 to 2077 ms, dominated by the GOP phase |
| Cold versus warm launch | No measurable difference in this container (cold 263 ms, warm 260 to 272 ms ready-to-show). OS file caches could not be dropped |
| Shutdown | 90 to 174 ms. Zero surviving workers or Electron processes in every run |

## Disk writes

During 65 measurement windows the Electron processes and workers wrote 0 bytes to block devices (`/proc/<pid>/io write_bytes`), but the data directory was on tmpfs, which `write_bytes` does not count. A final run at `76d147a` with the data directory on the XFS workspace disk measured 16,384 bytes written by all Live processes during a 7-second, 2 × 720p window (one second of one 720p stream is about 250 KB encoded and 34 MB decoded), consistent with Chromium bookkeeping rather than media. This is still partial evidence; Windows and macOS need their own measurement. The file inventory after every run held only `cameras.json`, `workspace.json` and small Chromium bookkeeping files (none above 300 KiB, no media), which the next launch sweeps. Workers run with a zero-byte file-size limit on Linux and macOS.

## Hardware decoding

Not observable here. Chromium reported `video_decode: disabled_software` and no GPU devices. `isConfigSupported` reported H.264 supported only without the hardware preference, and H.265 unsupported under every preference. The bench can launch with `--decoder-preference=prefer-hardware` and records whether frames decode; on Windows the harness also samples the GPU Video Decode engine counters ([scripts/windows-gpu-telemetry.ps1](../scripts/windows-gpu-telemetry.ps1)). Both belong to SL-A01b.
