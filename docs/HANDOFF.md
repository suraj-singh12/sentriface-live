# SentriFace Live handoff

[Project state](PROJECT_STATE.md) · [Instructions](../AGENTS.md) · [Operating procedure](SOP.md) · [Roadmap](ROADMAP.md)

## Resume in five steps

1. Read [AGENTS.md](../AGENTS.md), then [PROJECT_STATE.md](PROJECT_STATE.md).
2. Check live GitHub state for `suraj-singh12/sentriface-live`. If the repository does not exist yet, the owner must create it (private) and run [scripts/github-bootstrap.sh](../scripts/github-bootstrap.sh) from a clone of the delivered bundle.
3. Check out `integration/standalone-live`. Branch from it for any change.
4. `./run.sh setup && ./run.sh test` (Windows: `.\run.ps1 setup; .\run.ps1 test`).
5. Pick up the next action below.

## Exact state

| Item | Value |
|---|---|
| Branches | `main` and `dev` = governance bootstrap `14940d4`. `integration/standalone-live` = merge of `feature/sl-a01a-hosted-prototype`. `evidence/sl-a01a` = sanitized evidence (never merged) |
| Code measured | `9e405cb` (matrix, engines), `215ea1a` bench accounting (engine core, first fault run, renderer runs), `39f3e89` (fault rerun, stability), `bf01b5b` (screenshots). Later commits change documentation, the bench driver option for decoder preference and the report tooling only |
| Final verification | Rust and Node unit tests and the real-window smoke test on the feature head and again on the integration merge (recorded in the evidence branch `evidence/sl-a01a/VERIFICATION.md`) |
| GitHub objects | None. Master issue, sub-issues and PR drafted in [github/ISSUES.md](github/ISSUES.md) |
| Edge | Read only. Inspected at `main` `8b85d71c`, `dev` `94a7eca0`. Design tokens copied from `dev` `94a7eca0` with provenance |

## What is done

SL-A01a engineering on Linux: prototype, lab, engine comparison (retina selected), interface, security and lifecycle controls, measurements, defect fixes with regression tests, screenshots, walkthrough, HTML report and continuity records.

## What is not done

Hosted Windows and macOS runs, hardware decoding evidence, WebGL comparison, MJPEG, 60-minute and 24-hour runs, any physical hardware, any Edge integration, packaging, GitHub objects. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Next action

| Responsible | Action | Acceptance criterion |
|---|---|---|
| Owner | Create the private repository `suraj-singh12/sentriface-live` and run `scripts/github-bootstrap.sh` | All five branches pushed, nine issues created (SL-F01 closed), SL-A01a PR recorded as merged into `integration/standalone-live` |
| Owner or agent | Dispatch `qualification` once with suites `matrix,enginecore,codecs,faults` on `windows-latest` and `macos-15` | Results stored on an evidence branch and recorded in PROJECT_STATE |
| Owner and agent | SL-A01b on the physical Windows 11 iGPU PC and the M3 ([procedure](HARDWARE_QUALIFICATION.md)) | Every target PASS or FAIL on both machines with hardware decoding shown by telemetry |

## Rules to keep

No merges or promotion PRs to `dev` or `main`. No releases or tags. Synthetic streams only. Edge untouched. Secrets only on worker stdin. Bounded queues and closed frames. Report every target as PASS, FAIL, PARTIAL or NOT EXECUTED.
