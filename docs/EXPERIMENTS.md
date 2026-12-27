# Experiment registry and evidence index

[Performance](PERFORMANCE.md) · [Testing](TESTING.md) · [Decisions](DECISIONS.md)

Every measured experiment, accepted or not, with where its raw records live. Evidence branches are append-only and never merged. Owner results from the kit are kept separately until reviewed (D-L27).

## Evidence locations

| Branch / location | Contents |
|---|---|
| `evidence/sl-a01a` (`6509ec6`) | SL-A01a container and hosted records, screenshots, walkthroughs, reports, `SHA256SUMS` |
| `evidence/sl-a01b-prep` | This assignment: hosted campaign and correction-round records, Windows 60-minute run, container comparisons, worker soak, stamp check, console screenshots, example owner report and results ZIP, kit checksums |
| Owner kit `results/` (local, git-ignored) | Unreviewed owner sessions; shared as results ZIPs |
| Workspace `downloads/` (delivery only) | Kit ZIPs, checksums, quick start, example report, screenshots, walkthrough, source and evidence bundle |

## Registry

| ID | Date | Question | Method | Result | Status | Records |
|---|---|---|---|---|---|---|
| X-01 | 26 Dec | retina or FFmpeg as ingest engine | `engines`, `enginecore` on container and hosted | retina lower latency and memory everywhere | Accepted (D-L05) | `evidence/sl-a01a` |
| X-02 | 26 Dec | Canvas 2D or WebGL painter | `compare` at 4 × 1080p | WebGL worse on macOS and Windows | Accepted (D-L08) | `evidence/sl-a01a/hosted/4eb12e2-painter-…` |
| X-03 | 26 Dec | Stall tolerance | hosted diagnostics | 24 in flight, decoder backlog 12 | Accepted (D-L17) | `evidence/sl-a01a/hosted/earlier` |
| X-04 | 27 Dec | Does painting once per refresh fix macOS pacing? | `pacing`, immediate against vsync, interleaved, 3 + 3 runs per platform, container 2 + 2 | No: worse interval and latency everywhere | Rejected as default; kept as option (D-L21) | `evidence/sl-a01b-prep/hosted/eb620a3-campaign/*/pacing`, `container/pacing-live` |
| X-05 | 27 Dec | Grid substreams for four cameras | `substream`, 640 × 360 grid, main full screen | Targets met on virtual M1 and 1 of 2 Windows runs; CPU −35 to −60%, memory −20 to −35% | Accepted as experimental option (D-L22) | `…/substream` |
| X-06 | 27 Dec | How much of the four-camera load is the lab? | `capacity` with `--lab-mode replay` | Lab CPU 3–5% instead of 115–230%; Windows delivery 16 → 20–24.5 fps | Accepted as separate mode (D-L23); macOS replay is bursty (R-15) | `…/replay` |
| X-07 | 27 Dec | Are HEVC stamps damaged by encoding? | `bench/stamp-check.mjs`, software decode at 300 k and 2 M | 100% readable for H.264, H.265 Main and Main 10, MJPEG | Encoding ruled out; macOS hardware output path suspected | `…/container/stamp-check.json` |
| X-08 | 27 Dec | MJPEG through a lab fixture | `mjpeg` suite, RFC 2435 fixture | 25 fps at 1 × 720p25 on macOS and Windows | Accepted (D-L24) | `…/codecs` |
| X-09 | 27 Dec | Is worker memory growth a leak? | `bench/worker-soak.mjs` (container, 15 min) and Windows 60-minute stability with self-reported heap | Live heap flat apart from buffer high-water steps | Live heap flat; Windows private bytes creep after warm-up, allocator retention suspected but unconfirmed; working-set basis trimmed by Windows. Open for physical Windows | `…/container/worker-soak-linux.json`, `…/hosted/eb620a3-endurance` |
| X-10 | 27 Dec | Hardware-only decoding as macOS evidence | `hardware` with `prefer-hardware` | Virtual M1: H.265 decodes, H.264 does not; Windows hosted: none | Accepted as evidence class | `…/hardware` |
| X-11 | 27 Dec | Resilience beyond SL-A01a | `resilience` | Found and fixed the camera-list freeze; minimise trace recorded | Accepted | `…/resilience`, correction round R2 |
| X-12 | 27 Dec | Does the owner kit work from a fresh download? | Campaign kit self-test: extract, own setup, check, quick | macOS: works end to end. Windows: lab extraction failed on path length; fixed and re-run in R2 | Accepted: both kits set up and ran from a fresh ZIP on hosted macOS and Windows (correction round 52054844947) | `…/kit-self-test` |

## Reproduction

All commands run from a checkout of `integration/standalone-live` (or the kit):

```bash
node bench/run.mjs --suite pacing --reps 3 --out OUT          # X-04
node bench/run.mjs --suite substream --reps 2 --out OUT       # X-05
node bench/run.mjs --suite capacity --lab-mode replay --out OUT   # X-06
node bench/stamp-check.mjs --out stamp-check.json             # X-07
node bench/run.mjs --suite codecs,mjpeg --out OUT             # X-08
node bench/worker-soak.mjs --minutes 15 --out soak.json       # X-09
SFL_DECODER_PREFERENCE=prefer-hardware node bench/run.mjs --suite hardware --out OUT   # X-10
node bench/run.mjs --suite resilience --out OUT               # X-11
```

Hosted: push the revision to a `bench/<name>-campaign` branch (see [TESTING](TESTING.md)).
