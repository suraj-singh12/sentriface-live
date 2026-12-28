# SentriFace Live handoff

[Project state](PROJECT_STATE.md) · [Instructions](../AGENTS.md) · [Operating procedure](SOP.md) · [Roadmap](ROADMAP.md)

## Resume in five steps

1. Read [AGENTS.md](../AGENTS.md), then [PROJECT_STATE.md](PROJECT_STATE.md).
2. Check live GitHub state for [`suraj-singh12/sentriface-live`](https://github.com/suraj-singh12/sentriface-live): branches, open issues (#1 master, #4 SL-A01b, #5 SL-A02, #6 to #9, #12 SL-A01b preparation), open PRs (#11, #13, #14, #15, #16) and the latest `qualification` runs. Read the private Windows handoff record (below).
3. Check out the head of the PR stack you need (table below). Branch from `integration/standalone-live` once the stack is merged.
4. `./run.sh setup && ./run.sh test` (Windows: `.\run.ps1 setup; .\run.ps1 test`). The owner kit path is `Test-SentriFace-Live.command` / `.cmd`.
5. Pick up the next action below.

## Exact state (28 December 2026, after the corrected kits)

| Item | Value |
|---|---|
| Repository | `suraj-singh12/sentriface-live`, public (owner's choice, unchanged) |
| Protected branches | `main` and `dev` = `14940d4`. `integration/standalone-live` = `ddc1248` (PR #10). Nothing merged since |
| PR stack, merge order | **#11** `feature/sl-a01b-prep-qualification-kit` `fa07f3a` (merge commit, D-L44) → **#14** `feature/sl-a01b-unattended-qualification` `8d996f8` → **#15** `fix/sl-a01b-readiness-audit` `80b5372` (readiness corrections D-L48, D-L50; the tested kit revision; based on #14) → **#16** `docs/sl-a01b-continuity-sl-a02-plan` (documentation; based on #15, which it contains by merge). **#13** `docs/agent-evidence-live` `eb071d8` (AGENTS.md only) is independent. After each merge, retarget the next PR to `integration/standalone-live`. If #11 is squashed, rebase #14 first (its own commits start at `18fff42`) |
| Tested kit revision | **`80b5372`** (`80b5372d078857d501a2202c9a7b5de61197b821`), hosted final-kit run 52237168123 PASS on Windows and macOS. #16 adds documents only. `daf4ed0` is superseded and kept |
| Delivered kits | Windows Complete `b65f1b83cb3b74aa6da5a8bd50bf5ab13b99bcaf478678b3eca222df9c35c5fd` (1,435,130 bytes). Mac Essential `1bb967c549d8002617d11011211ba36c94febed73870701773f95c03303698fd` (1,553,506 bytes). Both built by CI at `80b5372` |
| Durable kit copy | Private `sentriface-research-assets`, orphan branch `temp/sentriface-live/preservation-80b5372`, commit `40ab562`, `kits/80b5372/`, with the run's raw artifacts, logs, metadata, correction records, the agent prompts (`instructions/`) and `reproduce.sh`; read back by fresh clone. The earlier `temp/sentriface-live/preservation-daf4ed0` `b734bcb` holds `daf4ed0` and all earlier CI history. Do not delete either |
| Windows handoff record | `records/live-windows-ready.json`, private `sentriface-research-assets`, branch `handoff/agent-transfers`, schema 3: **READY** for `80b5372`, with the filled-in download line, one command, preflight, return procedure and the Mac kit under `mac`. Read it with `gh api "repos/suraj-singh12/sentriface-research-assets/contents/records/live-windows-ready.json?ref=handoff/agent-transfers" -H "Accept: application/vnd.github.raw"`. Update it only with the contents API and the current `sha` (never force). Never point it at an older kit |
| Kit and the readiness audit | The `80b5372` kits apply D-L48 and D-L50 themselves. Only ZIPs from earlier kits need the manual review rule ([SOP](SOP.md#owner-qualification-results)) |
| Public evidence | `evidence/sl-a01b-prep` `d5c662e`: `final-kit-r5/` (corrected kits, run 52237168123), `report-2026-12-28-corrected-kits/` (offline HTML report), `final-kit-r4/` (`daf4ed0`), `history-audit-2026-12-28/` (all milestones, runs and artifacts), `report-2026-12-28/` (offline HTML report), index `evidence/INDEX.md`. Other agents: `evidence/sl-a01b` `584508a` (physical Windows Quick, M3). `evidence/sl-a01a` `6509ec6`. Linux audit `evidence/live-linux-audit-20261227` `778a7e1` |
| Private evidence | `evidence/sentriface-live/sl-a01b`: `MANIFEST.md` to `MANIFEST-4.md` (what is preserved where). `MANIFEST-5.md` (corrected kits). Drafts 499808096 (kits at `9793bd8`, owner M3 ZIPs; read back) and 499828135 (Windows agent Quick). Empty drafts 499808114, 499808126, 499935943 (upload refused from the Kiro sandbox; cleanup needs owner approval). `INVENTORY.md` on `handoff/agent-transfers` lists the preservation branch |
| Release-asset uploads | Refused from the Kiro sandbox (`uploads.github.com` HTTP 401, rechecked 28 Dec 2026). Fallback: an orphan `temp/<project>/preservation-<revision>` branch (D-L49) |
| Edge | Read only, untouched. Checked 28 December 2026: `main` `8b85d71c`, `dev` `94a7eca0`, `integration/standalone-desktop` `ce7ba2bc`, `integration/phase2-recognition` `add18d70` |
| Scratch refs | `bench/sl-a01a-*` (five), `bench/sl-a01b-campaign*`, `bench/sl-a01b-finalkit*` (r1 to r5). Never merge them |

## What is done

SL-F01, SL-A01a and the whole pre-physical part of SL-A01b: the owner qualification kit, the unattended Windows Complete and Mac Essential runs, the hosted verification of the exact Windows agent procedure, the Linux audit fixes (L1, L2), the readiness audit (R1–R3 and the follow-ups R1b, R2b, R3b, on #15), the corrected kits at `80b5372` verified on hosted Windows and macOS and preserved, durable preservation of every expiring artifact, the historical evidence audit and the [SL-A02 integration plan](SL-A02-PLAN.md) (proposal only).

## What is not done

The physical Windows Complete run and its review; the remaining M3 and Windows physical questions in [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md#what-remains-physical-only-after-the-preparation); SL-A02 (not approved); physical cameras, ONVIF and USB; installers and signing. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Next action

| Responsible | Action | Acceptance criterion |
|---|---|---|
| Owner | Authorize merging #11 (merge commit), then #14, #15 and #16 in order; #13 at any point | PRs merged by an agent after authorization; post-merge CI green |
| Owner | Decide when the Windows agent starts Windows Complete (about 26 hours) | — |
| Codex on the Windows PC, when the owner decides | Paste `instructions/WINDOWS-CODEX-PROMPT.md` from the durable branch: it reads the record, downloads and verifies the kit and runs the one command in [CODEX-WINDOWS](../user-docs/qualification/CODEX-WINDOWS.md) | One `SentriFace-Live-Windows-Complete-….zip` that verifies, transferred through a private draft with a record |
| Engineering agent | Retrieve the ZIP from draft `temp-sentriface-live-80b5372-windows`, verify it, accept it onto `evidence/sl-a01b`, update #4 | Every Windows target PASS, FAIL or UNSUPPORTED, with GPU Video Decode telemetry |
| Owner, optional | Mac Essential on the M3 (about 20 minutes; `instructions/MAC-AGENT-PROMPT.md`) | ZIP received with a matching checksum |
| Owner | Decide whether to approve SL-A02 ([plan](SL-A02-PLAN.md), [spec](SL-A02-SPEC.md)) and D1–D3, D5, D11, D12, Q-1, Q-2 | Approval recorded on #5; Edge pins re-checked before starting |

## Rules to keep

No merges or promotion PRs to `dev` or `main`. No releases or tags. Synthetic streams only. Edge untouched. Secrets only on worker stdin. Bounded queues and closed frames. Owner results are not evidence until reviewed. Report every target as PASS, FAIL, PARTIAL, UNSUPPORTED, NOT TESTED or BLOCKED. Never call an expiring CI artifact archived.
