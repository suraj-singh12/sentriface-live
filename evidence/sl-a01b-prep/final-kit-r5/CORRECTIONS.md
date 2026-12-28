# Readiness corrections and their verification · 28 December 2026

Branch `fix/sl-a01b-readiness-audit` (PR #15). Base: PR #14 head `8d996f8`. Tested kit revision: **`80b5372`** (`80b5372d078857d501a2202c9a7b5de61197b821`).

| Commit | Change | Regression tests (each fails on the code before it) |
|---|---|---|
| `c9301ee` | R1 retried steps judged with the first attempt; R2 H.265 per variant, MJPEG scenarios that never streamed; R3 run verdict from the combined evaluation | `a retried step never hides a measured failure…`, `H.265 and MJPEG: one good result never passes…`, `the run's verdict follows the consolidated evaluation…` |
| `1073838` | R2b: a hardware-only run that did not stream; MJPEG planned scenario without a record. Fixture bench: a fully successful synthetic run, Main 10 and MJPEG failure modes | `hardware-only runs and MJPEG scenarios…`, `fully successful synthetic evidence reaches PASS…`, `packaged R2 cases…` |
| `ec843c3` | From the independent review (`independent-review-2026-12-28.md`): the endurance gate and the safety check use the judged stage after a retry (R1b); a cancelled first attempt is never retried and keeps the storage stop (R1b); a stage interrupted on resume is judged on its last attempt only (R3b); planned hardware-only runs without a record cannot pass (R2b) | `after a retry the endurance gate still sees a crash…`, `a first attempt stopped by low storage…`, `a stage interrupted twice…`, `a planned hardware-only run without any record…` |
| `80b5372` | Final-kit job: packaged PASS, R1, R1b, R2 and low-storage cases (Windows); Mac Essential background start, stop, crash and resume, damaged input (macOS); the durable download line byte for byte in Windows PowerShell 5.1 and 7. Agent instructions | Hosted run 52237168123 |

Local, at `80b5372`: 105/105 unit tests, real-window smoke test, console tour (Linux engineering container). Qualification targets and limits unchanged (D-L30, D-L46, D-L48).

## Hosted final-kit run 52237168123 (no correction round)

| Platform | Attempt | Result |
|---|---|---|
| Windows (windows-latest) | 1 | **PASS**, every step |
| macOS (macos-15) | 1 | not acquired (runner capacity); no step ran |
| macOS (macos-15) | 2 (the one authorised acquisition retry) | **PASS**, every step |

Windows packaged cases, through `Run-Full-Qualification.cmd` with the fixture bench (`verify/fixture/summary.txt` in the Windows verify artifact):

- stop from another window, crash and resume, transient retry, measured FAIL not retried, lock interruption gating the 24-hour stage, damaged results ZIP rejected, no address in any ZIP, 0 processes left;
- **pass**: every stage PASS or PARTIAL alone, verdict **PASS**, combined PASS, `m3-memory` NOT TESTED (not an M3);
- **r1**: full retried, full FAIL, verdict FAIL;
- **r1b**: full FAIL after a retry, gate BLOCKED, 24-hour stage not run (NOT TESTED), verdict FAIL;
- **r2-h265** and **r2-mjpeg**: full FAIL, the check FAIL, verdict FAIL;
- **storage**: stopped in the quick stage (INTERRUPTED, storage low), later stages not run, verdict PARTIAL;
- every consolidated ZIP verified.

Also on Windows: setup through Windows PowerShell 5.1 with PowerShell 7's module path, PowerShell 7 and CMD; damaged binary refused; the durable download line fetched two binary files byte for byte under 5.1 and 7; the Windows agent's exact command from the downloaded artifact under 5.1 (damaged kit refused, detached start, stop, ZIP verified, 0 left); detached rehearsal with the real bench through all 8 stages (106 files verified); sanitization clean.

macOS (`verify/mac-fixture/summary.txt`): complete Mac Essential run started in the background as the Mac agent starts it (verdict PARTIAL by design), stop, crash and resume, damaged results ZIP rejected, damaged camera worker refused by setup, 0 left; console tour and cancellation; Quick; decoder observation; rehearsal through the launcher (47 files verified); sanitization clean.

Hosted figures are synthetic and prove the procedure only. Nothing here measures physical performance.
