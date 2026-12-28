# Corrected kits after the readiness audit · revision 80b5372 · 28 December 2026

Kit revision **`80b5372`** (`80b5372d078857d501a2202c9a7b5de61197b821`) on branch `fix/sl-a01b-readiness-audit` (PR #15). These kits supersede final-kit-r4 (`daf4ed0`), which stays preserved and unchanged. They contain the corrected acceptance implementation (D-L48: R1–R3 and the follow-ups R1b, R2b, R3b found by an independent review). Corrections and tests: [CORRECTIONS.md](CORRECTIONS.md).

| Kit | Bytes | SHA-256 | Built |
|---|---|---|---|
| Windows Complete `SentriFace-Live-Qualification-Kit-Windows-x64.zip` | 1,435,130 | `b65f1b83cb3b74aa6da5a8bd50bf5ab13b99bcaf478678b3eca222df9c35c5fd` | CI run 52237168123, windows-latest |
| Mac Essential `SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip` | 1,553,506 | `1bb967c549d8002617d11011211ba36c94febed73870701773f95c03303698fd` | CI run 52237168123, macos-15 (attempt 2; attempt 1 not acquired) |

[kits/](kits/) has each kit's manifest and complete file list (155 files each: 149 identical to the git blobs at the revision, 6 generated). The macOS worker and probe are byte-identical to those of `d232bce`/`daf4ed0` (reproducible build); the Windows ones are rebuilt (MSVC is not byte-reproducible).

**Durable copy:** private `sentriface-research-assets`, branch `temp/sentriface-live/preservation-80b5372`, commit `40ab562`, with the raw CI artifacts, job logs, agent prompts and `reproduce.sh`; read back by a fresh clone. Handoff record: `records/live-windows-ready.json` (schema 3, READY).

## Hosted acceptance, run 52237168123: PASS on both platforms, no correction round

Outputs: [windows/](windows/) and [macos/](macos/); runner paths replaced by `<kit>`, `<runner-temp>`, `<runner-home>`; ZIPs unchanged (address scan and personal-detail check clean).

- **Windows** ([fixture/summary.txt](windows/fixture/summary.txt), [durable-download/summary.txt](windows/durable-download/summary.txt), [codex/summary.txt](windows/codex/summary.txt)):
  - setup through Windows PowerShell 5.1 with PowerShell 7's module path, PowerShell 7 and CMD; a damaged binary refused;
  - through `Run-Full-Qualification.cmd` with the fixture bench: stop; crash and resume; transient retry; measured FAIL not retried; lock → gate BLOCKED;
  - **fully successful synthetic run → PASS** (every stage PASS or PARTIAL alone, combined PASS, `m3-memory` NOT TESTED);
  - **R1** FAIL; **R1b** gate BLOCKED and 24-hour stage NOT TESTED, FAIL; **R2** H.265 Main 10 failure and an MJPEG scenario that never streamed, both FAIL; **low storage** stopped (quick INTERRUPTED), PARTIAL;
  - damaged results ZIP rejected; no address in any ZIP; 0 processes left;
  - the durable download line byte for byte in Windows PowerShell 5.1 and 7; the agent's one command under 5.1 (damaged kit refused, detached start, stop, verified); detached rehearsal through all 8 stages (106 files verified).
- **macOS** ([mac-fixture/summary.txt](macos/mac-fixture/summary.txt)): Mac Essential started in the background as the Mac agent starts it (PARTIAL by design), stop, crash and resume, damaged results ZIP rejected, damaged camera worker refused, 0 left; console tour and cancel; Quick; decoder observation; launcher rehearsal (47 files verified).

Hosted results are synthetic and check the procedure only; the rehearsals' FAILs are 4-vCPU software-decoding measurements, not evidence about any target computer.
