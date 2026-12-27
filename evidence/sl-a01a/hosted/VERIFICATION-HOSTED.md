# SL-A01a hosted verification · 26 to 27 December 2026

Workflow `qualification` on `suraj-singh12/sentriface-live`. `test` = Rust and Node unit tests plus the real-window smoke test.

| Run | Event | Revision | Result |
|---|---|---|---|
| 51947603627 | PR #10 | `3daf806` | FAIL: Linux `chrome-sandbox` missing (Electron runtime not installed); Windows bench channel timeout. Fixed in `c8ccecf`, `9bd0b56` |
| 51948604271 | PR #10 | `c8ccecf` | FAIL: Linux smoke could not read the non-dumpable worker's environment; Windows timeout. Fixed in `9bd0b56` |
| 51949410817 | PR #10 | `9bd0b56` | PASS (macOS rerun once: runner not acquired) |
| 51957785689, 51964695257, 51965758911 | PR #10 | `bbfa57d`, `3f5b328`, `16fcb8a` | PASS on all three platforms |
| 51980272916 | PR #10 | `ef661ac` | Cancelled (superseded by the next push) |
| 51980598189 | PR #10 | `ec6ac32` | PASS on all three platforms |
| 51982221329 | PR #10 | `4eb12e2` | Windows and Linux PASS; macOS not acquired after two retries (capacity) |
| 51996315690 | PR #10 | `81deba5` | PASS (macOS on one retry) |
| 52006873277 | PR #10 | `ef4128b` | PASS on all three platforms |
| 52010545414 | PR #10 | `f13d4e2` | Windows and Linux PASS; macOS not acquired (capacity) |
| 52038142542 | PR #10 | `b5f7cbe` (final head) | **PASS on all three platforms** |
| 52038531030 | push `integration/standalone-live` | `ddc1248` (merge of PR #10) | **PASS on all three platforms** |

The smoke test on the final head includes the painter check: a run-time switch to WebGL uses WebGL wherever a fresh canvas can create a WebGL context (true on hosted Windows and macOS, false on Linux and in the container).
