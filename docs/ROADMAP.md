# SentriFace Live roadmap

[Project state](PROJECT_STATE.md) · [Issues on GitHub](https://github.com/suraj-singh12/sentriface-live/issues) · [Issue texts](github/ISSUES.md)

Each milestone is a separately approved assignment. Unexecuted milestones stay open.

| ID | Milestone | State | Depends on | Acceptance criterion |
|---|---|---|---|---|
| SL-F01 | Technical feasibility | **Completed** (research, 26 Dec 2026) | — | Report delivered. Preserved in [research/SL-F01](research/SL-F01/README.md) |
| SL-A01a | Hosted synthetic media prototype ([#3](https://github.com/suraj-singh12/sentriface-live/issues/3)) | **Completed** (26 Dec 2026) with FAIL and PARTIAL targets recorded: container plus hosted Windows, macOS and Linux | SL-F01 | Working prototype, synthetic lab, engine comparison, measured targets. See [PROJECT_STATE](PROJECT_STATE.md) |
| SL-A01b | Physical Windows 11 and M3 qualification ([#4](https://github.com/suraj-singh12/sentriface-live/issues/4)) | Open | SL-A01a, owner hardware | Every target PASS or FAIL on a Windows 11 iGPU PC and the M3 8 GB. Hardware decoding shown by OS telemetry. H.265 decided. Procedure: [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md) |
| SL-A02 | Secure Edge integration experiment ([#5](https://github.com/suraj-singh12/sentriface-live/issues/5)) | Open | SL-A01b, owner approval | SL-E01 from SL-F01 against an unmodified, pinned Edge checkout with synthetic records. Edge interaction regression ≤ 15% |
| SL-A03 | Edge Live Link implementation (in Edge) ([#6](https://github.com/suraj-singh12/sentriface-live/issues/6)) | Open, separately approved in the Edge repository | SL-A02, owner decisions D1 to D18 | Edge issue, tests and docs. No change to Edge's existing guarantees |
| SL-A04 | Production Live application engineering ([#7](https://github.com/suraj-singh12/sentriface-live/issues/7)) | Open | SL-A03 | Edge sign-in and leases, OS-vault credentials, substream/main-stream switching, accessibility audit, packaged-mode configuration |
| SL-A05 | Physical CCTV, USB and endurance qualification ([#8](https://github.com/suraj-singh12/sentriface-live/issues/8)) | Open | SL-A04 | SL-E04 from SL-F01: two camera vendors, ONVIF, UVC, glass-to-glass latency, 24-hour run, egress capture |
| SL-A06 | Packaging, distribution and controlled pilot ([#9](https://github.com/suraj-singh12/sentriface-live/issues/9)) | Open | SL-A05, licensing decision | Signed installer, firewall rules, notices and corresponding source, controlled pilot, rollback drill |

## Carried into SL-A01b

- Physical Windows 11 iGPU PC and Apple M3 8 GB runs of the full matrix ([procedure](HARDWARE_QUALIFICATION.md)).
- 4 × 1080p delivery, smoothness and latency with hardware decoding (hosted results: Windows PARTIAL, macOS FAIL on smoothness, Linux FAIL).
- Renderer memory on the hardware path and the 600 MiB M3 figure (risk R-3).
- Hardware H.264 and H.265 decoding shown by OS telemetry; H.265 decision for Windows.
- Worker memory growth over 60 minutes on hardware, and the 24-hour run.
- The macOS frame-interval finding (R-12) and the HEVC stamp robustness (R-13).
