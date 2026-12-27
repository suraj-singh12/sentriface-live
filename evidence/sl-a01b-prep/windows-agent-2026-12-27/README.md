# Physical Windows PC, Quick qualification · 27 December 2026 (Windows qualification agent)

**Source.** The Windows qualification agent produced this run and uploaded it to the private `sentriface-research-assets` draft release `temp-live-quick-9793bd81-windows-x64-20261227` (499828135). This agent downloaded the ZIP, `SentriFace-Live-results-2026-12-27T15-44-33-quick.zip` (841,260 bytes). Its SHA-256 `44717d0495d923633d872a98d6e1b126aa8319baa9905fdc9f9b41caad6daecb` matches the transfer manifest, and `node qualify/engine.mjs verify --zip` passes (14 checksums). The textual records were copied here after a personal-detail scan, which found nothing ([records/](records/)). The transfer manifest notes: "Partial Quick run. Full interrupted". No Full results ZIP exists.

| Item | Value |
|---|---|
| Kit | `9793bd8` (the earlier kit, without the unattended launcher) |
| PC | AMD Ryzen 5 5600H (12 threads), 15.4 GB. GPUs: AMD Radeon integrated (0x1002:0x1638), NVIDIA (0x10de:0x1f9d), Microsoft basic display. Windows build 26300. Chromium video decoding enabled. Hardware H.264, H.265 and H.265 Main 10 advertised (not evidence) |
| Verdict | **PARTIAL**: a quick test never covers everything. Every tested target **PASS** |
| 4 × 1080p25 | 25 fps (100%). Interval p95 58.8 ms against a 60 ms limit. Latency p95 88 ms. 348.3 MiB (private bytes). SentriFace Live 13% of one core; the laboratory 437% |
| Lock · reconnection · shutdown | Worst 22 ms · 2.32 s · 514 ms. No processes left over |

**What it does not cover.** Full, one hour and 24 hours are not covered, and neither is GPU Video Decode telemetry or worker memory growth. This is not the Intel integrated-graphics reference PC (D17). The 4 × 1080p interval had only 1.2 ms of margin. The laboratory's own load on this PC was high (437% of one core).
