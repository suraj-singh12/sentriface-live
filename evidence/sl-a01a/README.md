# SL-A01a evidence · 26 December 2026

**Hosted runner records (Windows, macOS, Linux) are in [hosted/](hosted/README.md), with the CI record in [hosted/VERIFICATION-HOSTED.md](hosted/VERIFICATION-HOSTED.md).** PR #10 merged into `integration/standalone-live` as `ddc12480874597267c0c52659523644136575e81` (feature head `b5f7cbe`). The local merge `52bfa8d` named below was never pushed and is superseded. The table below describes the container records.

Sanitized records for the SentriFace Live hosted synthetic media prototype. Append-only. Never merged into product branches.

| Item | Value |
|---|---|
| Integration merge | `52bfa8dd9360125b61d325f612c36ace813a05df` |
| Feature head | `d9eeca286f332091f878e241639ef9b27858c550` |
| Measured code | `runs/matrix`, `runs/engines` at `9e405cb`; `runs/faults` (engine core, first fault run, renderer runs) at `9e405cb` with the bench-accounting change later committed as `215ea1a`; `runs/faults2`, `runs/stability`, `runs/stability-idle-default` at `39f3e89`; `runs/final-smoke-disk` at `76d147a`; screenshots at `bf01b5b` |
| Environment | Linux x86-64 container (Amazon Linux 2023, Xeon 8488C, 8 vCPU, 30 GiB), no GPU, Xvfb, Chromium OS sandbox disabled (root-only container). Every record carries `environment` |
| Content | Synthetic test patterns only. No credentials, no non-loopback addresses, no personal data |

Files: `runs/*/` one JSON per scenario and console logs; `*.digest.txt` compact digests; `summary-all.json` aggregated medians; `screenshots/` actual application captures and `walkthrough.mp4` (silent); `feature.log` and `integration.log` final verification; `SentriFace-Live-SL-A01a-Engineering-Report.html` the offline report; `SHA256SUMS`.

`runs/stability-idle-default` is a valid record of the inactivity lock: with the default 5-minute limit the session auto-locked at minute 5 while four streams played and stopped the workers two minutes later. The endurance figures come from `runs/stability`, which disables the idle lock.

Reproduce: `node bench/run.mjs --suite <suite> --out DIR`, then `node bench/aggregate.mjs OUT.json DIR…` and `node bench/report.mjs --summary OUT.json --shots DIR --out report.html`.
