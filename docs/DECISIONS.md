# SentriFace Live decision record

[Project state](PROJECT_STATE.md) · [Architecture](ARCHITECTURE.md)

Decisions are engineering choices unless marked **owner**. Each can be reopened only with a recorded reason. Corrections are new entries.

| ID | Date | Decision | Rationale and evidence | Status |
|---|---|---|---|---|
| D-L01 | 26 Dec 2026 | Temporary lifecycle: all work through `integration/standalone-live`; agents may merge verified PRs there; no merges or promotion PRs to `dev` or `main` | **Owner** direction during SL-A01a | Active |
| D-L02 | 26 Dec 2026 | Private repository `suraj-singh12/sentriface-live` | **Owner** instruction. Creation returned HTTP 403 here; delivered as a Git bundle instead | Pending owner creation |
| D-L03 | 26 Dec 2026 | Electron host with a minimal typed preload bridge | SL-F01 recommendation. Live has no HTTP backend, so unlike Edge's #240 host it needs a bridge. Bridge has 10 named operations, all validated in main | Adopted |
| D-L04 | 26 Dec 2026 | One worker process per camera, encoded frames only | Isolation of untrusted camera input (SL-F01 T5, T7). A worker failure affected only its own tile in every fault test | Adopted |
| D-L05 | 26 Dec 2026 | **retina** is the primary ingest engine. FFmpeg CLI kept as an engineering comparison only | Measured: about 80 ms lower latency at every load, faster first frame, 2 to 4 MiB versus 24 to 61 MiB per camera, credentials without command-line exposure. [PERFORMANCE](PERFORMANCE.md#engine-comparison--retina-versus-ffmpeg-same-streams). Physical-camera compatibility still untested (SL-A05) | Adopted, reversible |
| D-L06 | 26 Dec 2026 | retina pinned to 0.4.21 | 0.4.22 requires rustc 1.96, newer than the stable toolchains available | Adopted |
| D-L07 | 26 Dec 2026 | MessagePort bridge; no private-protocol alternative built | Worker-to-paint p95 25 to 35 ms at 4 × 1080p including decode. No bottleneck to justify a second implementation | Adopted |
| D-L08 | 26 Dec 2026 | Canvas 2D painter by default; WebGL painter kept for comparison; WebGPU not pursued | WebGL could not be measured in the container. Revisit on GPU hardware in SL-A01b | Provisional |
| D-L09 | 26 Dec 2026 | Decoder preference `no-preference` by default | `prefer-hardware` refuses all decoding where no hardware decoder exists. The bench measures `prefer-hardware` separately | Provisional |
| D-L10 | 26 Dec 2026 | H.265 shown only where WebCodecs can decode it; otherwise guidance to use the camera's H.264 stream | SL-F01 D7 default. Chromium has no software HEVC decoder; confirmed on Linux | Provisional until SL-A01b |
| D-L11 | 26 Dec 2026 | Reconnect backoff 0.5, 1, 2, 4, 5 s, reset after a successful connection; permanent errors retry after 60 s | Meets the 10 s recovery target with margin (1.9 s measured). Fixed a 6 s worker-crash restart | Adopted |
| D-L12 | 26 Dec 2026 | Workers stop 2 minutes after lock | SL-F01 D4 default. Fast unlock while short; no lingering camera sessions | Provisional, owner decision D4 open |
| D-L13 | 26 Dec 2026 | Destination policy: IP literals only; loopback in this prototype; `--scope=private` allows RFC 1918, link-local and IPv6 ULA for later hardware trials | No DNS, no internet destinations, matches SL-F01 D8 default | Adopted |
| D-L14 | 26 Dec 2026 | Demonstration session instead of any Live account system | Requirement: future authority is Edge. The demonstration session is clearly labelled and grants administrator only inside the prototype | Adopted for the prototype |
| D-L15 | 26 Dec 2026 | Copy Edge's r4 theme and shell tokens with provenance rather than share a package | SL-F01 D13 default. Avoids coupling the repositories before a shared package is justified | Provisional |
| D-L16 | 26 Dec 2026 | Mantine 9.3.0 to match Edge rather than 9.9.2 | Identical rendering of the accepted design | Adopted |

## Open owner decisions carried from SL-F01

D1 to D18 in [SL-F01 section 12](research/SL-F01/SentriFace-Live-SL-F01-Feasibility-Report.md#12-open-owner-decisions) remain **open**. The prototype uses the recommended defaults where it needed a value (D4 locked disconnect, D7 H.265 policy, D8 private-range scope, D13 design sharing, D15 TCP only, D16 shared layout) and records each above as provisional. None is approved policy.
