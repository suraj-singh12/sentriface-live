# SentriFace Live handoff

[Project state](PROJECT_STATE.md) · [Instructions](../AGENTS.md) · [Operating procedure](SOP.md) · [Roadmap](ROADMAP.md)

## Resume in five steps

1. Read [AGENTS.md](../AGENTS.md), then [PROJECT_STATE.md](PROJECT_STATE.md).
2. Check live GitHub state for [`suraj-singh12/sentriface-live`](https://github.com/suraj-singh12/sentriface-live): branches, open issues (#1 master, #4 to #9 open milestones), open PRs and the latest `qualification` runs.
3. Check out `integration/standalone-live`. Branch from it for any change.
4. `./run.sh setup && ./run.sh test` (Windows: `.\run.ps1 setup; .\run.ps1 test`).
5. Pick up the next action below.

## Exact state

| Item | Value |
|---|---|
| Repository | `suraj-singh12/sentriface-live`, created by the owner, **public** (owner's choice, not changed) |
| Branches | `main` and `dev` = governance bootstrap `14940d4`. `integration/standalone-live` = merge of PR [#10](https://github.com/suraj-singh12/sentriface-live/pull/10) (`feature/sl-a01a-hosted-prototype`). `evidence/sl-a01a` = sanitized evidence, append-only, never merged. `bench/sl-a01a-*` = scratch refs that triggered hosted measurement runs; never merge them |
| Code measured | Container: `9e405cb`, `215ea1a`, `39f3e89`, `bf01b5b`. Hosted: `16fcb8a` full bench (run 51966286151), `4eb12e2` painter comparison (run 51982218560), `ec6ac32` 60-minute stability on macOS and Linux (run 51980594815), `f13d4e2` 60-minute stability on Windows (run 52010544955). Later commits change documentation and report tooling only |
| Verification | PR CI (`test` job: Rust and Node unit tests, real-window smoke test) green on Windows, macOS and Linux for the final feature head; post-merge push CI on `integration/standalone-live`. Run links in the evidence branch `evidence/sl-a01a/hosted/README.md` |
| GitHub objects | Issues #1 to #9 (#2 SL-F01 and #3 SL-A01a closed), PR #10 merged into `integration/standalone-live` |
| Edge | Read only. Inspected at `main` `8b85d71c`, `dev` `94a7eca0`. Design tokens copied from `dev` `94a7eca0` with provenance |

## What is done

SL-A01a: prototype, lab, engine comparison (retina selected), interface, security and lifecycle controls, container and hosted measurements on Windows, macOS and Linux, defect fixes with regression tests, screenshots, walkthrough, HTML report, GitHub issues and PR, continuity records.

## What is not done

Physical Windows 11 iGPU and Apple M3 runs, OS-level hardware-decode telemetry, the M3 memory figure, H.265 on Windows, MJPEG, the 24-hour run, physical cameras, any Edge integration, packaging. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Next action

| Responsible | Action | Acceptance criterion |
|---|---|---|
| Owner and agent | SL-A01b ([#4](https://github.com/suraj-singh12/sentriface-live/issues/4)) on the physical Windows 11 iGPU PC and the M3 ([procedure](HARDWARE_QUALIFICATION.md)) | Every target PASS or FAIL on both machines, hardware decoding shown by telemetry, records on `evidence/sl-a01b` |
| Owner | Decide whether the repository stays public, and whether the `bench/sl-a01a-*` scratch branches may be deleted | Recorded in DECISIONS |

## Rules to keep

No merges or promotion PRs to `dev` or `main`. No releases or tags. Synthetic streams only. Edge untouched. Secrets only on worker stdin. Bounded queues and closed frames. Report every target as PASS, FAIL, PARTIAL or NOT EXECUTED.
