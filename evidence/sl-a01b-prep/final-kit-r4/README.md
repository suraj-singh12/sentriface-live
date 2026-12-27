# Final kits after the Linux audit fixes · revision daf4ed0 · 27 December 2026

Kit revision **`daf4ed0`** (`daf4ed08a3e9410e876f1b81e81ff6b1c5a25b5c`) on branch `feature/sl-a01b-unattended-qualification` (PR #14). These kits supersede final-kit-r3 (`279561e`). The kits contain no `.github/` files, so later documentation-only commits do not change them.

| Kit | SHA-256 | Built | Manifest |
|---|---|---|---|
| `SentriFace-Live-Qualification-Kit-Windows-x64.zip` (Windows Complete) | `74b33bfc5705e1816e4cca0943afabcc22fd16dab618fd2ca8665f967f1580d6` | CI, final-kit run 52156719991, windows-latest. Artifact 17994413213 `final-kit-windows-latest-daf4ed08a3e9410e876f1b81e81ff6b1c5a25b5c`, kept until 2027-01-26T19:05:07Z | [kits/](kits/) (camera worker `aa346bda…`, probe `11a98bfa…`) |
| `SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip` (Mac Essential) | `a8d9837a60fd8518e220a2cf80c0731a6067b1f07ba2cc96677d4aec269361b8` | Locally at `daf4ed0` with the macOS worker and probe that CI built and ad-hoc signed in run 52143085481 (`worker/` tree `e629d73` is identical) | [kits/](kits/) (camera worker `afe0402b…`, probe `2d6162de…`) |

Every one of the 148 source files in the Windows kit matches its git blob at `daf4ed0` once CRLF line endings (from the runner's checkout) are normalised. The 6 generated files are the manifest, the quick start, the read-me, the two binaries and their checksum list. The Windows binaries were rebuilt by CI at this revision; their hashes differ from r3 although `worker/` is unchanged, because the MSVC build is not byte-reproducible.

## What changed since r3

- **L1 (audit):** every export replaces non-loopback IPv6 addresses (full, compressed, bracketed, scoped, IPv4-mapped), D-L45.
- **L2 (audit) and equivalents:** acceptance distinguishes a missing measurement (NOT TESTED), partial coverage (PARTIAL), a measured failure (FAIL), an observed interruption (BLOCKED) and an unsupported codec (UNSUPPORTED, only when the run's own decoder probe refused it), D-L46.
- **Final review:** locks survive PID reuse after a restart (boot or process start time), the Windows telemetry helpers stop with their parent and are cleaned up, laboratory events are bounded, a minute without a tile report counts as 0 fps, D-L47.

## Targeted Windows verification, run 52156719991: PASS (19:03–19:38 UTC, no correction round needed)

All outputs: [run-52156719991-pass/](run-52156719991-pass/). Runner paths in text files are replaced by `<kit>` and `<runner-home>`; ZIPs are unchanged and were scanned for addresses (`sanitize.txt`: clean).

- **Fresh extraction:** manifest revision checked, setup, compatibility check ([check.txt](run-52156719991-pass/check.txt)), console tour and cancel, quick test.
- **Launch paths ([windows-launch-paths.txt](run-52156719991-pass/windows-launch-paths.txt)):** Windows PowerShell 5.1 with PowerShell 7's module path inherited through `cmd` (fresh Node.js download, checksum and extraction under 5.1), PowerShell 7, and direct CMD (`--status`, `--plan`). A damaged camera worker stopped setup (exit 1).
- **Accelerated fixtures through the launcher ([fixture/summary.txt](run-52156719991-pass/fixture/summary.txt)):**
  - stop: status stopped, full INTERRUPTED, later stages not run, ZIP verified;
  - crash and resume: 1 resume, quick ran once, full ran twice, the 24-hour stage completed, ZIP verified;
  - failure: a transient quick failure retried once; the measured full FAIL was not retried; verdict FAIL; ZIP verified;
  - interruption: a screen lock in the one-hour stage made the gate BLOCKED and the 24-hour stage did not run; verdict PARTIAL; ZIP verified;
  - a damaged results ZIP was rejected (exit 1);
  - no IPv4 or IPv6 address in any consolidated ZIP; 0 processes left over.
- **The Windows agent's exact steps ([codex/](run-52156719991-pass/codex/)):** the artifact of this run was downloaded with `gh run download` into `C:\SentriFace-Kit`, the checksum compared, and the command block of `CODEX-WINDOWS.md` (extracted from the document itself, [command.txt](run-52156719991-pass/codex/command.txt)) run under Windows PowerShell 5.1. A damaged kit ZIP was refused before extraction. The run started detached, reached stage 3 (check PASS, integrity PASS), was stopped with `--stop`, reported "stopped" and its ZIP verified. 0 processes left over.
- **Detached rehearsal with the real bench:** all 8 stages ran (check PASS, integrity PASS, quick FAIL, full FAIL, hour PARTIAL, gate PASS, day PARTIAL, final PASS); 106 files verified. The FAILs are measurements on a 4-vCPU runner with software decoding (the hosted Quick measured 4 × 1080p25 at an interval p95 of 93.4 ms against 60 ms), not evidence about the target PCs.

The new coverage rules are visible in the hosted Quick: steps that a Quick does not plan are NOT TESTED, and "uninterrupted" names the monitor that covered it.

## macOS

Mac Essential through the launcher passed on hosted macOS at `d232bce` (run 52143085481). The macOS kit at `daf4ed0` has not itself been run on macOS; its shared code is covered by the macOS unit tests in PR CI at `daf4ed0` (run 52156721467).
