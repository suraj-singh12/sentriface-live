# SentriFace Live handoff

[Project state](PROJECT_STATE.md) · [Feasibility report SL-F01](../../SentriFace-Live-SL-F01-Feasibility-Report.md)

## What Live is

An independent Windows application, developed on macOS as well, that shows live video from local IP cameras (RTSP and ONVIF) and USB or capture devices on the same computer as SentriFace Edge. It records nothing and has no audio. It uses Edge's accounts and shows read-only profile summaries with a link to the full profile in Edge. It never identifies people automatically.

## Resume from this repository

1. Read [PROJECT_STATE.md](PROJECT_STATE.md), then SL-F01 sections 1, 6, 8, 9 and 12.
2. Reconcile with live GitHub state: this repository, and in Edge the `main` and `dev` heads, PR #240, PR #247, issue #99 and any new Edge issue for Live Link. Record exact revisions before work.
3. Confirm which owner decisions (D1 to D18) are answered. Do not reopen an answered decision without a recorded reason.
4. Check preserved evidence before collecting new measurements. Reuse valid results within their verified scope.

## Rules that do not change

| Rule | Why |
|---|---|
| Live never opens Edge's database, keys, cookies, page token or desktop proof | Edge custody and the excluded options in SL-F01 |
| No Edge process ever connects to the camera network | Edge's outbound block and socket guard stay exact |
| Only the camera worker touches the network, and only private ranges | Firewall design in SL-F01 §8.3 |
| No frame, audio, portrait or profile data is written to disk | Live viewing only |
| Locking hides video at once | Requirement R12 |
| Edge is the only account authority. Leases are bounded and memory only | SL-F01 §6 |
| Synthetic streams and records for experiments. No real photographs or biometric data | Assignment boundaries |
| One agent per assignment. Separate approval for each merge, promotion and release | Edge SOP, adopted |

## Where things will live (proposed)

| Area | Path |
|---|---|
| Electron host | `host/` (from Edge PR #240 `desktop/`, with provenance) |
| Renderer | `ui/` (React 19, Mantine 9.3, r4 tokens) |
| Camera worker | `worker/` (Rust) |
| Experiments | `experiments/sl-e0N/` with scripts, fixed seeds and sanitized JSON |
| Records | `docs/PROJECT_STATE.md`, `docs/HANDOFF.md`, `docs/DECISIONS.md` |

## Next action

**Owner:** review SL-F01 and decide G0. **Then:** SL-A01 media viability spike. **Acceptance criterion:** measured pass or fail for every SL-E02 and SL-E03 short-run threshold on Windows 11 iGPU and Apple M3 8 GB, with raw data, exact revisions and a G1 go or no-go recommendation.

## Before handoff

Record results, skipped checks, limitations, dependencies, the responsible person and the exact next action with its acceptance criterion in PROJECT_STATE.md. A task is not complete until its project records are current.
