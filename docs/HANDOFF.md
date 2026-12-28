# SentriFace Live handoff

[Project state](PROJECT_STATE.md) · [Instructions](../AGENTS.md) · [Operating procedure](SOP.md) · [Roadmap](ROADMAP.md)

## Resume in five steps

1. Read [AGENTS.md](../AGENTS.md), then [PROJECT_STATE.md](PROJECT_STATE.md).
2. Check live GitHub state for [`suraj-singh12/sentriface-live`](https://github.com/suraj-singh12/sentriface-live): branches, open issues (#1 master, #4 SL-A01b, #5 SL-A02, #6 to #9, #12 SL-A01b preparation), open PRs (#11, #13, #14, #15, #16) and the latest `qualification` runs. Read the private Windows handoff record (below).
3. Check out the head of the PR stack you need (table below). Branch from `integration/standalone-live` once the stack is merged.
4. `./run.sh setup && ./run.sh test` (Windows: `.\run.ps1 setup; .\run.ps1 test`). The owner kit path is `Test-SentriFace-Live.command` / `.cmd`.
5. Pick up the next action below.

## Exact state (28 December 2026)

| Item | Value |
|---|---|
| Repository | `suraj-singh12/sentriface-live`, public (owner's choice, unchanged) |
| Protected branches | `main` and `dev` = `14940d4`. `integration/standalone-live` = `ddc1248` (PR #10). Nothing merged since |
| PR stack, merge order | **#11** `feature/sl-a01b-prep-qualification-kit` `fa07f3a` (merge commit, D-L44) → **#14** `feature/sl-a01b-unattended-qualification` `8d996f8` → **#15** `fix/sl-a01b-readiness-audit` (readiness audit R1–R3, D-L48; based on #14) → **#16** `docs/sl-a01b-continuity-sl-a02-plan` (documentation; based on #15). **#13** `docs/agent-evidence-live` `eb071d8` (AGENTS.md only) is independent. After each merge, retarget the next PR to `integration/standalone-live`. If #11 is squashed, rebase #14 first (its own commits start at `18fff42`) |
| Tested kit revision | **`daf4ed0`** (`daf4ed08a3e9410e876f1b81e81ff6b1c5a25b5c`), hosted final-kit run 52156719991 PASS. Commits after it on #14 are documentation only. #15 changes the qualification tool and is **not** in the kit (see below) |
| Delivered kits | Windows Complete `74b33bfc5705e1816e4cca0943afabcc22fd16dab618fd2ca8665f967f1580d6` (1,423,174 bytes). Mac Essential `a8d9837a60fd8518e220a2cf80c0731a6067b1f07ba2cc96677d4aec269361b8` (1,541,565 bytes), built locally with the CI macOS binaries of run 52143085481 |
| Durable kit copy | Private `sentriface-research-assets`, orphan branch `temp/sentriface-live/preservation-daf4ed0`, commit `b734bcb`, `kits/daf4ed0/`. Read back by fresh clone and by the contents API. Also holds 74 CI artifacts, all 134 job logs and run metadata, the Mac kit at `279561e` and workspace-only deliverables. Do not delete |
| Windows handoff record | `records/live-windows-ready.json`, private `sentriface-research-assets`, branch `handoff/agent-transfers`, schema 2: **READY**, durable download first, CI artifact 17994413213 as an alternative until 26 Jan 2027. Read it with `gh api "repos/suraj-singh12/sentriface-research-assets/contents/records/live-windows-ready.json?ref=handoff/agent-transfers" -H "Accept: application/vnd.github.raw"`. Update it only with the contents API and the current `sha` (never force). Never point it at an older kit |
| Kit and the readiness audit | The `daf4ed0` kit has R1–R3. With R3 its headline verdict can never read PASS, so none of them can produce a false headline PASS. **The reviewer applies D-L48 by hand** to the returned ZIP ([SOP](SOP.md#owner-qualification-results)). Rebuild only after #15 is merged and a new hosted final-kit run is approved |
| Public evidence | `evidence/sl-a01b-prep` `ba78ef7`: `final-kit-r4/` (kit verification), `history-audit-2026-12-28/` (all milestones, runs and artifacts), `report-2026-12-28/` (offline HTML report), index `evidence/INDEX.md`. Other agents: `evidence/sl-a01b` `584508a` (physical Windows Quick, M3). `evidence/sl-a01a` `6509ec6`. Linux audit `evidence/live-linux-audit-20261227` `778a7e1` |
| Private evidence | `evidence/sentriface-live/sl-a01b`: `MANIFEST.md` to `MANIFEST-4.md` (what is preserved where). Drafts 499808096 (kits at `9793bd8`, owner M3 ZIPs; read back) and 499828135 (Windows agent Quick). Empty drafts 499808114, 499808126, 499935943 (upload refused from the Kiro sandbox; cleanup needs owner approval). `INVENTORY.md` on `handoff/agent-transfers` lists the preservation branch |
| Release-asset uploads | Refused from the Kiro sandbox (`uploads.github.com` HTTP 401, rechecked 28 Dec 2026). Fallback: an orphan `temp/<project>/preservation-<revision>` branch (D-L49) |
| Edge | Read only, untouched. Checked 28 December 2026: `main` `8b85d71c`, `dev` `94a7eca0`, `integration/standalone-desktop` `ce7ba2bc`, `integration/phase2-recognition` `add18d70` |
| Scratch refs | `bench/sl-a01a-*` (five), `bench/sl-a01b-campaign*`, `bench/sl-a01b-finalkit*` (r1 to r5). Never merge them |

## What is done

SL-F01, SL-A01a and the whole pre-physical part of SL-A01b: the owner qualification kit, the unattended Windows Complete and Mac Essential runs, the hosted verification of the exact Windows agent procedure, the Linux audit fixes (L1, L2), the readiness audit (R1–R3, on #15), durable preservation of every expiring artifact, the historical evidence audit and the [SL-A02 integration plan](SL-A02-PLAN.md) (proposal only).

## What is not done

The physical Windows Complete run and its review; the remaining M3 and Windows physical questions in [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md#what-remains-physical-only-after-the-preparation); SL-A02 (not approved); physical cameras, ONVIF and USB; installers and signing. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Next action

| Responsible | Action | Acceptance criterion |
|---|---|---|
| Owner | Authorize merging #11 (merge commit), then #14, #15 and #16 in order; #13 at any point | PRs merged by an agent after authorization; post-merge CI green |
| Owner | Decide when the Windows agent starts Windows Complete (about 26 hours) | — |
| Codex on the Windows PC, when the owner decides | Read `records/live-windows-ready.json`, download the kit it names and run the one command in [CODEX-WINDOWS](../user-docs/qualification/CODEX-WINDOWS.md) | One `SentriFace-Live-Windows-Complete-….zip` that verifies, transferred through a private draft with a record |
| Engineering agent | Retrieve and verify that ZIP, apply D-L48, accept it onto `evidence/sl-a01b`, update #4 | Every Windows target PASS, FAIL or UNSUPPORTED, with GPU Video Decode telemetry |
| Owner, optional | Mac Essential on the M3 (about 20 minutes) | ZIP received with a matching checksum |
| Owner | Decide whether to approve SL-A02 ([plan](SL-A02-PLAN.md), [spec](SL-A02-SPEC.md)) and D1–D3, D5, D11, D12, Q-1, Q-2 | Approval recorded on #5; Edge pins re-checked before starting |

## Rules to keep

No merges or promotion PRs to `dev` or `main`. No releases or tags. Synthetic streams only. Edge untouched. Secrets only on worker stdin. Bounded queues and closed frames. Owner results are not evidence until reviewed. Report every target as PASS, FAIL, PARTIAL, UNSUPPORTED, NOT TESTED or BLOCKED. Never call an expiring CI artifact archived.
