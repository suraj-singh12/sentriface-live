# SentriFace Live project state

[Handoff](HANDOFF.md) · [Roadmap](ROADMAP.md) · [Decisions](DECISIONS.md) · [Performance](PERFORMANCE.md) · [Known limitations](KNOWN_LIMITATIONS.md) · [Operating procedure](SOP.md)

This is the live tracker. It follows the [Live Project Tracker Standard](SOP.md#live-project-tracker-standard-adopted-from-sentriface-edge). Add new dated entries above older ones and keep the older ones.

## Live tracker · 26 December 2026 · SL-A01a

**Verdict** · B. Promising, with specific engineering gaps. The architecture works end to end on Linux: real RTSP over TCP from a synthetic lab, a sandboxed per-camera retina worker, WebCodecs decoding and Canvas 2D painting of 1, 2 and 4 moving 720p and 1080p feeds, with lock, recovery and shutdown behaving as designed. Hosted Windows and macOS qualification did not run, H.265 hardware decoding and renderer memory are unproven, and the GitHub repository does not exist yet.

**Ledger** · Implementation on `feature/sl-a01a-hosted-prototype`, merged locally into `integration/standalone-live`. Measured revisions: `9e405cb` (matrix and engines), `9e405cb` plus the bench-accounting fix later committed as `215ea1a` (engine core, first fault run, renderer runs), `39f3e89` (fault rerun and 25-minute stability), `bf01b5b` (screenshots and walkthrough). The final revision and its verification are recorded in [HANDOFF.md](HANDOFF.md#exact-state).

**Blocker** · Creating `suraj-singh12/sentriface-live` returned HTTP 403 for this integration, twice. No GitHub repository, issues, PR or Actions runs exist. The complete history, branches and evidence are delivered as a Git bundle. The owner creates the private repository and runs [scripts/github-bootstrap.sh](../scripts/github-bootstrap.sh), which pushes every branch and opens the drafted master issue, sub-issues and PR ([docs/github/ISSUES.md](github/ISSUES.md)).

**Next** · Owner: create the private repository, push the bundle, open the drafted issues and PR, and dispatch the `qualification` workflow for Windows and macOS (one bounded run). Then SL-A01b physical Windows 11 and M3 qualification. Acceptance criterion for SL-A01b: every target in the matrix below reported PASS or FAIL on a physical Windows 11 iGPU PC and the M3 8 GB, with hardware decoding shown by OS telemetry, raw records preserved on an evidence branch.

### Target acceptance (Linux x86-64 container unless stated)

| Target | Result | Evidence |
|---|---|---|
| Delivered frames ≥ 95% of source rate | **PASS** · 100% in every configuration, including 4 × 1080p25 and the 25-minute run | [PERFORMANCE](PERFORMANCE.md#camera-matrix--retina-engine-h264-high-canvas-2d) |
| Frame interval p95 ≤ 1.5 × nominal | **PASS** · 50.6 ms at 4 × 1080p25 (limit 60), 72.9 ms at 4 × 720p15 (limit 100) | same |
| Pipeline latency p95 ≤ 500 ms | **PASS** · 79.6 ms median, 81.5 ms worst run at 4 × 1080p (retina). Source to render, not glass to glass | same |
| Reconnection ≤ 10 s after source recovery | **PASS** · 1.91 s (5 s outage), 1.92 s (60 s), 55 ms (restart), 2.07 s (worker killed) | [faults](PERFORMANCE.md#faults-and-recovery--2--720p25) |
| Lock hides video ≤ 100 ms | **PASS** · max 32.6 ms over 10 cycles, zero canvases while locked | same |
| Zero host crashes | **PASS** · none in any scenario. A forced renderer crash recovered behind the lock | same |
| Zero surviving workers after normal shutdown | **PASS** · 0 in every run | same |
| Worker memory growth ≤ 5% over one hour | **FAIL** · +9.1% over 25 minutes (4.4 to 4.8 MiB in total), flat from minute 10. A 60-minute run was not possible here | [stability](PERFORMANCE.md#stability--41080p25-25-minutes) |
| M3 ≤ 600 MiB tree at 4 × 1080p | **NOT EXECUTED** · no M3. Container reference: 759 MiB PSS, of which about 450 MiB is renderer shared memory on the software path | [memory finding](PERFORMANCE.md#camera-matrix--retina-engine-h264-high-canvas-2d) |
| Edge interaction regression ≤ 15% | **NOT EXECUTED** · out of scope until SL-A02 | — |
| Hosted Windows x64 | **NOT EXECUTED** · no repository, so no runner | — |
| Hosted macOS Apple Silicon | **NOT EXECUTED** · same | — |
| Hardware decoding shown by telemetry | **NOT EXECUTED** · no GPU here | [hardware decoding](PERFORMANCE.md#hardware-decoding) |
| H.265 decoding | **PARTIAL** · both engines ingest H.265 Main and Main 10. Chromium cannot decode them without hardware; the unsupported state and H.264 guidance work | [codecs](PERFORMANCE.md#engine-comparison--retina-versus-ffmpeg-same-streams) |
| MJPEG | **NOT EXECUTED** · lab interoperability failure (FFmpeg RTP/JPEG rejected by MediaMTX) | same |
| WebGL renderer comparison | **NOT EXECUTED** · WebGL disabled in the container | [renderer](PERFORMANCE.md#renderer-comparison) |
| 24-hour endurance | **NOT EXECUTED** · procedure prepared | [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md) |

### Milestones of this assignment

| Milestone | State | Notes |
|---|---|---|
| M0 Environment inventory | Completed | [DEVELOPMENT](DEVELOPMENT.md#engineering-environment-used-for-sl-a01a) |
| M1 Desktop prototype | Completed (development build) | Not packaged, not signed, not installed |
| M2 Synthetic camera lab | Completed | RTSP over TCP on loopback. MJPEG publishing blocked by lab interop |
| M3 Engine comparison | Completed on Linux | retina selected. GStreamer not needed |
| M4 Interface | Completed | Screenshots on the evidence branch |
| M5 Security and lifecycle | Completed in the prototype | Installed-build controls remain for SL-A06 |
| M6 Hosted qualification | Partial | Linux container only. Windows and macOS not executed |
| M7 Defect correction | Completed | Seven defects fixed, see [CHANGELOG](../CHANGELOG.md) |
| M8 Continuity records | Completed | This set of documents |
| M9 Deliverables | Completed except GitHub objects | Issues and PR drafted, not created |

### Proposals versus approvals

| Item | Status |
|---|---|
| Requirements in [README](../README.md#approved-requirements) | Owner-approved |
| Temporary `integration/standalone-live` lifecycle | Owner-directed, 26 December 2026 |
| retina as primary ingest engine, Canvas 2D, MessagePort bridge | Engineering decisions from measured evidence, recorded in [DECISIONS](DECISIONS.md). Reversible |
| Edge Live Link, leases, pairing, profile summaries | **Proposal only** ([EDGE_INTEGRATION](EDGE_INTEGRATION.md)) |
| SL-F01 owner decisions D1 to D18 | **Open**. Not treated as policy |

## 26 December 2026 · repository bootstrap

Governance foundation only: contributor rules, operating procedure, the temporary `integration/standalone-live` lifecycle and the preserved SL-F01 feasibility package. No product code on `main` or `dev`.
