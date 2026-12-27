# Final non-physical pass · owner kit verification · 27 December 2026

Kit revision **9793bd8** (`9793bd812844b718a4589f3cbc4f7e7f35a7ef77`). PR #11 head is **fa07f3a**, which changes only `.github/workflows/qualification.yml`; the kit excludes `.github/`, so both kits contain exactly the tracked files of fa07f3a apart from the revision in `kit/manifest.json`.

Both kits were built in CI by the `final-kit` job, run [52084130821](https://github.com/suraj-singh12/sentriface-live/actions/runs/52084130821) (branch `bench/sl-a01b-finalkit-r2`, 08:52–08:58 UTC), on the runner that then tested them. This was the **single authorised hosted macOS attempt**. It was acquired. No retry was made.

| Kit | SHA-256 | Manifest |
|---|---|---|
| `SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip` | `2c017203892e4a2d62094bbcd5cf368758249b218a721195705719838b84d0b2` | [kits/](kits/) (camera worker `afe0402b…`, probe `2d6162de…`, ad-hoc signed) |
| `SentriFace-Live-Qualification-Kit-Windows-x64.zip` | `ff003c5d08640edad8c1abf6dffc6cc0aef5c97a8465e0cabc5a0e09e3a9ec80` | [kits/](kits/) |

## Hosted macOS (macos-15, Apple M1 (Virtual), 3 cores, 7 GB), from a fresh extraction

| Check | Result |
|---|---|
| Manifest revision equals the pushed revision | PASS |
| Setup without `sudo` or Homebrew (kit's own Node.js, npm, Electron, lab, checksum-verified) | PASS ("Setup complete") |
| Compatibility check | PASS ([check.txt](hosted-macos/check.txt)): memory NOTE (0.5 GB free); advertised decoders H.264 software only, H.265 hardware (not proof of use) |
| Console tour: 22 checks, including the camera lifecycle with Chromium's fake camera (off until Start, no microphone, lock releases, Start refused while locked, unlock does not restart, Escape, Stop and lock during activation) | PASS ([console-tour/](hosted-macos/console-tour/)) |
| Console cancellation: 5 checks | PASS ([console-cancel/](hosted-macos/console-cancel/)) |
| Quick qualification runs to a report and results ZIP | PASS (tooling). **Measured verdict FAIL** on this virtual machine, see below |
| Results ZIPs verified with `engine.mjs verify --zip` and free of runner user, host and paths | PASS ([sanitize.txt](hosted-macos/sanitize.txt)) |
| Clean-up: no owned process left over | PASS |
| macOS decoder observation (D-L32) | **NOT TESTED**: the CI step started the bench without the kit's worker path, so the hardware suite stopped before launching ([hardware/](hosted-macos/hardware/)). Fixed in fa07f3a (workflow only), not re-run. Decoder-related IOKit classes on this VM: `AppleVideoToolboxParavirtualizationDriver`, `AppleVideoToolboxParavirtualizationUserClient` ([macos-decoder-classes.txt](hosted-macos/macos-decoder-classes.txt)); a physical M3 is expected to show `AppleAVD*` instead |

### Quick verdict on hosted macOS: FAIL (virtual machine measurement, not hardware evidence)

| Configuration | Delivered | Interval p95 | Latency p95 |
|---|---|---|---|
| 1 × 720p25 | 25 fps | 56.9 ms | 82 ms |
| 2 × 720p25 | 25 fps | 53.5 ms | 73 ms |
| 1 × 1080p25 | 25.6 fps | 79.8 ms | 257 ms |
| 4 × 720p25 | 25.6 fps | 115.8 ms | 521 ms |
| 4 × 1080p25 | 10.7 fps (43%) | 364.1 ms | 1840 ms |

Lock worst 121.1 ms and shutdown 5153 ms failed in the 4 × 1080p25 scenario only. Where the frames were lost: the host dropped 44–47% of received frames for renderer backpressure (`hostDroppedBackpressure`), the workers dropped none, the renderer's own CPU was low (Live tree 15.7%) and the lab used 158.6% of the three cores. On the same runner class, the earlier kit self-tests at eb620a3 and 564086d delivered 99% at 4 × 1080p25 and passed lock and shutdown.

The renderer-path changes since 564086d only record diagnostics: the first frame's format and the reason for each unreadable stamp. A local regression check in the engineering container, run once with the rebuilt interface at 9793bd8 ([local-container/](local-container/)), gave the same figures as 6457d40: every scenario PASS, 4 × 1080p25 at 25 fps, latency p95 82 ms. The likely cause is variation in the hosted VM's paravirtualised graphics. It is **not confirmed**, and the run was not repeated, as the assignment requires. 4 × 1080p on macOS stays a question for the M3.

## Hosted Windows (windows-latest, AMD EPYC 9V74, 4 vCPU, 16 GB, no GPU)

Fresh extraction: manifest revision, setup, compatibility check, console tour (22) and cancel (5), quick qualification, report, results ZIP, sanitization clean, clean-up with 0 left over: all PASS. Quick verdict **FAIL** at 4 × 1080p25 (21.1 fps, 84%; latency p95 684 ms) on a runner without a GPU, as at 6457d40 (54%). This is a measurement result, not a tooling fault.

## Local engineering container at 9793bd8

65 Node and 16 Rust unit tests, smoke, console tour and cancel: all pass ([local-container/](local-container/)). Quick qualification gave PARTIAL with no failures. Results ZIP verification and a tampered copy are in [regressions/verify-zip.txt](regressions/verify-zip.txt).

## Reused evidence

Windows and Linux evidence from earlier passes is reused unchanged: [../final-kit/](../final-kit/), the campaign and the correction round under [../hosted/](../hosted/).
