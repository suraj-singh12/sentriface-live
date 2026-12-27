# SentriFace Live performance record

[Project state](PROJECT_STATE.md) · [Testing](TESTING.md) · [Known limitations](KNOWN_LIMITATIONS.md)

## Read this first

Measurement sets recorded here: the SL-A01b preparation campaign of 27 December 2026 ([below](#sl-a01b-preparation--27-december-2026)), and two sets from 26 December 2026, both with synthetic streams and the synthetic lab on the same machine (its cost is reported separately and excluded from Live's figures).

1. **Hosted GitHub Actions runners** at revision `16fcb8a` (bench run [51966286151](https://github.com/suraj-singh12/sentriface-live/actions/runs/51966286151)), plus the painter comparison at `4eb12e2` and 60-minute stability at `ec6ac32` (macOS, Linux) and `f13d4e2` (Windows). See [Hosted runners](#hosted-runners--windows-macos-and-linux). These are virtual machines: no Intel iGPU, no physical Apple M3, Hyper-V video on Windows.
2. **One Linux x86-64 engineering container**: Intel Xeon Platinum 8488C, 8 vCPU, 30 GiB, **no GPU**, Xvfb, software decoding and compositing, **Chromium OS sandbox disabled** (root only). All sections after the hosted section are container figures.

**Basis correction (27 December 2026, D-L34).** From the final non-physical pass on, macOS process-tree totals on the footprint basis count each worker's own physical footprint instead of its resident size. The hosted macOS figures below were recorded before that change and mix the two bases for the worker share (four workers, a few MiB each). They are not re-measured; the M3 run reports the corrected figure.

Neither set qualifies physical Windows 11, Intel integrated graphics, the Apple M3 8 GB, physical cameras, glass-to-glass latency or installed firewall enforcement. Those belong to SL-A01b.

Raw records, per-run JSON and the aggregated summaries are on the evidence branch `evidence/sl-a01a` (see [Testing · evidence custody](TESTING.md#evidence-custody)).

## SL-A01b preparation · 27 December 2026

New measurements for the pre-physical engineering assignment ([#12](https://github.com/suraj-singh12/sentriface-live/issues/12)). Hosted campaign at `eb620a3` (run [52052395167](https://github.com/suraj-singh12/sentriface-live/actions/runs/52052395167)): macOS 15 on a virtual Apple M1 (3 vCPU, 7 GiB) and Windows Server 2025 on an AMD EPYC 7763 runner (4 vCPU, no GPU; a slower type than the EPYC 9V45 of most SL-A01a Windows runs). Container: the SL-A01a engineering container. None of this is physical hardware.

### Before and after

| Measure | Before (SL-A01a) | After (this assignment) | Reading |
|---|---|---|---|
| macOS 4 × 1080p25 frame interval p95 | 93.1 ms median of 5 (`16fcb8a`) | 60.2 ms median of 3 (58.2, 60.2, 85.2), quick test 66 ms (`eb620a3`) | Better, still at or above the 60 ms limit. The SL-A01a bench sampled every worker with an external `ps` call once a second; workers now report themselves (D-L25). Same runner type, different instances: indicative, not proof |
| macOS 4 × 1080p25 latency p95 | 460 ms median | 85 ms median (84, 85, 475) | Better in two of three runs |
| macOS 4 × 1080p25 memory | 679 MiB working set | 617–665 MiB **physical footprint** (the M3 target's basis) | First footprint measurement. Virtual M1, not an M3 |
| H.265 on hardware decoding (macOS): reported dropped frames | 23–28% | 0.44% | Stamp misses are no longer counted as drops (R-13). Stamps are still unreadable on 26–35% of hardware-decoded HEVC frames; latency comes from the rest |
| Windows bench sampling | PowerShell WMI query per sample | none; workers self-report | Removed the measurement's own disturbance |
| Windows worker memory over 60 min (four workers) | +7.42% working set (external sampler, `f13d4e2`) | working set −47.0%, private bytes +64.1% (+9.4% after warm-up), live heap 0% after warm-up (`eb620a3`) | Open. No growth in the worker's live heap; allocator retention is the leading, unconfirmed explanation for the private-byte rise; working-set basis unreliable (see below) |
| Windows 4 × 1080p25 over 60 min, EPYC 9V45 runner | 25 fps median, latency p95 median 375 ms, 17 minutes above 500 ms (`f13d4e2`) | 25 fps every minute, latency p95 median 92 ms, highest 419 ms, 0 stalls (`eb620a3`) | Better on the same runner type; the external PowerShell sampling no longer competes |
| Tiles after saving the camera list | froze until the layout changed (found here) | keep playing | Defect fixed at `564086d`; smoke test added |
| MJPEG | not testable (lab interoperability) | 25 fps at 1 × 720p25 on macOS and Windows | Through the lab's RFC 2435 fixture (D-L24) |

### Frame pacing · four 1080p cameras (D-L21)

| Platform | Presentation | Runs | Delivered fps | Dropped | Interval p95 ms | Latency p95 ms | Superseded |
|---|---|---:|---|---|---|---|---:|
| macOS (virtual M1) | immediate (default) | 3 | 25.6, 25, 25 | 0% | 85.2, 58.2, 60.2 | 475, 85, 84 | 0 |
| macOS (virtual M1) | vsync | 3 | 23.4, 24.9, 24.9 | 2.1%, 0.5%, 0.6% | 90.1, 76.6, 77.1 | 231, 175, 187 | 7, 2, 2 |
| Windows (EPYC 7763) | immediate | 3 | 15.6–16.2 | 33–36% | 60.0–68.8 | 814–856 | 0 |
| Windows (EPYC 7763) | vsync | 3 | 15.4–16.8 | 31–40% | 59.4–76.1 | 826–862 | 0–1 |
| Container | immediate | 2 | 25, 24.9 | 0% | 50.6, 53.8 | 73, 78 | 0 |
| Container | vsync | 2 | 25, 25 | 0% | 74.3, 55.2 | 107, 115 | 0 |

**Result: immediate stays the default.** Painting once per display refresh did not even out delivery on any platform and added latency. The remaining macOS unevenness is not in Live's scheduling; it needs the physical M3 (compositor and GPU process on real hardware).

### Grid substream · four cameras, 640 × 360 in the grid, 1080p main stream full screen (D-L22)

| Platform | Runs | Grid fps | Interval p95 ms | Latency p95 ms | Live CPU % | Live memory | Full screen fps | Switch to main / back ms |
|---|---:|---|---|---|---|---|---|---|
| macOS (virtual M1) | 2 | 25, 24.9 | 59.2, 55.8 | 75, 83 | 14.3, 13.5 (19–23 with four 1080p) | 423, 413 MiB footprint (617–665) | 25, 25.1 | 576 / 314, 798 / 462 |
| Windows (EPYC 7763) | 2 | 25.1, 22.0 | 55.5, 183.5 | 74, 517 | 15.4, 13.9 (35–36) | 170, 166 MiB private (210–214) | 25, 24.1 | 1297 / 1006, 988 / 761 |
| Container | 1 | 25 | 45.0 | 53 | 7.4 (18) | 742 MiB PSS | 25 | 1268 / 1105 |

With substreams, four cameras met every playback target on the virtual M1 (and its memory stayed under 600 MiB) and in one of two Windows runs; the second Windows run had a burst of late frames. This is a different configuration from four 1080p grid tiles and is reported separately.

### Pre-encoded replay fixtures · four 1080p cameras (D-L23)

| Platform | Runs | Delivered fps | Dropped | Interval p95 ms | Lab CPU % (live lab) | Live CPU % |
|---|---:|---|---|---|---|---|
| Windows (EPYC 7763) | 3 | 19.6, 23.9, 24.5 | 19.9%, 12.3%, 3.1% | 57.1, 49.2, 48.7 | 4.5–5.2 (180–231) | 42–44 |
| macOS (virtual M1) | 3 | 24.8, 25, 24.9 | 0% | 169–171 (p50 5–7) | 2.5–3.2 (115–144) | 17–20 |
| Container | 2 | 25, 25 | 0% | 48.3, 58.7 | 3.5–3.7 (164–173) | 17.1–17.4 |

Replay removes almost all laboratory load (on Windows, delivery rose from about 16 to 20–24.5 fps). Latency is not measured in this mode. On macOS the replayed stream arrives in bursts (interval p50 5–7 ms, p95 about 170 ms), so replay smoothness on macOS is not comparable with live results; delivery and resource figures are.

### H.265, MJPEG and hardware-only decoding

| Test | macOS (virtual M1) | Windows (EPYC 7763) |
|---|---|---|
| H.265 Main, retina | 25 fps, latency p95 50 ms, 0.44% dropped, stamp unreadable on 26.2% (NV12 copy path) | unsupported, guidance shown |
| H.265 Main 10, retina | 25 fps, latency p95 39 ms, 0.44% dropped, stamp unreadable on 35.1% (canvas path, no pixel format) | unsupported, guidance shown |
| MJPEG 1 × 720p25 | 25 fps, interval p95 45 ms, latency p95 53 ms | 25 fps, interval p95 42.5 ms, latency p95 92 ms |
| MJPEG 4 × 720p15 | 15.1 fps, interval p95 76.9 ms (limit 100), latency p95 93 ms | 17.3 fps reported (bursts), interval p95 69.9 ms, latency p99 2051 ms |
| Hardware-only H.264 (1 × and 4 × 1080p) | no hardware decoder accepted the stream (UNSUPPORTED on this virtual Mac) | UNSUPPORTED (no GPU) |
| Hardware-only H.265 1 × 720p | **decoded**: 25 fps, latency p95 24 ms | UNSUPPORTED |
| Windows GPU Video Decode counters | — | available, 0 samples (Hyper-V video adapter) |

Software decoding of the same stamped H.264, H.265 Main, Main 10 and MJPEG streams reads 100% of stamps at 300 kbit/s and 2 Mbit/s (`bench/stamp-check.mjs`), so the unreadable HEVC stamps come from the macOS hardware decoder's output path, not from encoding damage.

### Resilience (2 × 720p25)

| Scenario | macOS (virtual M1) | Windows (EPYC 7763) | Container |
|---|---|---|---|
| Five repeated 3 s outages, recovery after the source returns | 1.92–2.00 s | 1.94–3.98 s | 3.91–3.96 s |
| Both sources stopped 5 s | 2.0 s and 6.0 s | 2.0 s and 4.0 s | 1.9 s and 1.9 s |
| Camera removed: its worker stopped · returned and playing | yes · 1.9 s | yes · 1.1 s | yes · 1.9 s |
| Rapid switching (30 full-screen, 20 layout changes in 2.5 s) | playing afterwards, no open frames | same | same |
| Quit while a camera reconnects | 266 ms, 0 left over | 215 ms, 0 left over | 126 ms, 0 left over |
| Minimise and restore (correction round `564086d`) | playing throughout; video advancing 625 ms after restore | playing throughout; 80 ms after restore | not testable (no window manager) |

The varying recoveries (2, 4 or 6 s) are the reconnect backoff: the source returned while the worker waited for its next attempt. All are within the 10 s target.

### Windows worker memory (R-5)

Windows Server 2025, AMD EPYC 9V45 runner, revision `eb620a3`, four 1080p25 cameras for 60 minutes (run 52052395167, job `campaign-endurance`). Playback: 25 fps in every minute (lowest 24.9), latency p95 median 92 ms (highest 419 ms), interval p95 median 52.7 ms, 0 stalls over 2 s, 0 restarts, shutdown 243 ms with nothing left over.

| Worker memory, four workers | Minute 1–3 | Minute 10–12 | Minute 58–60 | Growth (first 3 → last 3) | After warm-up (10–12 → last 3) |
|---|---|---|---|---|---|
| Acceptance basis (working set, self-reported) | 24.9 MiB | 26.3 MiB | 13.2 MiB | **−47.0%** | −49.8% |
| Private bytes (commit charge) | 6.4 MiB | 9.6 MiB | 10.5 MiB | **+64.1%** | **+9.4%** |
| Live heap (counting allocator) | 1.1 MiB | 1.2 MiB | 1.2 MiB | +9.1% (one buffer step) | **0%** |

Reading: the bytes the worker holds through its allocator do not grow after warm-up, so this run shows no growth in the worker's own live allocations. Private bytes keep rising slowly after warm-up (about 0.02 MiB per minute for all four workers). The leading explanation is memory the Windows heap keeps after frames of varying sizes are freed (allocator retention and fragmentation); it is **not confirmed**: memory outside the counting allocator (thread stacks, OS and runtime buffers) was not measured separately, and one 60-minute run on a virtual machine cannot show whether the rise levels off. **Windows worker memory qualification stays open** for the physical PC (one-hour and 24-hour tests), with the acceptance definition unchanged. The working set falls because Windows trims it, so the unchanged acceptance definition reports a pass that says nothing about memory use; the kit now reports that combination as **PARTIAL**. SL-A01a's +7.42% was measured on the same working-set basis by an external PowerShell sampler. Possible mitigations (reusing frame buffers in the worker, periodic `HeapSetInformation(HeapOptimizeResources)`) are deliberately not implemented: they would be speculative until the physical runs confirm the mechanism.

### Worker memory without Electron (container, 15 minutes, four 1080p25 workers)

`bench/worker-soak.mjs`: live heap per worker stayed at about 238 KB for the whole run except one step of 64 KiB in one worker at minute 6 (its largest frame, 437 KB, grew a buffer). Private memory for four workers rose from 2.45 to 2.78 MiB in steps up to minute 9 and was flat afterwards; acceptance-basis memory (PSS) rose from 4.38 to 4.71 MiB. About 219 allocations per second per worker. The live heap does not grow with time; the early rise is consistent with buffer high-water marks and allocator retention (Linux container, 15 minutes; not a Windows result).

## Hosted runners · Windows, macOS and Linux

| Runner | Machine as reported | Graphics | Memory basis |
|---|---|---|---|
| `windows-latest` | Windows Server 2025 (10.0.26100), AMD EPYC 9V45, 4 vCPU, 16 GiB | Microsoft Hyper-V Video, no GPU. Chromium: `video_decode: disabled_software`, `webgl: unavailable_software` | Private bytes |
| `macos-15` | macOS 15 (Darwin 24.6), Apple M1 (Virtual), 3 vCPU, 7 GiB | Apple paravirtual Metal. Chromium: `gpu_compositing`, `video_decode` and `webgl` enabled | Working set |
| `ubuntu-24.04` | Ubuntu 24.04 (Azure kernel 7.0), Intel Xeon Platinum 8573C, 4 vCPU, 15.6 GiB | None. Xvfb, software paths, `webgl: disabled_off`. Chromium OS sandbox **active** (non-root) | Electron working set. Counts shared pages in every process, so it is **not comparable** with container PSS or with the other runners |

Method as in [Method](#method) below. Medians across repetitions of the worst tile per run. "Worst run" is the worst single repetition. Limits: delivery ≥ 95% of source fps, interval p95 ≤ 1.5 × frame period, latency p95 ≤ 500 ms.

### Camera matrix · retina, H.264 High, Canvas 2D (hosted)

| Cameras × preset | Runs | Windows fps · p50/p95 ms · interval p95 | macOS fps · p50/p95 ms · interval p95 | Linux fps · p50/p95 ms · interval p95 |
|---|---:|---|---|---|
| 1 × 720p25 | 5 | 25 · 49/54 · 43.8 | 25 · 47/55 · 46.8 | 25 · 50/52 · 41.6 |
| 1 × 720p30 | 1 | 30 · 43/47 · 36.5 | 30 · 40/44 · 37.3 | 30 · 43/45 · 35.0 |
| 1 × 1080p25 | 1 | 25 · 58/66 · 47.1 | 25 · 52/62 · 47.4 | 25 · 56/61 · 42.9 |
| 2 × 720p25 | 1 | 24.9 · 53/61 · 48.8 | 25 · 48/54 · 46.8 | 25 · 55/59 · 45.7 |
| 2 × 1080p25 | 1 | 25 · 64/75 · 52.7 | **23.7 · 57/529** · 55.8 (5.1% dropped) | 25 · 67/71 · 50.2 |
| 2 × 1080p30 | 1 | 30 · 58/73 · 46.5 | 30 · 44/60 · 41.1 | 29.8 · 60/73 · 41.3 |
| 4 × 720p15 | 1 | 15 · 81/96 · 77.0 | 15 · 76/84 · 73.5 | 15 · 84/91 · 74.0 |
| 4 × 720p25 | 5 | 25 · 58/80 · 56.8 | 25 · 51/86 · 59.8 | 25 · 59/67 · 48.9 |
| 4 × 1080p25 | 5 | 24.8 · 324/415 · 47.5 | 23.9 · 67/460 · **93.1** | **13 · 493/840 · 80.0** (49% dropped) |

**4 × 1080p25 per repetition (worst tile):**

| Runner | r1 | r2 | r3 | r4 | r5 | Reading |
|---|---|---|---|---|---|---|
| Windows | **21.9 fps, 10.4% dropped, p95 793** | 24.8, p95 415 | 24.8, p95 344 | 24.8, p95 379 | 24.8, p95 451 | Four of five runs inside every limit. Latency sits at 300 to 450 ms because software decoding of four 1080p streams on 4 vCPU queues frames, next to a lab using 148% CPU |
| macOS | 23.5, p95 460, interval 108 | 24.8, p95 104 | 25, p95 361 | **20.3, 17.7% dropped, p95 731** | 23.9, 5.5% dropped, p95 497 | Interval p95 above 60 ms in three runs. 3 vCPU shared with a lab at 157% CPU |
| Linux | 13.7 | 12.7 | 13.2 | 12.8 | 13.0 | About half the frames dropped in every run. CPU-bound: 4 vCPU, software decoding, lab at 177% CPU |

Live process tree at 4 × 1080p25 (median): Windows 39.7% CPU, 259 MiB private (peak 282); macOS 22.3% CPU, 679 MiB working set (peak 706; renderer about 300, GPU process about 190); Linux 24.4% CPU, 983 MiB working set. Four workers in total: Windows 51 MiB private, macOS 14.1 MiB, Linux 15.2 MiB.

### Engines · retina versus FFmpeg (hosted, one run each)

| Configuration | Windows retina / FFmpeg p50·p95 ms | macOS retina / FFmpeg | Linux retina / FFmpeg | Workers MiB retina / FFmpeg (Win · mac · Linux) |
|---|---|---|---|---|
| 1 × 720p25 | 49·61 / 129·138 | 47·52 / 127·132 | 50·52 / 131·132 | 12.7/32.9 · 3.1/17.6 · 3.6/27.1 |
| 4 × 720p25 | 55·80 / 140·172 | 49·58 / 128·153 | 57·63 / 142·150 | 50.8/132 · 12.4/71.1 · 14.4/69.5 |
| 4 × 1080p25 | 112·287 / 217·329 | 59·76 / 138·443 (FFmpeg 9.1% dropped) | 528·859 / 552·890 (both about 50% dropped) | 51.5/132 · 13.9/97.3 · 15.3/64.6 |

retina is lower in latency and memory on every runner, as in the container. The selection ([D-L05](DECISIONS.md)) stands.

### H.265 (hosted)

| Runner | Result |
|---|---|
| macOS | **Decodes.** `isConfigSupported` true for H.265 Main and Main 10 under `no-preference` and `prefer-hardware`, false under `prefer-software`, so the decoder in use is the platform (VideoToolbox) decoder. retina: Main 24.9 fps, p95 23 ms; Main 10 25 fps, p95 26 ms. FFmpeg: p95 103 and 106 ms. Delivered ratio 99.5%. The dropped-frame column reads 23 to 28% because the luma stamp could not be read back on about 30% of HEVC frames (68 stamp misses in 224); frame delivery itself was 99.5% |
| Windows | Unsupported under every preference (no HEVC decoder without a GPU). The tile showed the H.264 guidance and stopped retrying |
| Linux | Same as Windows |

retina H.265 only decoded after the parameter-set fix in `bbfa57d` (key frames now carry VPS, SPS and PPS).

### Renderer comparison (hosted)

Three runs per painter at 4 × 1080p25, revision `4eb12e2` (run [51982218560](https://github.com/suraj-singh12/sentriface-live/actions/runs/51982218560)). Medians of the worst tile; memory is the Live tree. Earlier "WebGL" runs at `16fcb8a` and `ef661ac` all used Canvas 2D because of a bench defect (see [CHANGELOG](../CHANGELOG.md)), so they are not comparisons.

| Runner | Painter in use | fps | Dropped | Latency p95 ms | Interval p95 ms | Live CPU % | Live memory MiB |
|---|---|---:|---:|---:|---:|---:|---:|
| macOS (virtual M1) | Canvas 2D | 24.9 | 0% | 378 | 84.0 | 22.4 | 660 |
| macOS (virtual M1) | **WebGL** (Metal) | 22.5 | 8.4% | 866 | 106.9 | 25.3 | **1788** (951 to 2167; renderer up to 1243, GPU process up to 734) |
| Windows (EPYC 7763 runner) | Canvas 2D | 15.8 | 35.2% | 1214 | 87.4 | 36.3 | 247 |
| Windows (EPYC 7763 runner) | **WebGL** (software, no GPU) | 8.9 | 63.7% | 1794 | 112.7 | 35.4 | 318 |
| Linux | WebGL unavailable (`disabled_off`), fell back to Canvas 2D in all runs | — | — | — | — | — | — |

**Result: Canvas 2D stays the default.** WebGL was worse on both runners where it ran: lower frame rate, higher latency and, on macOS, 951 to 2167 MiB instead of about 660 MiB. The macOS WebGL memory was not investigated further because WebGL is only a comparison painter. Windows ran this comparison on a slower runner type (AMD EPYC 7763) than the main matrix (EPYC 9V45), which is why its Canvas 2D figures are worse than in the matrix. Both painters ran on the same machine, so the comparison holds.

### Faults, lock and lifecycle (hosted, 2 × 720p25)

| Scenario | Windows | macOS | Linux |
|---|---|---|---|
| Source stopped 5 s, recovery after source returns | 3.90 s | 1.92 s | 1.90 s |
| Source stopped 60 s | 5.90 s | 6.01 s | 5.92 s |
| Source restarted at once | 1.92 s | 57 ms | 52 ms |
| Worker killed | 1.99 s | 2.06 s | 2.10 s |
| Other tile kept playing during outages | yes | yes | yes |
| Renderer crash: detected / reload / video after unlock | 7 ms / 683 ms / 1.33 s | 13 ms / 766 ms / 1.26 s | 63 ms / 736 ms / 1.33 s |
| Reloaded behind the lock screen | yes | yes | yes |
| Lock to hidden, 10 cycles (p50 / max) | 26.7 / 28.9 ms | 28.9 / 34.2 ms | 31.6 / 32.9 ms |
| Canvases while locked | 0 | 0 | 0 |
| 20 layout and 20 full-screen changes, max | 33.5 / 32.6 ms | 79.3 / 34.5 ms | 37.6 / 33.4 ms |
| Inactivity lock with frames flowing (6 s limit) | locked | locked | locked |
| Missing stream path | retrying with guidance, other tile streaming | same | same |
| Six launches: ready-to-show | 214–244 ms | 538–835 ms | 318–364 ms |
| Six launches: shutdown, survivors | 150–193 ms, 0 | 118–317 ms, 0 | 87–94 ms, 0 |

The 60-second recovery includes the reconnect backoff (the source returns while the worker waits for its next attempt). The inactivity figure in the records (4.0 to 6.0 s) is measured from the first painted frame, while the inactivity timer starts at the last input before the session started, so it confirms that the lock fires while frames flow but does not time it exactly.

The renderer-crash detection delay of 25 to 41 s seen in the container did not occur on any hosted runner (7 to 63 ms), so it was an artefact of the container.

### Stability · 4 × 1080p25 (hosted)

| Measure | Windows | macOS | Linux |
|---|---|---|---|
| Delivered fps per minute (mean of tiles) | 23.5 to 25.1 | 24.0 to 25 | 12.8 to 13.1 |
| Latency p95 per minute (worst tile) | 355 to 656 ms | 131 to 381 ms | 876 to 918 ms |
| Worker memory, first 3 versus last 3 minutes | 51.6 → 52.9 MiB (**+2.52%**) | 14.5 → 14.8 MiB (**+2.07%**) | 15.6 → 15.8 MiB (**+1.28%**) |
| Live tree | 254 → 258 MiB (+1.65%) | 676 → 693 MiB (+2.41%) | 984 → 985 MiB (+0.06%) |
| Restarts, survivors at shutdown | 0, 0 | 0, 0 | 0, 0 |

The 15-minute runs are part of the full bench at `16fcb8a`. They are shorter than the one-hour target window and are reported as PARTIAL, not extrapolated.

**60 minutes** (revision `ec6ac32`, run [51980594815](https://github.com/suraj-singh12/sentriface-live/actions/runs/51980594815); growth compares the mean of the first and last three minutes):

| Measure | macOS (virtual M1) | Linux (Xeon 6975P-C runner) | Windows (EPYC 9V45 runner, `f13d4e2`) |
|---|---|---|---|
| Delivered fps per minute | median 24.5, lowest 22.8; 12 of 60 minutes below 95% | median 24.9, lowest 22.9; 3 of 60 minutes below 95% | median 25, lowest 21.6; 2 of 60 minutes below 95% |
| Latency p95 per minute (worst tile) | median 220 ms, highest 1444 ms; 9 minutes above 500 ms | median 498 ms, highest 657 ms; 29 minutes above 500 ms | median 375 ms, highest 1008 ms; 17 minutes above 500 ms |
| Worker memory (four workers) | 13.8 → 13.4 MiB (**−2.9%**) | 15.1 → 15.6 MiB (**+3.31%**) | 51.2 → 55.0 MiB private (**+7.42%**). Minutes 10–12 to 58–60: +1.85% |
| Live tree | 622 → 623 MiB (+0.08%) | 994 → 963 MiB (−3.15%) | 252 → 258 MiB (+2.5%) |
| Restarts, survivors at shutdown | 0, 0 | 0, 0 | 0, 0 (shutdown 246 ms) |

Windows needed four attempts because the bench harness, not the application, failed on that runner: PowerShell process queries stalled the measurement windows (`ec6ac32`), the fixed one-hour inactivity limit locked the session at minute 41 when windows overran (`81deba5`), and waiting for the first worker query exceeded the collect timeout (`ef4128b`). The valid run is at `f13d4e2` (run [52010544955](https://github.com/suraj-singh12/sentriface-live/actions/runs/52010544955)); the failed attempts are kept on the evidence branch. On Windows most of the worker growth happens in the first six minutes (48.3 → 53.3 MiB, about 1.25 MiB per worker), and the rate afterwards is about 0.02 MiB per minute for all four workers. The target as defined (first three against last three minutes of one hour) is still missed. Whether the slow later growth levels off is a question for the 24-hour run in SL-A01b.

The Linux runner for this run was a faster machine type (Intel Xeon 6975P-C) than in the full bench (Xeon Platinum 8573C), which is why 4 × 1080p played at close to 25 fps here and at 13 fps there. Runner types vary between jobs; see [R-11](KNOWN_LIMITATIONS.md).

### Hardware decoding telemetry (hosted)

| Runner | Evidence |
|---|---|
| Windows | `scripts/windows-gpu-telemetry.ps1` ran for 600 s during measurement. The GPU Video Decode counter set exists, but returned **0 samples**: the only adapter is Microsoft Hyper-V Video (driver 10.0.26100.1150) with no decode engine. H.264 `prefer-hardware` is unsupported. Software decoding throughout |
| macOS | Chromium reports `video_decode: enabled`. H.265 decodes only under `no-preference`/`prefer-hardware` (see above), which shows the platform decoder in use for H.265. For H.264, `prefer-hardware` reports unsupported on this virtual M1, so H.264 hardware decoding is **not shown** |
| Linux | None (no GPU) |

No OS-level hardware-decode telemetry was obtained on any runner. That remains an SL-A01b item.

## Apple M3 owner runs (27 December 2026, mixed workload)

Kit `9793bd8`; records and analysis: [evidence](https://github.com/suraj-singh12/sentriface-live/blob/evidence/sl-a01b-prep/evidence/sl-a01b-prep/m3-owner-2026-12-27/README.md).
- **Full:** 4 × 1080p25 at 25 fps, interval p95 47.8 ms, latency p95 60 ms, 362.8 MiB footprint. SentriFace Live used about 5% of one core; the laboratory used about 150%.
- **Renderers:** WebGL was 3 ms smoother at p95 and used about 45 MiB more than Canvas 2D.
- **One hour:** 25.01 fps mean with 0 lost source frames. The interval was over the limit in 22 minutes; those minutes also had higher laboratory and SentriFace Live CPU. Browser load at those times is unknown (D-L43). The renderer rose 70 → about 142 MiB in 12 minutes, then stayed flat for 48 minutes.

## Minute-level frame rates above the source rate (27 December 2026)

The owner's M3 one-hour report and the hosted 60-minute runs show minutes at 25.1 fps for a 25 fps source; hosted quick runs showed 25.6 fps over 9-second windows while the generator produced 24.5–24.7 fps over the same collection. Delivered fps is the presented-frame count between the first and last once-a-second renderer report of a window, divided by the time between them. When a window starts with frames that are late (a short stall in the renderer or the computer, or the laboratory's generator catching up on its absolute schedule), those frames are shown inside the window, faster than real time, so the window's rate exceeds the source rate while no frame is extra and the previous window reads low. Records now carry, per tile and window, how far the source's own stamped frame counter advanced (`sourceAdvanceFps`, `catchUpFrames`) and the share of source frames shown (`shownOfSource`), so this is visible in the data. The renderer's wall clock was also used for the span; it is now monotonic (a clock adjustment can no longer change a rate). No clock jump was found in existing records. Acceptance figures are unchanged (D-L37).

## Method

The method applies to both sets. Every section from here on records the **container** measurements.

| Item | How it is measured |
|---|---|
| Source-to-render latency | The generator writes wall-clock milliseconds and a frame counter into a 2×40-cell luma stamp in every frame before encoding. The renderer reads the stamp back from each decoded `VideoFrame` (`copyTo` of the stamp rows) and subtracts it from the paint time. Same machine, same clock. Covers generator pipe, encoder, RTSP server, worker, host, bridge, decode and paint. Excludes display scan-out, so it is **not glass-to-glass** |
| Delivered fps | Painted frames divided by the time actually spanned by the first and last per-second report in the window |
| Dropped frames | Gaps in the stamped frame counter among painted frames |
| Frame interval | Time between successive paints, p95 |
| CPU | Electron `app.getAppMetrics()` per process (percent of one core), plus `pidusage` for each worker and its children. 100% = one core |
| Memory | Container: Linux PSS from `/proc/<pid>/smaps_rollup` (shared pages apportioned). Hosted: private bytes on Windows, working set on macOS and on the non-root Linux runner (Electron `app.getAppMetrics()`), as recorded in each record's `memoryBasis` |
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
