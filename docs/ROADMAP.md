# SentriFace Live roadmap

[Project state](PROJECT_STATE.md) · [Drafted issues](github/ISSUES.md)

Each milestone is a separately approved assignment. Unexecuted milestones stay open.

| ID | Milestone | State | Depends on | Acceptance criterion |
|---|---|---|---|---|
| SL-F01 | Technical feasibility | **Completed** (research, 26 Dec 2026) | — | Report delivered. Preserved in [research/SL-F01](research/SL-F01/README.md) |
| SL-A01a | Hosted synthetic media prototype | **Engineering complete on Linux; hosted Windows and macOS not executed** | SL-F01 | Working prototype, synthetic lab, engine comparison, measured targets. See [PROJECT_STATE](PROJECT_STATE.md) |
| SL-A01b | Physical Windows 11 and M3 qualification | Open | SL-A01a, owner hardware | Every target PASS or FAIL on a Windows 11 iGPU PC and the M3 8 GB. Hardware decoding shown by OS telemetry. H.265 decided. Procedure: [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md) |
| SL-A02 | Secure Edge integration experiment | Open | SL-A01b, owner approval | SL-E01 from SL-F01 against an unmodified, pinned Edge checkout with synthetic records. Edge interaction regression ≤ 15% |
| SL-A03 | Edge Live Link implementation (in Edge) | Open, separately approved in the Edge repository | SL-A02, owner decisions D1 to D18 | Edge issue, tests and docs. No change to Edge's existing guarantees |
| SL-A04 | Production Live application engineering | Open | SL-A03 | Edge sign-in and leases, OS-vault credentials, substream/main-stream switching, accessibility audit, packaged-mode configuration |
| SL-A05 | Physical CCTV, USB and endurance qualification | Open | SL-A04 | SL-E04 from SL-F01: two camera vendors, ONVIF, UVC, glass-to-glass latency, 24-hour run, egress capture |
| SL-A06 | Packaging, distribution and controlled pilot | Open | SL-A05, licensing decision | Signed installer, firewall rules, notices and corresponding source, controlled pilot, rollback drill |

## Carried into SL-A01b

- Hosted Windows and macOS run of the `qualification` workflow (one bounded dispatch).
- Renderer memory on the hardware path (risk R-3) and the 600 MiB M3 figure.
- 60-minute and 24-hour endurance with worker memory growth.
- Hardware H.264 and H.265 decoding with telemetry; WebGL painter comparison where WebGL is available.
- Renderer-crash detection time on a normal desktop.
