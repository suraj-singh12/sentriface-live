# SentriFace Live handoff

[Project state](PROJECT_STATE.md) · [Instructions](../AGENTS.md) · [Operating procedure](SOP.md) · [Roadmap](ROADMAP.md)

## Resume in five steps

1. Read [AGENTS.md](../AGENTS.md), then [PROJECT_STATE.md](PROJECT_STATE.md).
2. Check live GitHub state for [`suraj-singh12/sentriface-live`](https://github.com/suraj-singh12/sentriface-live): branches, open issues (#1 master, #4 SL-A01b, #5 to #9, #12 SL-A01b preparation), open PRs (#11, #13, #14) and the latest `qualification` runs.
3. Check out `integration/standalone-live` (or PR #11's branch until it is merged). Branch from it for any change.
4. `./run.sh setup && ./run.sh test` (Windows: `.\run.ps1 setup; .\run.ps1 test`). The owner kit path is `Test-SentriFace-Live.command` / `.cmd`.
5. Pick up the next action below.

## Exact state

| Item | Value |
|---|---|
| Repository | `suraj-singh12/sentriface-live`, public (owner's choice, unchanged) |
| Branches | `main` and `dev` = `14940d4`. `integration/standalone-live` = `ddc1248` (PR #10). `feature/sl-a01b-prep-qualification-kit` = PR #11 head (see PR). `evidence/sl-a01a` = `6509ec6`; `evidence/sl-a01b-prep` = this assignment's evidence. Scratch: `bench/sl-a01a-*` (five, kept), `bench/sl-a01b-campaign`, `bench/sl-a01b-campaign-r2-kitonly-noendurance`, `bench/sl-a01b-finalkit`, `bench/sl-a01b-finalkit-r2` (this pass's single macOS attempt and the Windows kit rebuild) |
| PR #11 | Open, ready for review, **not merged** (owner authorization required). Final correction pass and final non-physical pass included |
| Delivered kits | Revision `daf4ed0` (supersedes `279561e`). Windows Complete: SHA-256 `74b33bfc…80d6`, CI artifact 17994413213 (final-kit run 52156719991, kept until 26 Jan 2027). Mac Essential: SHA-256 `a8d9837a…61b8`, built locally with the CI macOS binaries from run 52143085481. Manifests and checksums: `evidence/sl-a01b-prep/final-kit-r4/` |
| Windows handoff record | `records/live-windows-ready.json`, private `suraj-singh12/sentriface-research-assets`, branch `handoff/agent-transfers`: **READY**. Read it with `gh api "repos/suraj-singh12/sentriface-research-assets/contents/records/live-windows-ready.json?ref=handoff/agent-transfers" -H "Accept: application/vnd.github.raw"`. Mark it BLOCKED (never point it at an older kit) if the artifact expires or a defect is found |
| Integration order (D-L44) | Merge #11 (`fa07f3a`) with a merge commit, then #14. #11's head is an ancestor of #14, and #14's own commits start at `18fff42`. If #11 is squashed, rebase #14 onto the new integration head first |
| Unattended qualification | Branch `feature/sl-a01b-unattended-qualification` (work preserved at `18fff42`, completed after it); follow-up PR into `integration/standalone-live` after #11. Kits at the branch's kit revision (in each kit's manifest), verified by the `final-kit` job on `bench/sl-a01b-finalkit-r3-unattended`; checksums on `evidence/sl-a01b-prep/unattended/` |
| Kits | Built by CI (`final-kit` job, branch `bench/sl-a01b-finalkit`) from the exact PR head revision, which each kit's `kit/manifest.json` records; verified there from a fresh extraction. Checksums in the delivery folder and on `evidence/sl-a01b-prep/final-kit/` |
| Hosted runs | Campaign 52052395167 (`eb620a3`), correction round 52054844947 (`564086d`); PR CI on #11 |
| GitHub objects | #12 created for the preparation; #4 stays open for physical qualification |
| Preservation | Public: `evidence/sl-a01b-prep` `4966624` (index `evidence/INDEX.md`). Private: `sentriface-research-assets` branch `evidence/sentriface-live/sl-a01b` (`MANIFEST.md`: payload sizes and SHA-256, upload blocked from the Kiro sandbox), temporary branches `temp/sentriface-live/d232bce-unattended` and `temp/sentri-face-edge/i18-7ecd68b9`, empty draft releases 499808096, 499808114, 499808126. Owner M3 records: private `evidence/sentriface/m3-20261227` |
| Edge | Read only, untouched. Last checked 27 December 2026: `main` `8b85d71c`, `dev` `94a7eca0`, `integration/standalone-desktop` `ce7ba2bc` |
| Final kit evidence | `evidence/sl-a01b-prep/final-kit/` (previous pass) and `final-kit-r2/` (this pass: kits, checksums, macOS attempt outcome) |

## What is done

SL-A01a, plus the SL-A01b preparation (with the final audit of D-L32 to D-L35 and the [SL-A02 specification](SL-A02-SPEC.md), proposal only): owner qualification kit (launchers, setup, console, engine, profiles, acceptance, reports, results ZIPs, camera experiment), worker self-reporting and macOS footprint probe, presentation option, grid substreams, replay fixtures, MJPEG fixture, resilience suite, audit of every open finding, hosted kit self-test on macOS and Windows, documentation and owner guides.

## What is not done

Physical results on the M3 and a Windows 11 PC; 24-hour run; physical cameras, ONVIF, USB capture; Edge integration; installers and signing. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Next action

| Responsible | Action | Acceptance criterion |
|---|---|---|
| Owner | Review and, if satisfied, authorize merging PR #11 into `integration/standalone-live` with a merge commit, then PR #14 (D-L44); #13 is independent | PRs merged by an agent after authorization; post-merge CI green |
| Owner, optional | Run Mac Essential (`Run-Full-Qualification.command`, about 20 minutes) | ZIP received with a matching checksum |
| Codex on the Windows PC, when the owner decides | Read `records/live-windows-ready.json`, download the kit it names and run the one command in [CODEX-WINDOWS](../user-docs/qualification/CODEX-WINDOWS.md) | One `SentriFace-Live-Windows-Complete-….zip` that verifies |
| Engineering agent | Verify that ZIP, accept it onto `evidence/sl-a01b`, update #4 | Every Windows target PASS, FAIL or UNSUPPORTED, with GPU Video Decode telemetry |
| Engineering agent | Review the ZIPs, record them on `evidence/sl-a01b`, update PROJECT_STATE and #4 | Every target PASS, FAIL or UNSUPPORTED on the M3, with hardware decoding evidence |
| Owner, later | The same on a Windows 11 PC when available | Same, plus GPU Video Decode telemetry |
| Owner | Decide whether to approve SL-A02 ([spec](SL-A02-SPEC.md)) and its open questions | Approval recorded on #5; Edge pins re-checked before starting |

## Rules to keep

No merges or promotion PRs to `dev` or `main`. No releases or tags. Synthetic streams only. Edge untouched. Secrets only on worker stdin. Bounded queues and closed frames. Owner results are not evidence until reviewed. Report every target as PASS, FAIL, PARTIAL, UNSUPPORTED, NOT TESTED or BLOCKED.
