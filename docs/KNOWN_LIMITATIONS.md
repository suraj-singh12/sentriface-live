# Known limitations and risks

[Project state](PROJECT_STATE.md) · [Performance](PERFORMANCE.md)

## Open risks

| ID | Risk | Evidence | Next step |
|---|---|---|---|
| R-1 | ~~No GitHub repository~~ Resolved 26 Dec 2026: the owner created it (public); branches, issues #1 to #9 and PR #10 exist | — | Owner decides whether it should stay public |
| R-2 | Physical Windows 11 and M3 untested. Hosted Windows Server 2025 and virtual M1 runs are done ([PERFORMANCE](PERFORMANCE.md#hosted-runners--windows-macos-and-linux)) | Hosted runners have no iGPU and no physical M3 | SL-A01b on the owner's hardware |
| R-3 | Renderer memory against the 600 MiB M3 figure. Container: 759 MiB PSS at 4 × 1080p. Hosted Windows: 259 MiB private bytes. Hosted virtual M1: 679 MiB working set (renderer about 300, GPU process about 190) | Container and hosted records | Measure on the M3 with private (footprint) memory, not working set. If above 600 MiB, investigate Chromium frame pools and fewer canvases |
| R-4 | H.265 needs a platform decoder in Chromium. It decodes on the virtual M1 (Main and Main 10); it does not on Windows or Linux without a GPU | Hosted codec runs | Test on the Windows iGPU (HEVC extension state matters) and the M3. Otherwise H.264 substreams (D-L10) |
| R-5 | Worker memory growth over one hour exceeds 5% on hosted Windows (+7.42%, 51.2 → 55.0 MiB for four workers, mostly in the first six minutes) and grew 9.1% in 25 minutes in the container. Within the limit on macOS (−2.9%) and hosted Linux (+3.31%) | Hosted 60-minute runs, container stability run | 24-hour run on the physical Windows PC (SL-A01b). If growth continues after the first hour, profile the worker's allocations on Windows (retina buffers, pipe writes) |
| R-6 | ~~Renderer-crash detection took 25 to 41 s~~ Container artefact: 7 ms (Windows), 13 ms (macOS) and 63 ms (Linux) on hosted runners at `16fcb8a` | Hosted fault runs | — |
| R-7 | MJPEG untested | Lab interop failure | Test with a real camera or a different RTP/JPEG source |
| R-8 | B-frame streams add about 160 ms | Engine runs | Recommend camera profiles without B-frames; consider decoder reorder settings |
| R-9 | retina has a small maintainer base and is pinned to 0.4.21 | D-L05, D-L06 | Watch releases; keep the FFmpeg path as a measured fallback; physical cameras in SL-A05 |
| R-10 | ~~Chromium OS sandbox was off for all Linux measurements~~ Resolved for hosted runs: the Ubuntu runner ran with the sandbox active, and the smoke test passes there. The container figures remain sandbox-off | Hosted Linux records | — |
| R-11 | Four 1080p feeds exceed small virtual machines with software decoding. Linux (4 vCPU) drops about half the frames; Windows misses targets in one run in five; the lab's encoders use up to 1.8 cores on the same machine | Hosted 4 × 1080p records | Measure on physical hardware with hardware decoding. Consider running the lab on a second machine for SL-A01b |
| R-12 | Hosted macOS 4 × 1080p frame interval p95 is 93 ms (limit 60) even in runs without dropped frames, so playback is uneven | Hosted macOS records | Profile on the M3: compositor and GPU-process scheduling on 3 vCPU are the first suspects |
| R-13 | The latency stamp is not readable on about 30% of hardware-decoded H.265 frames, which inflates the dropped-frame figure for HEVC (delivery itself was 99.5%) | Hosted macOS codec runs | Make the stamp more robust to HEVC chroma and range differences before HEVC measurements in SL-A01b |
| R-14 | Hosted macOS runner capacity is scarce. Jobs wait or are not acquired, which costs retries | Bench and PR runs on 26 Dec 2026 | Keep hosted macOS runs bounded; use the M3 for regular macOS evidence |

## Functional limits of the prototype

- Synthetic loopback cameras only. No LAN cameras, ONVIF discovery or USB capture devices yet.
- No authentication; the demonstration session is not access control.
- Camera credentials are only accepted from the test environment; there is no credential storage UI. OS-vault storage is SL-A04.
- No substream and main-stream switching for full screen.
- A tile that returns from full screen or unlock waits for the next key frame (up to one GOP).
- The interface has not had a full accessibility audit (keyboard focus, labels and reduced motion are handled; screen-reader testing was not done).
- Not packaged, signed or installed. No firewall rules installed.
- macOS hosted runners can wait for capacity (one PR job was cancelled after 15 minutes unassigned and passed on a targeted rerun).

## Measurement limits

- One Linux x86-64 container and three hosted virtual machine types. None has an Intel iGPU or a physical M3. Windows and Linux runners have no GPU at all.
- Memory bases differ: container PSS, Windows private bytes, macOS and hosted Linux working set. The hosted Linux working set counts shared pages in every process and is not comparable.
- Hosted runs are one bench run per platform (five repetitions of the main configurations); runner-to-runner variation was not measured.
- Latency is source-to-render, not glass-to-glass.
- Lab and Live share the CPU; lab cost is reported separately.
- The block-device write counter does not see tmpfs, so disk-write evidence is partial.
- Cold and warm starts could not be separated (OS caches cannot be dropped here).
