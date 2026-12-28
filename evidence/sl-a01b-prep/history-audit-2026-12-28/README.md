# Historical evidence audit · SL-F01 to SL-A01b · 28 December 2026

Producer: Kiro SentriFace Live agent. Read-only audit of every milestone, run and evidence folder from the feasibility study to the delivered Windows Complete kit. Nothing was re-measured. No hosted run was started.

## Method

- Every `evidence/*` branch of `sentriface-live` was cloned fresh: `evidence/sl-a01a` `6509ec6`, `evidence/sl-a01b` `584508a` (other agents), `evidence/sl-a01b-prep` `469830d`, `evidence/live-linux-audit-20261227` `778a7e1`.
- Every `SHA256SUMS` on them was checked with `sha256sum -c`: **all pass** (6 distinct lists with 656, 201, 110, 78, 35 and 10 entries; 13 copies across the branches).
- Every relative link and every `github.com/suraj-singh12/sentriface-live/(blob|tree)/<ref>/<path>` link in the Markdown and HTML on those branches and on PR #14's head `8d996f8` was resolved against the fetched refs: **0 broken of 757**.
- All 52 `qualification` workflow runs and all 76 unexpired artifacts were listed through the Actions API. Every non-successful run was classified from its job steps, annotations and log ([runs.tsv](runs.tsv)). Every artifact was downloaded and matched GitHub's server digest ([artifacts.tsv](artifacts.tsv)).

## Findings

| Finding | Disposition |
|---|---|
| Four folders on this branch had no checksum list: `final-kit-r2/` (57 files), `m3-owner-2026-12-27/` (17), `unattended/` (68), `windows-agent-2026-12-27/` (6) (the index itself is a living file and is not checksummed) | Added [SHA256SUMS-supplement](SHA256SUMS-supplement) (148 files, paths relative to this folder); the original folders are unchanged. Git blob IDs already protected them |
| PR #11's head `fa07f3a` has no complete PR CI: macOS was never acquired (run 52085934702). `fa07f3a` changed the workflow only after `9793bd8`, whose PR CI 52084132358 passed on all three platforms | Recorded; no code was tested at `fa07f3a` that was not tested at `9793bd8` |
| Issue #5 states the Edge regression target as ≤ 15%; SL-F01 has two targets: ≤ 10% for Edge operator latency under Live Link load (SL-E01) and ≤ 15% for Edge latency with Live video running (SL-E02/E03) | Both kept, named separately in `docs/SL-A02-PLAN.md`; issue #5 corrected by comment |
| The unattended run's headline verdict could never be PASS (readiness audit R3) | Fixed on PR #15 (D-L48); the stage and combined results in earlier ZIPs are unaffected |
| Expiring CI artifacts and logs were the only copy of 74 artifacts, all job logs and the `daf4ed0` kit | Preserved on the private orphan branch `temp/sentriface-live/preservation-daf4ed0` `b734bcb` and read back |
| No missing record was found that was still recoverable and not yet preserved | — |

## Milestones, tested revisions and results

Tested revisions are the revisions that ran. Documentation heads after them changed documents only, as noted.

