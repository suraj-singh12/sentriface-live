# SentriFace Live roadmap

[Project state](PROJECT_STATE.md) · [Issues on GitHub](https://github.com/suraj-singh12/sentriface-live/issues) · [Issue texts](github/ISSUES.md)

Each milestone is a separately approved assignment. Unexecuted milestones stay open.

| ID | Milestone | State | Depends on | Acceptance criterion |
|---|---|---|---|---|
| SL-F01 | Technical feasibility | **Completed** (research, 26 Dec 2026) | — | Report delivered. Preserved in [research/SL-F01](research/SL-F01/README.md) |
| SL-A01a | Hosted synthetic media prototype ([#3](https://github.com/suraj-singh12/sentriface-live/issues/3)) | **Completed** (26 Dec 2026) with FAIL and PARTIAL targets recorded: container plus hosted Windows, macOS and Linux | SL-F01 | Working prototype, synthetic lab, engine comparison, measured targets. See [PROJECT_STATE](PROJECT_STATE.md) |
| SL-A01b-prep | Pre-physical engineering and owner qualification kit ([#12](https://github.com/suraj-singh12/sentriface-live/issues/12)) | **Implemented, PR [#11](https://github.com/suraj-singh12/sentriface-live/pull/11) awaiting owner review** (27 Dec 2026) | SL-A01a | Kits for the M3 and Windows 11, automated profiles and reports, audited findings, hosted kit self-test on macOS and Windows |
| SL-A01b | Physical Windows 11 and M3 qualification ([#4](https://github.com/suraj-singh12/sentriface-live/issues/4)) | Open · M3 Quick and Full met every measured target, and the one-hour run is mixed-workload evidence (PARTIAL). **Windows: one-command unattended run verified on a hosted runner, kit `daf4ed0` (audit L1 and L2 fixed), durable private copy, handoff record READY; readiness audit R1–R3 fixed on #15 (review rule D-L48 for the delivered kit); physical run pending** | SL-A01a, owner hardware | Every target PASS or FAIL on a Windows 11 iGPU PC and the M3 8 GB. Hardware decoding shown by OS telemetry. H.265 decided. Procedure: [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md) |
| SL-A02 | Secure Edge integration experiment ([#5](https://github.com/suraj-singh12/sentriface-live/issues/5)) | Open · **specified and planned** ([SL-A02-SPEC](SL-A02-SPEC.md), [SL-A02-PLAN](SL-A02-PLAN.md): minimum integration, prototypes P1–P6, physical dependencies, Edge changes for G3; proposal), awaiting owner approval | SL-A01b, owner approval | SL-E01 from SL-F01 against an unmodified, pinned Edge checkout with synthetic records. Edge interaction regression ≤ 15% |
| SL-A03 | Edge Live Link implementation (in Edge) ([#6](https://github.com/suraj-singh12/sentriface-live/issues/6)) | Open, separately approved in the Edge repository | SL-A02, owner decisions D1 to D18 | Edge issue, tests and docs. No change to Edge's existing guarantees |
| SL-A04 | Production Live application engineering ([#7](https://github.com/suraj-singh12/sentriface-live/issues/7)) | Open | SL-A03 | Edge sign-in and leases, OS-vault credentials, substream/main-stream switching, accessibility audit, packaged-mode configuration |
| SL-A05 | Physical CCTV, USB and endurance qualification ([#8](https://github.com/suraj-singh12/sentriface-live/issues/8)) | Open | SL-A04 | SL-E04 from SL-F01: two camera vendors, ONVIF, UVC, glass-to-glass latency, 24-hour run, egress capture |
| SL-A06 | Packaging, distribution and controlled pilot ([#9](https://github.com/suraj-singh12/sentriface-live/issues/9)) | Open | SL-A05, licensing decision | Signed installer, firewall rules, notices and corresponding source, controlled pilot, rollback drill |

## Carried into SL-A01b (owner runs the kit)

- Apple M3: Check → Quick → Full → One hour → 24 hours ([MAC.md](../user-docs/qualification/MAC.md)); Windows 11 PC the same when available ([WINDOWS.md](../user-docs/qualification/WINDOWS.md)).
- Physical-only questions: four 1080p grid tiles with hardware decoding; M3 footprint ≤ 600 MiB; macOS interval at 4 × 1080p; Windows worker memory over 1 h and 24 h; hardware decoding evidence and H.265 on Windows; HEVC stamp readability on macOS hardware decoding ([HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md#what-remains-physical-only-after-the-preparation)).
- Engineering agent: review the results ZIPs, accept them onto `evidence/sl-a01b`, decide the default stream strategy (main or grid substream) and the H.265 policy from the physical results.

## Dependencies uncovered for later stages

- SL-A04: an interface for camera substream addresses (the strategy exists, entry is test-only); keep camera sessions across camera-list edits (done here, keep the regression test).
- SL-A05: MJPEG with physical cameras (the lab fixture is not a camera); B-frame guidance; the macOS replay burstiness does not affect live cameras but affects lab comparisons.
- SL-A06: signing removes the right-click → Open and SmartScreen steps of the kit; the kit's pinned downloads are a model for installer dependency handling.
