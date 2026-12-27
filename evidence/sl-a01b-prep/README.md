# SL-A01b preparation evidence · 27 December 2026

Pre-physical engineering and the owner qualification kit (issue #12, PR #11). Append-only; never merged into product branches. Synthetic streams only; no credentials, personal data or non-loopback addresses. Runner checkout paths are replaced by `<checkout>`, the kit folder by `<kit>`.

| Folder | Revision | Contents |
|---|---|---|
| `hosted/eb620a3-campaign-run-52052395167/` | `eb620a3` | Targeted campaign on macOS 15 (virtual M1) and Windows Server 2025 (EPYC 7763): pacing, substream, replay, codecs and MJPEG, hardware-only decoding, resilience; macOS kit self-test results ZIP; kit checksums; `windows-endurance-60min/` (EPYC 9V45) |
| `hosted/564086d-correction-round-run-52054844947/` | `564086d` | Correction round: kit self-test on both platforms (results ZIPs from freshly extracted kits) and resilience with the camera-list fix and the minimise trace |
| `container/` | various, see records | Container comparisons (pacing, substream, replay, live capacity), early and post-fix resilience, six-minute stability, worker soak, stamp check, fresh-folder kit setup log, final kit ZIP test |
| `console/` | `6335b30`+ | Console end-to-end screenshots and checks (container tour and cancel; PR CI on macOS, Windows, Linux), silent slideshow walkthrough |
| `app-screenshots/` | final head | SentriFace Live showcase screenshots and walkthrough (synthetic) |
| `example-owner-report/` | `564086d` | Report from the hosted macOS kit self-test, and renders of a container report at 1440 and 390 px |
| `kits/` | `3dacaa1` | Delivered kit ZIP checksums and manifests (the ZIPs themselves are in the delivery folder, not in history) |

The correction round counts against the two allowed: the first was spent on a workflow-file error at `58a93e2` that prevented any job from starting.

Reading: `docs/PERFORMANCE.md#sl-a01b-preparation--27-december-2026`, `docs/KNOWN_LIMITATIONS.md`, `docs/EXPERIMENTS.md` on the PR branch.
