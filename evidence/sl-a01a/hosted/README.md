# SL-A01a hosted evidence · 26 December 2026

Records from GitHub-hosted runners of `suraj-singh12/sentriface-live`, copied from the workflow artifacts (which expire after 30 days). Synthetic streams only. No credentials, no non-loopback addresses, no personal data. Runner checkout paths in error stacks are replaced by `<checkout>`. Every record carries `environment` (OS, CPU model, vCPU, memory, revision).

Runner types: `windows-latest` (Windows Server 2025, 4 vCPU, 16 GiB, Hyper-V video, no GPU), `macos-15` (Apple M1 virtual, 3 vCPU, 7 GiB), `ubuntu-24.04` (4 vCPU, no GPU). The CPU model behind a label varies between jobs: Windows ran on AMD EPYC 9V45 and 7763 and Intel Xeon 8573C; Linux on Intel Xeon 8573C and 6975P-C.

| Folder | Revision | Run | What it is |
|---|---|---|---|
| `16fcb8a-full-bench-run-51966286151/` | `16fcb8a` | [51966286151](https://github.com/suraj-singh12/sentriface-live/actions/runs/51966286151) | **Main hosted result.** Matrix, engine core, codecs, faults, painter (not valid, see below), 15-minute stability, Windows GPU telemetry, screenshots, showcase and walkthrough per platform. macOS ran on its third attempt (two "not acquired" capacity failures) |
| `4eb12e2-painter-run-51982218560/` | `4eb12e2` | [51982218560](https://github.com/suraj-singh12/sentriface-live/actions/runs/51982218560) | **Valid painter comparison** (Canvas 2D against WebGL, three runs each). Each record has `painterInUse`. macOS ran on its third attempt |
| `ef661ac-painter-not-switched-run-51980273330/` | `ef661ac` | [51980273330](https://github.com/suraj-singh12/sentriface-live/actions/runs/51980273330) | Kept as the record of the bench defect: every "WebGL" run used Canvas 2D because the bench requested the painter before the session started |
| `ec6ac32-endurance-run-51980594815/` | `ec6ac32` | [51980594815](https://github.com/suraj-singh12/sentriface-live/actions/runs/51980594815) | **60-minute stability, macOS and Linux (valid).** Windows: collect timed out at minute 39 and the job hit its time limit; `stability-4x1080p25-60min-windows-incomplete.json` is rebuilt from the job log (38 windows) |
| `81deba5-windows-endurance-locked-at-minute-41-run-51996313823/` | `81deba5` | [51996313823](https://github.com/suraj-singh12/sentriface-live/actions/runs/51996313823) | Windows 60-minute attempt. Windows 1 to 40 are valid (about 58 minutes of wall time). The fixed one-hour inactivity limit then locked the session as designed, so windows 41 to 60 measure a locked application and are not used. Minute 1 understates worker memory (fixed in `f13d4e2`) |
| `ef4128b-windows-endurance-collect-timeout-run-52006872962/` | `ef4128b` | [52006872962](https://github.com/suraj-singh12/sentriface-live/actions/runs/52006872962) | Windows attempt that stopped in its first window: awaiting the first PowerShell worker query exceeded the collect timeout (fixed in `f13d4e2`). The job reports success because the bench records suite errors and exits 0 |
| `f13d4e2-windows-endurance-run-52010544955/` | `f13d4e2` | [52010544955](https://github.com/suraj-singh12/sentriface-live/actions/runs/52010544955) | **Valid Windows 60-minute stability** (all 60 windows, EPYC 9V45 runner), plus the showcase captured afterwards |
| `earlier/` | `9bd0b56`, `bbfa57d`, `3f5b328`, `16fcb8a` | 51951351275, 51957783069, 51964693317, 51965757691 | Earlier hosted runs that found the defects fixed before `16fcb8a` (H.265 parameter sets, stall freezes, bench-induced Windows drops). JSON only. Superseded |

The PR CI runs (`test` job: unit tests and the real-window smoke test on all three platforms) are listed in [VERIFICATION-HOSTED.md](VERIFICATION-HOSTED.md).

Reading the figures: see `docs/PERFORMANCE.md` on `integration/standalone-live`. Aggregated medians are in each folder's `summary-final.json` or `summary-all.json` (`bench/aggregate.mjs`).
