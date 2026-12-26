# Known limitations and risks

[Project state](PROJECT_STATE.md) · [Performance](PERFORMANCE.md)

## Open risks

| ID | Risk | Evidence | Next step |
|---|---|---|---|
| R-1 | ~~No GitHub repository~~ Resolved 26 Dec 2026: the owner created it (public); branches, issues #1 to #9 and PR #10 exist | — | Owner decides whether it should stay public |
| R-2 | Windows and macOS untested | No runner available | Dispatch the `qualification` workflow once; then SL-A01b on hardware |
| R-3 | Renderer memory: about 450 MiB of shared memory appears as soon as decoding starts on the software path, keeping the tree at 720 to 780 MiB PSS | Linux container, PSS breakdown in PERFORMANCE | Measure on the M3 and Windows iGPU. If it persists, investigate Chromium frame pools, decoding in a dedicated worker, fewer canvases |
| R-4 | H.265 needs hardware decoding in Chromium | `isConfigSupported` false for every preference here | Test on Windows iGPU and M3. Otherwise H.264 substreams (D-L10) |
| R-5 | Worker memory grew 9.1% (0.4 MiB) in 25 minutes | Stability run | 60-minute and 24-hour runs |
| R-6 | ~~Renderer-crash detection took 25 to 41 s~~ Container artefact: 10 to 120 ms on hosted Windows, macOS and Linux | Hosted fault runs | — |
| R-7 | MJPEG untested | Lab interop failure | Test with a real camera or a different RTP/JPEG source |
| R-8 | B-frame streams add about 160 ms | Engine runs | Recommend camera profiles without B-frames; consider decoder reorder settings |
| R-9 | retina has a small maintainer base and is pinned to 0.4.21 | D-L05, D-L06 | Watch releases; keep the FFmpeg path as a measured fallback; physical cameras in SL-A05 |
| R-10 | Chromium OS sandbox was off for all Linux measurements | Container runs as root only | Hosted and physical runs use the normal sandbox |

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

- One Linux x86-64 container, no GPU, software decoding and compositing.
- Latency is source-to-render, not glass-to-glass.
- Lab and Live share the CPU; lab cost is reported separately.
- The block-device write counter does not see tmpfs, so disk-write evidence is partial.
- Cold and warm starts could not be separated (OS caches cannot be dropped here).