| Milestone | Tested revision | Where it ran | Result | Evidence |
|---|---|---|---|---|
| SL-F01 feasibility | — (source study of Edge `main` `8b85d71c`, `dev` `94a7eca0`) | Desk study | Feasible with three Edge additions and three experiments; D1 to D18 open | `docs/research/SL-F01/`; private workspace tar |
| SL-A01a container phase | `9e405cb`, `39f3e89`, `bf01b5b` | Linux container, 8 vCPU, no GPU | Every playback target PASS at 4 × 1080p25; worker growth FAIL (+9.1% in 25 min) | `evidence/sl-a01a` |
| SL-A01a hosted | `16fcb8a` (bench 51966286151), `4eb12e2` (painter), `ec6ac32` and `f13d4e2` (60 min) | Hosted Windows, macOS (virtual M1), Linux | Verdict B: PASS up to 4 × 720p and 2 × 1080p; 4 × 1080p25 PARTIAL on Windows and macOS, FAIL on Linux; Windows worker growth FAIL (+7.42%); no decode engine on any runner | `evidence/sl-a01a`, PR #10 merged at `ddc1248` |
| SL-A01b preparation campaign | `eb620a3` (52052395167, failed: FFmpeg missing in the Windows kit), round `564086d` (52054844947, passed) | Hosted Windows and macOS | macOS 4 × 1080p25 interval p95 60.2 ms median (limit 60); Windows 60 min worker private bytes +9.4% after warm-up, live heap flat; MJPEG 25 fps | `evidence/sl-a01b-prep/hosted/` |
| Final kits r1 | `6457d40` (52075527592) | Hosted Windows; macOS not acquired | Windows verified from a fresh extraction | `final-kit/` |
| Final kits r2 | `9793bd8` (52084130821) | Hosted macOS and Windows | Both verified; kits in private draft 499808096 | `final-kit-r2/` |
| Physical Windows Quick (Windows qualification agent) | `9793bd8` | Owner PC, AMD Ryzen 5 5600H, Windows x64, through Chrome Remote Desktop | Quick PARTIAL: 8 checks PASS, 0 FAIL, 8 NOT TESTED; 4 × 1080p25 at 25 fps, interval p95 58.8 ms, latency p95 88 ms, 348.3 MiB | `evidence/sl-a01b` `2026-12-27-windows-9793bd8-154433Z`; `windows-agent-2026-12-27/` |
| Physical Windows Full | `9793bd8` | Same PC | **Interrupted** by the owner during the first of ten steps; five H.264 matrix records kept; no Full result | same |
| Physical M3 Quick and Full (owner) | `9793bd8` | Apple M3, 8 GB | Every measured target met: 4 × 1080p25 100%, interval p95 47.8 ms, latency p95 60 ms, 362.8 MiB footprint. Verdicts PARTIAL (hardware decoding inconclusive by design) | `m3-owner-2026-12-27/`; ZIPs in draft 499808096 |
| Physical M3 one hour (owner) | `9793bd8` | Same Mac, mixed use | PARTIAL, mixed workload: 0 lost source frames, 3 low minutes (late frames), interval over the limit in 22 minutes; renderer flat after minute 12 | same |
| Unattended launcher | `d232bce` (52143085481) | Hosted | macOS Mac Essential PASS; Windows FAIL (`Get-FileHash`, D-L42) | `unattended/` |
| Corrections | `0f69457` (52145867290, workflow defect), `adfb8e2` (52146806826, `.exe.exe` product defect) | Hosted Windows | Both failed, both fixed | `final-kit-r3/` |
| Final kits r3 | `279561e` (52147990276) | Hosted Windows | PASS; superseded | `final-kit-r3/` |
| Final kits r4, audit L1 and L2 | `daf4ed0` (52156719991); PR CI 52156721467 | Hosted Windows; PR CI on three platforms | PASS on the first attempt, including the Windows agent's exact download and command. **Current kit.** Documentation-only head after it: `8d996f8` | `final-kit-r4/` |
| Readiness audit | PR #15 `c9301ee` (local tests only, no hosted run) | Engineering container | R1 to R3 fixed with regression tests; kit not rebuilt | PR #15 |

## Decoder and hardware acceleration evidence, by platform

| Platform | What exists | What it proves |
|---|---|---|
| Hosted Windows | GPU Video Decode counters available, 0 samples (Hyper-V video, no GPU); software decoding only | Nothing about hardware decoding |
| Hosted macOS (virtual M1) | Hardware-only H.265 1 × 720p decoded; H.264 hardware-only refused | Virtual GPU only |
| Physical Windows (AMD) | H.264, H.265 and Main 10 advertised; per-process decode counters recorded in the Quick; zero values on one decode engine inconclusive | Not proven; Windows Complete's Full stage measures it |
| Physical M3 | H.264 and H.265 decoded under the hardware-only preference; IOKit observation | PARTIAL by design: no non-administrator decoder telemetry on macOS (D-L32) |
| H.265 stamps | 30–42% unreadable on M3 hardware decoding, all check-bit failures after a correct sync; 0 on H.264 and on software decoding | Read path ruled out; cause open |

## Failed, cancelled, blocked and superseded attempts

[runs.tsv](runs.tsv) lists all 52 runs with revision, branch, conclusion, artifact count and cause: 28 success, 16 failure, 8 cancelled. Of the 24 non-successful runs, 12 are runner capacity or supersession (macOS not acquired, newer run), 2 a broken workflow file, 5 test-harness or workflow defects, 3 product defects that were fixed (FFmpeg extraction `eb620a3`, `Get-FileHash` `d232bce`, `.exe.exe` `adfb8e2`), 1 a time-limit cancellation of a superseded Windows bench, and 1 a deliberate cancellation of a documentation-only run. Physical attempts: the Windows Full at `9793bd8` was interrupted and is reported as interrupted, never as a result.

## Custody and expiry

| Material | GitHub expiry | Durable copy |
|---|---|---|
| 26 console end-to-end artifacts | 10 Jan 2027 | Private preservation branch `b734bcb` |
| 23 SL-A01a bench artifacts | 25 Jan 2027 | Same |
| 25 SL-A01b campaign, kit and final-kit artifacts, including the `daf4ed0` kit | 26 Jan 2027 | Same; kit also at `kits/daf4ed0/` |
| 2 final-kit artifacts at `9793bd8` | 26 Jan 2027 | Inner kits in draft 499808096 |
| Job logs of all 52 runs | Repository log retention | Same branch, `ci/logs/` |
| Mac Essential kits at `279561e` and `daf4ed0` | — (built locally) | Same branch, `kits/` |
| Owner M3 ZIPs, Windows agent Quick | — | Drafts 499808096 and 499828135 (other agents) |
| Sanitized records | Permanent | These `evidence/*` branches |

Verify this folder: `sha256sum -c SHA256SUMS` here, and `sha256sum -c SHA256SUMS-supplement` for the folders listed above.
