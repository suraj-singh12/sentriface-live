# Final correction pass · owner kit verification · 27 December 2026

Revision **6457d40** (PR #11 head). Owner kits built from it; each kit's `kit/manifest.json` records that revision.

| Item | Result |
|---|---|
| Windows kit | Built in CI at 6457d40 (`final-kit` job, run 52075527592, windows-latest, Xeon 8573C). From a fresh extraction: manifest revision checked, setup without administrator rights, compatibility check, console tour (22 checks, including the camera lifecycle with a fake camera) and cancellation (5 checks), quick qualification, report and results ZIP, clean-up with 0 processes left over, results ZIPs free of runner user, host and paths. Quick verdict **FAIL**: 4 × 1080p25 delivered 13.7 fps on this 4-vCPU runner without a GPU (a measurement result, not a tooling fault) |
| macOS kit | Hosted macOS jobs (final-kit and PR CI) were **not acquired** (runner capacity); no retry, per the assignment. Kit built locally at 6457d40 with the macOS camera worker and probe built and ad-hoc signed in CI run 52054844947 at 564086d; `worker/` is identical (tree e629d73) between 564086d and 6457d40. Those binaries ran on hosted macOS in the 564086d kit self-test |
| Kit contents | Every source file in both ZIPs matches the git blob at 6457d40 (Windows: CRLF line endings from the runner's checkout); only the manifest, quick start, READ-ME and binaries are generated |
| Local (Linux container) | Kit built at 6457d40, extracted fresh: setup, check, console tour and cancel, quick qualification (verdict PARTIAL: incomplete mandatory evidence, no fails), clean-up 0 left over, exports free of local paths and host name |
| Regressions | Camera race reproduced on 3dacaa1 and fixed; four new verdict tests fail on the old acceptance code |

**Not verified on macOS at 6457d40**: kit setup, compatibility check, console (including the new camera lifecycle under macOS's permission prompt) and quick qualification; PR CI macOS unit, smoke and console tests. The macOS-specific parts of the changes are the camera prompt path in `qualify/console/main.cjs` (unchanged logic, now gated) and none in the worker. The owner's first M3 run covers these.
