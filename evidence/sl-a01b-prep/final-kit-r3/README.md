# Final kits with unattended qualification · revision 279561e · 27 December 2026

Kit revision **`279561e`** (`279561e4261f48a86a5da748a4e0eabd65a3112f`) on branch `feature/sl-a01b-unattended-qualification` (PR #14). The kits contain no `.github/` files, so later documentation-only commits do not change them.

| Kit | SHA-256 | Built | Manifest |
|---|---|---|---|
| `SentriFace-Live-Qualification-Kit-Windows-x64.zip` (Windows Complete) | `ccc43648483dd3d9bb00882e8ef081765c62de970f80a9c8f4cd440fb404f3d9` | CI, final-kit run 52147990276, windows-latest | [kits/](kits/) (camera worker `fd015a45…`, probe `4093e4ef…`) |
| `SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip` (Mac Essential) | `f4116e7a72ac839e8a970411dbe95df0d1a21b526aaf6457eecb9bb822257a36` | Locally at `279561e` with the macOS worker and probe that CI built and ad-hoc signed in run 52143085481 (`worker/` tree `e629d73` is identical) | [kits/](kits/) (camera worker `afe0402b…`, probe `2d6162de…`) |

Every source file in both kits matches its git blob at `279561e`. The Windows kit has CRLF line endings, as produced by the runner's checkout. The only generated files are the manifest, the quick start, the read-me and the binaries.

## The Windows failure and its fix (D-L42)

- **Cause (reproduced, [windows-powershell-cause.txt](run-52147990276-pass/windows-powershell-cause.txt)):** when Windows PowerShell 5.1 is started through `cmd` from PowerShell 7, it inherits PowerShell 7's module path, and `Get-FileHash` is **not found**. Started directly by PowerShell 7, or through `cmd` after the module path is cleared, it is found. PowerShell 7 adjusts the path only when it starts `powershell.exe` itself, which is why the earlier hosted steps and a double-click worked.
- **Fix:** SHA-256 and ZIP extraction now use .NET directly. Windows PowerShell keeps only its own module folders, and every launcher clears `PSModulePath`. All checksum checks remain.

## Targeted Windows verification, run 52147990276: PASS (17:52–18:21 UTC)

- **Fresh extraction:** manifest revision checked, setup, compatibility check, console tour and cancel, quick test.
- **Launch paths ([windows-launch-paths.txt](run-52147990276-pass/windows-launch-paths.txt)):**
  - Windows PowerShell 5.1 with PowerShell 7's module path inherited through `cmd`: OK. Node.js was deleted beforehand, so the download, its checksum and the extraction all ran under 5.1.
  - PowerShell 7: OK.
  - A damaged probe binary still stopped setup (exit 1).
- **Direct CMD launch:** `Run-Full-Qualification.cmd --status` and `--plan` from a `cmd` shell: OK ([cmd-status](run-52147990276-pass/cmd-status.txt), [cmd-plan](run-52147990276-pass/cmd-plan.txt)).
- **Compressed-duration unattended runs** through the launcher, using the fixture bench ([fixture/](run-52147990276-pass/fixture/)):
  - **Stop:** `--stop` from another window during stage 4. Status was stopped, the full stage was INTERRUPTED, later stages were not run, and the ZIP verified.
  - **Crash and resume:** the process tree was killed during stage 4, and `--status` reported the interruption. The same command then continued: 1 resume, quick ran once, full ran twice (the interrupted session was kept), the 24-hour stage completed, and the ZIP verified.
  - **Clean-up:** 0 processes left over.
  - Both consolidated ZIPs verified, with 30 and 80 files.
- **The exact Codex command,** with the real bench shortened by `--rehearsal`:
  - `Run-Full-Qualification.cmd --yes --detach --rehearsal` returned at once ("Started in its own window") and the run carried on through Windows Explorer.
  - All 8 stages ran: check PASS, integrity PASS, quick FAIL, full FAIL, hour PARTIAL, gate PASS, day PARTIAL, final PASS. The FAILs are measurements on a 4-vCPU runner without a GPU, not evidence.
  - The consolidated ZIP verified (106 files) and the sanitization check was clean.

## Failures preserved

| Run | Revision | What failed | Fixed in |
|---|---|---|---|
| 52143085481 (windows) | `d232bce` | Launcher under PowerShell 7: `Get-FileHash` not recognized ([../unattended/](../unattended/README.md)) | `0f69457` |
| 52145867290 ([run-52145867290-fail/](run-52145867290-fail/)) | `0f69457` | The verification step itself: the expected checksum failure left `$LASTEXITCODE` at 1. Every check inside the step passed | `adfb8e2` (workflow only; correction round 1) |
| 52146806826 ([run-52146806826-fail/](run-52146806826-fail/)) | `adfb8e2` | **Product defect:** the Windows Complete integrity stage looked for `sentriface-live-camera.exe.exe`, which would have stopped every Windows run | `279561e` (correction round 2) |

macOS: Mac Essential through the launcher passed on hosted macOS at `d232bce` (run 52143085481, [../unattended/hosted-d232bce/macos/](../unattended/hosted-d232bce/macos/)). Between `d232bce` and `279561e` the macOS code paths did not change. The changes were Windows-only branches, the `.exe` name rule and an export, and they are covered by the Linux and macOS unit tests (PR CI at `0f69457`, all three platforms passed). The macOS kit at `279561e` has not itself been run on macOS.
