# SL-A01b preparation verification

| Check | Where | Revision | Result |
|---|---|---|---|
| Rust unit tests (16) | container; PR CI on macOS, Windows, Linux | PR head | PASS |
| Node unit tests (40, including 11 kit tests and 3 MJPEG fixture tests) | container; PR CI | PR head | PASS (Windows failed once on a sanitizer test path assumption; fixed at `a2e155f`) |
| Real-window smoke test (with the camera-list regression check) | container; PR CI | PR head | PASS. The regression check fails on the previous code |
| Console end-to-end, tour (fake camera) | container; PR CI on all three platforms | `a2e155f`+ | PASS, including graphics details on Windows after the probe fix |
| Console end-to-end, cancel | container | `6335b30`+ | PASS: run stopped, partial report produced |
| Kit unit paths: finalize, interrupted run, missing worker, failing step, second instance | container; PR CI | PR head | PASS |
| Fresh-folder kit setup (Linux path) | container | working tree and final ZIP `3dacaa1` | PASS (setup about 35 s with warm caches; final ZIP quick run PASS) |
| Kit self-test from an extracted ZIP, macOS | hosted, run 52052395167 and 52054844947 | `eb620a3`, `564086d` | PASS: setup, check, quick, report, ZIP (quick verdict FAIL on 4 × 1080p smoothness, a measurement result) |
| Kit self-test from an extracted ZIP, Windows | hosted | `eb620a3` FAIL (lab extraction path length); `564086d` PASS | PASS after fix (quick verdict FAIL on 4 × 1080p delivery and latency, a measurement result) |
| Report rendering at 1440 and 390 px | container (Electron) | PR head | PASS: no page overflow, all images loaded; tables become cards on narrow screens |
| Results ZIP sanitization on hosted runs | hosted ZIPs | `564086d` | PASS: no runner user names or paths |
| Windows 60-minute stability | hosted, `campaign-endurance` | `eb620a3` | Completed: playback PASS; memory finding in PERFORMANCE |
