# Owner M3 runs · 27 December 2026 · analysis (mixed-workload evidence)

**Original ZIPs.** All three are in private draft release 499808096 (uploaded by another agent). This agent downloaded them; their SHA-256 matches the hashes below, and `node qualify/engine.mjs verify --zip` passes for each.

**Source.** The owner ran these on the Apple M3 MacBook (8 GB, macOS kernel 27.3.0) with the delivered kit at `9793bd8`. They are preserved in the private `suraj-singh12/sentriface-research-assets` repository, branch `evidence/sentriface/m3-20261227`, in `qualification/2026-12-27/m3/records.json` (107,838 bytes, SHA-256 `d489f88fcd74638320d16f1ce079fc000ab0b88adce4c4e84f9162211dd3ca32`). That file holds `results.json`, `capacity.csv`, `scenarios.csv`, `stability.csv` and `SHA256SUMS` from three results ZIPs, plus each ZIP's own hash. The ZIPs themselves (with their per-scenario records, logs and screenshots) are not stored. This agent retrieved the file from GitHub. Every extracted file matches the `SHA256SUMS` of its ZIP. The files were scanned for user names, computer names and personal paths before being copied here, and none were found ([records/](records/)).

| Run | Source ZIP SHA-256 | Started (UTC) | Kit verdict |
|---|---|---|---|
| Quick | `02c14dfe64ce78cb82f73c6304202a6781d5fd4fa73bfb2c141618df01d20520` | 12:29 | PARTIAL (every tested target PASS) |
| Full | `bed05d2b2cd32c4deec0988ca41031e53676feace6f07301a575f42d3fc36d36` | 12:53 | PARTIAL (hardware decoding inconclusive by design) |
| One hour | `c3f0549acc060a8932f64f65df77cdf8f9c54f40150c6f069f3024465d5d9ecf` | 13:31 | PARTIAL (worker-growth definition, see below) |

**Classification.** These are **mixed-workload owner results**. During the one-hour run the owner was using many browser windows at unknown times. The kit at `9793bd8` did not record whole-computer load (D-L38 came later), so no figure below can be attributed to the browser or to SentriFace Live alone. No cause is concluded, and no memory leak is claimed.

## Quick and Full: all measured targets met

- 4 × 1080p25 delivered 100% of frames. Interval p95 was 47.8 ms against a 60 ms limit; latency p95 was 60 ms (Full, three repetitions).
- Every configuration in the matrix passed: 1, 2 and 4 cameras at 720p and 1080p, at 15, 25 and 30 fps.
- Lock: worst 37.8 ms of 15. Reconnection: worst 5.95 s of 7. Shutdown: at most 168 ms. No processes were left over in 42 launches.
- **M3 memory target met.** The process tree used 362.8 MiB (footprint basis) at 4 × 1080p25, against the 600 MiB target. SentriFace Live itself used about 5% of one core; the synthetic laboratory on the same Mac used about 150%.
- **Renderers.** Canvas 2D: interval p95 49.5–50.9 ms, latency p95 61–62 ms, 371–375 MiB. WebGL: interval p95 46.5–47.2 ms, latency p95 57–58 ms, 416–439 MiB. Both delivered 25 fps.
- **H.265.** Main and Main 10 ran at 25 fps with latency p95 128–129 ms (retina). On average 30–42% of stamps could not be read (R-13), now confirmed on M3 hardware. The per-scenario records come from the original Full ZIP, which is in private draft 499808096; it was retrieved and verified (`bed05d2b…`). They narrow the cause ([hevc-miss-reasons.txt](hevc-miss-reasons.txt)): **every miss is a check-bit failure after a correctly read sync pattern**, with no contrast, size or sync failures. This held on both read paths (NV12 copy for Main, canvas for Main 10), with no preference and with hardware-only, and with both the retina and FFmpeg ingest. H.264 had 0 misses on the same Mac. So the stamp is found and the threshold holds, but some data cells decode to the wrong side. That points at how H.265 encodes or decodes the stamp cells, not at the read path. The exact cause is still **open**.
- **Hardware-only decoding.** H.264 (1 and 4 × 1080p) and H.265 decoded at 25 fps under the hardware-only preference. This is necessary but **not proof**, so the checks stay PARTIAL (D-L29, D-L32).
- **MJPEG.** 1 × 720p25 ran at 25 fps and 4 × 720p15 at 15 fps. The process tree reached 570 and 731 MiB, which is much higher than for H.264. This is a new observation, outside the M3 target (which is for 4 × 1080p H.264), and is recorded as R-19.
- **Grid substreams.** All targets were met at 311 MiB. **Replay fixtures:** 25 fps, interval p95 56–57 ms.

## One hour (4 × 1080p25, mixed workload)

| Measure | Value |
|---|---|
| Frames shown | 90,048 against 90,000 expected (mean of cameras). The stamped source counter never skipped: **0 lost source frames in 60 minutes** |
| Minutes below 95% delivery (lowest camera) | 3 (minutes 51, 52, 58). Every source frame arrived late, none was lost; minutes 53 to 55 then ran above the source rate (27.4, 25.3, 32.2 fps) while the backlog was shown. This is the catch-up mechanism of D-L37, seen on physical hardware |
| Minutes over the interval limit | 22 of 60, spread through the hour, 7 of them in minutes 51–60 |
| What those 22 minutes had in common (correlation, not cause) | The synthetic laboratory used 207% of one core in them against 153% in the other minutes, and SentriFace Live 9.4% against 6.1%. Correlation of the interval with Live's CPU was 0.83 and with the laboratory's 0.74. Both rising together is what extra load on the Mac would produce, but nothing recorded identifies that load |
| Application footprint | 350.7 → 457.2 MiB (first and last three minutes). The renderer rose 70 → about 142 MiB in the first 12 minutes and then stayed between 135 and 157 MiB for the remaining 48 minutes. The GPU process rose 213 → 241 MiB in the same period, then stayed flat. Rising during warm-up and then flat is **not a leak pattern in this hour**; a 24-hour run would be needed to tell |
| Worker memory | Private 9.03 → 10.60 MiB (+17.78%, +1.6 MiB for four workers; 6% after warm-up). Live heap 1.0 → 1.3 MiB, flat from minute 31. The working set (the acceptance basis on this run) fell 34.6%. By D-L30 the check is PARTIAL, not PASS |
| Stalls over 2 s · restarts · crash | 0 · 0 · none. Shutdown took 273 ms |
| Latency p95 (worst camera, per minute) | Median 118.5 ms, highest 323 ms (minute 52). There is no per-minute acceptance limit; the 500 ms target applies to the capacity runs, and every minute stayed below it |

## What this changes

- M3 memory: **PASS** (362.8 MiB). M3 4 × 1080p delivery and smoothness: **PASS** in the controlled Quick and Full runs.
- M3 one-hour stability: no lost frames, no stall, no crash. The interval was over the limit in 22 minutes and delivery was below minimum in 3, with load on the Mac at those times unknown. The verdict stays **PARTIAL**; this is mixed-workload evidence.
- Hardware decoding on macOS: **PARTIAL**, by design.
- Still open on the M3: the cause of the H.265 stamp misses, memory over 24 hours (not requested), and a controlled repeat of the hour. The Mac Essential preset's 8-minute controlled check records whole-computer load, if the owner chooses to run it.

Reproduce the figures: `python3 analyse-m3.py` (standard library only) writes [analysis-output.txt](analysis-output.txt) from [records/](records/).
