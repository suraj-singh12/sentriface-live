# SentriFace Live project state

[Handoff](HANDOFF.md) · [Roadmap](ROADMAP.md) · [Decisions](DECISIONS.md) · [Performance](PERFORMANCE.md) · [Known limitations](KNOWN_LIMITATIONS.md) · [Operating procedure](SOP.md)

This is the live tracker. It follows the [Live Project Tracker Standard](SOP.md#live-project-tracker-standard-adopted-from-sentriface-edge). Add new dated entries above older ones and keep the older ones.

## Live tracker · 28 December 2026 · corrected kits at 80b5372 built, verified and preserved

**Verdict.** The corrected Windows Complete and Mac Essential kits at `80b5372` (PR #15) passed the hosted final-kit verification on both platforms without a correction round, are preserved privately and read back, and the Windows handoff record is READY for them. The fully successful synthetic run now reaches PASS on the packaged Windows kit. No physical test was run.

**Ledger**
- **Independent review of R1–R3** (clean-context reviewer): the fixes met their definitions; four related defects were found, reproduced and fixed (D-L50): R1b gate and safety check after a retry, R1b cancelled first attempt, R3b stage interrupted on resume, R2b planned or non-streaming hardware-only runs. Also R2b for planned MJPEG scenarios. Each has a test that fails on the earlier code. 105/105 unit tests, smoke test, console tour.
- **Hosted final-kit run 52237168123** (`bench/sl-a01b-finalkit-r6-corrected`): Windows PASS (attempt 1); macOS not acquired on attempt 1, PASS on the one authorised acquisition retry.
  - Windows packaged cases: fully successful synthetic run **PASS**; R1 FAIL; R1b gate BLOCKED, 24-hour stage NOT TESTED, FAIL; R2 H.265 Main 10 and MJPEG FAIL; lock → gate BLOCKED, PARTIAL; low storage stopped, quick INTERRUPTED; stop, crash and resume; damaged kit, binary and results ZIP refused; 0 processes left; no address in any ZIP.
  - The durable download line ran byte for byte in Windows PowerShell 5.1 and 7; the one command ran under 5.1 from the downloaded artifact; detached rehearsal through all 8 stages.
  - macOS: Mac Essential started in the background as the Mac agent will (PARTIAL by design), stop, crash and resume, damaged ZIP and worker refused; console tour, Quick, decoder observation, launcher rehearsal.
- **Kits:** Windows Complete `b65f1b83cb3b74aa6da5a8bd50bf5ab13b99bcaf478678b3eca222df9c35c5fd` (1,435,130 bytes); Mac Essential `1bb967c549d8002617d11011211ba36c94febed73870701773f95c03303698fd` (1,553,506 bytes). 155 files each: 149 identical to the source at `80b5372`, 6 generated. The macOS binaries rebuilt byte for byte (same as `d232bce`).
- **Preservation:** private `temp/sentriface-live/preservation-80b5372` `40ab562` (kits, raw artifacts, logs, metadata, correction records, prompts, `reproduce.sh`); a fresh clone passed `reproduce.sh`. `INVENTORY.md` `665caf7`, `MANIFEST-5.md` `0f131c3`, handoff record schema 3 `5c17e1e` (read back identical). Public: `evidence/sl-a01b-prep/final-kit-r5/` `f35cc2f`; updated offline report `report-2026-12-28-corrected-kits/` `d5c662e`. `daf4ed0` and its preservation branch unchanged.
- **Documentation after the tested revision:** #16 changes documents only. PR #15's head is the tested revision `80b5372`.

**Integration.** #11 (merge commit) → #14 → #15 → #16; #13 independent. #15 and #16 are based on the previous branch; retarget each to `integration/standalone-live` after the merge before it.

**Next**
- Owner: authorise the merges; decide when the Windows agent runs Windows Complete (prompt on the durable branch, `instructions/WINDOWS-CODEX-PROMPT.md`); optionally Mac Essential on the M3.
- Engineering agent: retrieve the returned ZIP from its draft, verify it, accept it onto `evidence/sl-a01b`, update #4.

## Live tracker · 28 December 2026 · preservation, history audit, readiness audit, SL-A02 plan

**Verdict.** Every expiring artifact is now preserved durably and read back; the Windows handoff record stays READY with a durable download. The historical audit found no broken evidence. The readiness audit found three qualification-tool defects that affect classification (R1–R3); they are fixed on PR #15 with regression tests, and the delivered kit is kept, with a review rule for its results. SL-A02 now has an integration plan (proposal). No physical test was run.

**Ledger**
- **Preservation (D-L49).** Release-asset upload is still refused from this sandbox (HTTP 401; draft 499935943 empty). On the owner's instruction, the I20 precedent was followed: private orphan branch `temp/sentriface-live/preservation-daf4ed0`, commit `b734bcb`, 186 MB, 330 files.
  - Kits: Windows Complete `daf4ed0` `74b33bfc…80d6`, Mac Essential `daf4ed0` `a8d9837a…61b8`, Mac Essential `279561e` `f4116e7a…7a36`.
  - 74 of 76 CI artifacts, unchanged, each matching GitHub's server digest; the other 2 are the `9793bd8` kit wrappers, whose kits are in draft 499808096 (read back here, `ff003c5d…`, `2c017203…`).
  - 134 job logs and metadata of all 52 `qualification` runs; the workspace-only deliverables tar (`e0dfe3e7…`) and the download files found nowhere else.
  - Fresh clone: `sha256sum -c` 330 OK, every ZIP passes `unzip -t`; both kits read back through the contents API.
  - Recorded in private `INVENTORY.md` (`3b801e6`), `MANIFEST-4.md` (`f858909`) and `records/live-windows-ready.json` schema 2 (`038a67d`, read back identical).
- **History audit** (`evidence/sl-a01b-prep/history-audit-2026-12-28/`): 6 checksum lists pass on every evidence branch; 757 links resolve; 52 runs classified (28 success, 16 failure, 8 cancelled; 3 fixed product defects); 4 folders without checksums now covered by a supplement. PR #11's head `fa07f3a` never had macOS PR CI (runner not acquired); it changed the workflow only after `9793bd8`, which passed on all three platforms.
- **Readiness audit (D-L48, PR #15, local tests only).** R1: a retried step replaced the stage verdict (a measured FAIL read PARTIAL). R2: H.265 passed when Main decoded and Main 10 failed; an MJPEG scenario that never streamed was ignored. R3: the unattended run could never report PASS. Also reviewed, no defect: sleep gaps, restart and resume, locks, clean-up, decoder attribution, low storage, the launcher. 98/98 unit tests, console tour.
- **Kit decision.** The `daf4ed0` kit is not rebuilt: its headline can never read PASS (R3), so no defect can produce a false headline PASS; the reviewer applies D-L48 by hand (SOP). A rebuild needs #15 merged and an approved hosted run.
- **SL-A02 plan** (`docs/SL-A02-PLAN.md`, proposal): minimum read-only integration, Edge account authority, authorisation, locking, profile summary and Open in Edge, continuity without Edge, containment and performance, prototypes P1–P6, physical dependencies, Edge changes for G3. Edge checked read-only; pins unchanged. Issue #5 quotes only the ≤ 15% co-residence target; the ≤ 10% Live Link target also applies.
- **Documentation after the tested revision:** #16 and later commits change documents only, including `CODEX-WINDOWS.md`; the kit's own copy is the `daf4ed0` text, and the handoff record supersedes its expiry rule.

**Integration.** #11 (merge commit) → #14 → #15 → #16; #13 independent. Each later PR is based on the previous branch and is retargeted to `integration/standalone-live` after the merge before it.

**Next**
- Owner: authorise the merges; decide when Windows Complete runs; decide on SL-A02.
- Engineering agent: review the returned Windows ZIP with D-L48.

## Live tracker · 27 December 2026 · final pre-physical pass: audit L1 and L2 fixed, Windows kit READY

**Verdict.** Pre-physical engineering is finished. The Windows Complete kit at `daf4ed0` passed the hosted final-kit verification on the first attempt, including the Windows agent's exact download and command. The handoff record `records/live-windows-ready.json` (private `sentriface-research-assets`, branch `handoff/agent-transfers`) is **READY** and read back byte-identical. The physical run is not started; that is the owner's decision.

**Ledger**
- Independent Linux audit ([register](https://github.com/suraj-singh12/sentriface-live/blob/778a7e162f04046bdb5c6a73c5c33f1914044f84/audit/2026-12-27-linux/defect-register.md)):
  - L1: non-loopback IPv6 replaced in every export (D-L45);
  - L2 and every equivalent check: a check passes only on measured evidence; missing, partial, unsupported, interrupted and failed are separate states (D-L46).
- Final review across #11 and #14 found and fixed: locks defeated by PID reuse after a restart, the telemetry sampler outliving a crashed engine, unbounded laboratory events, a minute without tiles counted as video, the sleep banner (D-L47). Deterministic regression tests for each; 94/94 unit tests, smoke, console tour and cancel, Rust tests.
- Hosted final-kit run 52156719991 (Windows only, `bench/sl-a01b-finalkit-r5-winonly`): **PASS**, no correction round used.
  - Fresh extraction; setup through Windows PowerShell 5.1 (inherited PowerShell 7 module path), PowerShell 7 and CMD; damaged binary refused.
  - Accelerated fixtures through the launcher: stop, crash and resume, transient failure retried once, measured FAIL not retried, lock interruption gating the 24-hour stage, damaged results ZIP rejected, no address in any ZIP, 0 processes left over.
  - The Windows agent's steps: `gh run download` of the run's own artifact into `C:\SentriFace-Kit`, the command taken from `CODEX-WINDOWS.md` under Windows PowerShell 5.1, damaged kit refused, detached start, `--stop`, ZIP verified.
  - Detached rehearsal with the real bench: 8 stages, 106 files verified.
- Kits at `daf4ed0`: Windows Complete `74b33bfc…80d6` (artifact 17994413213, until 26 Jan 2027); Mac Essential `a8d9837a…61b8`, built locally with the CI macOS binaries (`worker/` tree `e629d73` unchanged). The 148 source files in the Windows kit match `daf4ed0`.
- PR CI at `daf4ed0` (run 52156721467): Windows, Ubuntu and macOS passed (macOS re-run once after the runner was not acquired).
- Evidence: `evidence/sl-a01b-prep/final-kit-r4/` at `469830d`, read back (78 files).
- Not preserved permanently: the kit bytes. A private draft (499935943) was created, but the asset upload was refused from this sandbox (`uploads.github.com` HTTP 401). The record says so and becomes BLOCKED when the artifact expires.

**Documentation after the tested revision.** Commits after `daf4ed0` on #14 change documentation only (`docs/`, `CHANGELOG.md`). The delivered kit is the tested artifact and does not change.

**Integration (D-L44).** Unchanged: merge #11 (`fa07f3a`) with a merge commit, then #14. #13 (docs, `AGENTS.md`) is independent and may go before or after.

**Next**
- Owner: decide when the Windows agent starts the run; it then follows the record alone (about 26 hours, one ZIP).
- Owner: authorise #11, then #14; #13 separately.
- Engineering agent: verify the returned ZIP and accept it onto `evidence/sl-a01b`.

## Live tracker · 27 December 2026 · Windows launcher fixed, final kits delivered

**Verdict.** The unattended qualification is finished and verified on a hosted Windows runner. The next step needs the Windows PC. Windows Complete and Mac Essential kits are delivered at `279561e`.

**Ledger**
- PR [#14](https://github.com/suraj-singh12/sentriface-live/pull/14), head after this entry; kits at `279561e`. Not merged.
- Windows fix (D-L42). Cause reproduced on the runner: Windows PowerShell 5.1 started through `cmd` from PowerShell 7 inherits PowerShell 7's module path and cannot find `Get-FileHash`. Fix: SHA-256 and unzip with .NET, Windows PowerShell's own module folders. All checksum checks kept.
- Targeted run final-kit 52147990276 (Windows only): **PASS**.
  - Setup worked through Windows PowerShell 5.1 with the inherited path, PowerShell 7 and CMD; a damaged binary was refused.
  - Compressed-duration campaigns through the launcher passed: stop, crash and resume, clean-up, consolidated ZIP verification.
  - The detached Codex command with the real bench (rehearsal) passed: 8 stages, ZIP verified.
- Defects found along the way, all fixed:
  - the verification step's own exit code (run 52145867290);
  - **product:** the Windows integrity stage looked for `.exe.exe` (run 52146806826);
  - a flaky first-sample check in `sysmon.test.mjs` on Windows (PR CI 52147994408). This was a third, test-only change, made after the two correction rounds.
- Evidence: `evidence/sl-a01b-prep/final-kit-r3/` and `m3-owner-2026-12-27/`, index `evidence/INDEX.md`.

**M3.** The records were retrieved from the private repository and analysed (D-L43).
- Quick and Full met every measured target: 4 × 1080p25 at 100%, interval p95 47.8 ms, latency p95 60 ms, 362.8 MiB.
- One hour: 0 lost source frames. The 3 low minutes were late frames, shown later.
  - Renderer memory rose during the first 12 minutes and then stayed flat.
  - The interval was over the limit in 22 minutes; those minutes also had higher laboratory and Live CPU.
  - This run stays mixed-workload evidence, verdict PARTIAL.
- H.265 stamp misses of 30–42% are confirmed on the M3. The original ZIPs were retrieved from private draft 499808096 and their hashes match the records. Their per-scenario records show that every miss is a check-bit failure after a correct sync, on both read paths and both preferences, and that H.264 has 0 misses. The read path is ruled out; the cause is open.

**Physical Windows (Windows qualification agent).** Quick at `9793bd8` on an AMD Ryzen 5 5600H: every tested target PASS (4 × 1080p25 at 25 fps, interval p95 58.8 ms, latency 88 ms). Full was interrupted, so there is no Full result. Retrieved from private draft 499828135 and verified; see `evidence/sl-a01b-prep/windows-agent-2026-12-27/`.

**macOS.** Mac Essential passed through the launcher on hosted macOS at `d232bce` (run 52143085481).

**Integration (D-L44).** Merge #11 with a merge commit, then #14. #11's head `fa07f3a` is an ancestor of #14, so no change is lost.

**Next**
- Windows PC: Codex runs [CODEX-WINDOWS](../user-docs/qualification/CODEX-WINDOWS.md); about 26 hours, one ZIP.
- Owner: authorise #11, then #14. Mac Essential is optional.
- Separately: transfer the release assets listed in the private manifest.

## Live tracker · 27 December 2026 · evidence preservation (standing owner instruction)

**Verdict** · The public evidence is preserved and read back. The large payloads are **not** preserved: this sandbox's GitHub gateway refuses release-asset uploads.

**Ledger**
- Public evidence, read back by SHA-256:
  - `evidence/sl-a01b-prep` at `4966624`: new folder `unattended/` and `evidence/INDEX.md`.
  - `evidence/sl-a01a` at `6509ec6`.
- Private repository `sentriface-research-assets`, read back:
  - branch `evidence/sentriface-live/sl-a01b`, holding `MANIFEST.md` and `SHA256SUMS`;
  - temporary branches `temp/sentriface-live/d232bce-unattended` and `temp/sentri-face-edge/i18-7ecd68b9`;
  - three empty private draft releases: 499808096, 499808114 and 499808126.
- Not uploaded: the delivered kits at `9793bd8`, 36 CI artifact ZIPs (these expire on GitHub after 30 days), the deliverables bundle and the temporary payloads. Their sizes and checksums are in the manifest. They exist only in the workspace.

**M3** · The owner's M3 textual records are now on GitHub: private branch `evidence/sentriface/m3-20261227`, `qualification/2026-12-27/m3/records.json`, SHA-256 `d489f88f…`. They contain results.json, capacity.csv and scenarios.csv from the Quick, Full and One-hour ZIPs, plus stability.csv from the One-hour ZIP, and the source ZIP hashes; the full ZIPs are not stored. This supersedes "not received" in D-L41 for those records. The hour run stays mixed-workload evidence. Analysing them is still open.

**Open defect** · `Run-Full-Qualification.cmd` failed when started from PowerShell 7 (final-kit run 52143085481): Windows PowerShell 5.1 could not find `Get-FileHash`, most likely because PowerShell 7's `PSModulePath` was passed on to it. Until this is fixed and verified, the kits at `d232bce` are not deliverable and the Codex handoff cannot be used.

**Next** · Fix that defect (one correction round), then deliver the kit. An agent with working asset uploads must upload the payloads listed in the manifest and read them back.

## Live tracker · 27 December 2026 · SL-A01b unattended qualification

**Verdict** · The one-click unattended qualification is built and verified with accelerated synthetic tests; the Windows physical run is the next step and needs only the owner (or Codex on the Windows PC) to start it. The owner's M3 Quick, Full and One-hour figures were reported but their ZIPs never reached the workspace, so they stay mixed-workload, owner-reported and unverified (D-L41); no cause is concluded from them.

**Ledger** · Work preserved first as found on `feature/sl-a01b-unattended-qualification` (`18fff42`), then completed there; follow-up PR into `integration/standalone-live`, building on PR [#11](https://github.com/suraj-singh12/sentriface-live/pull/11) (merge #11 first). Decisions D-L36 to D-L41. Kits, hosted launcher rehearsal and checksums: PR, `evidence/sl-a01b-prep/unattended/` and [HANDOFF](HANDOFF.md#exact-state). Earlier fixes and their regression tests kept.

**Investigation** · Minute-level rates above 25 fps: backlog shown faster than real time at window boundaries (D-L37). Renderer: no retained frames, decoders, canvases or textures; per-frame stamp buffers now reused. Worker private memory: still open (allocator retention suspected, live heap flat). Whole-computer load is now recorded to separate Live's growth from other load (D-L38).

**Next** · Windows PC: one command for Codex ([CODEX-WINDOWS](../user-docs/qualification/CODEX-WINDOWS.md)), about 26 hours, one ZIP. M3: optional Mac Essential (about 20 minutes) and, if available, the original Quick, Full and One-hour ZIPs. Owner: authorise merging #11, then the follow-up PR.

## Live tracker · 27 December 2026 · SL-A01b preparation, final non-physical pass

**Verdict** · All non-physical engineering for PR #11 is done; the next meaningful action is the owner's (review PR #11, run the M3 kit). The final audit found and fixed four defects (macOS memory basis, unrecorded sleep or lock during a test, a run continuing after the console closed, a sanitizer that altered field names) and added a results-ZIP integrity check (D-L33 to D-L35). macOS offers no process-specific hardware-decoder telemetry without administrator rights; the kit now records the IOKit decoder connections held by SentriFace Live's own processes as an observation, not proof, and the macOS hardware-decoding check stays PARTIAL (D-L32). The SL-A02 integration experiment is specified as a proposal ([SL-A02-SPEC](SL-A02-SPEC.md)), with Edge re-checked read-only.

**Ledger** · PR [#11](https://github.com/suraj-singh12/sentriface-live/pull/11), still open and not merged. Earlier fixes (camera activation race, D-L29 to D-L31) and their regression tests are kept. One targeted hosted macOS attempt was authorised for this pass: the `final-kit` job on a `bench/*-finalkit*` branch at the PR head, which also rebuilds the Windows kit at the same revision because kit files changed. Its outcome, the kit checksums and provenance are on `evidence/sl-a01b-prep/final-kit-r2/` and in PR #11; earlier Windows and Linux evidence is reused. Regression: 65 Node tests, 16 Rust tests, smoke, console tour and cancel, `verify --zip` on a real and a tampered results ZIP, all passing locally.

**Edge** · Read only. `main` `8b85d71c` and `dev` `94a7eca0` unchanged since SL-F01. The desktop host (#240, #253, #262, #263) is merged into Edge's `integration/standalone-desktop` (`ce7ba2bc`), not `dev`. No Edge file was changed.

**Next** · Owner: review PR #11 and authorise its merge into `integration/standalone-live`; run the macOS kit on the M3 (Check, Quick, Full, One hour) and send the results ZIPs; decide whether to approve SL-A02 and the owner questions listed in [SL-A02-SPEC section 10](SL-A02-SPEC.md#10-owner-decisions-needed-before-sl-a02-starts). Acceptance criterion for SL-A01b unchanged from the entries below.

## Live tracker · 27 December 2026 · SL-A01b preparation, final correction pass

**Verdict** · Pre-physical engineering complete; physical owner qualification is the next step. This pass fixed the camera experiment's activation race, made the hardware-decoding and overall verdicts unable to pass on missing or inconclusive evidence (D-L29, D-L30, D-L31), and kept Windows worker memory open with allocator retention as the leading, unconfirmed explanation.

**Ledger** · PR [#11](https://github.com/suraj-singh12/sentriface-live/pull/11), still open and not merged. The final owner kits are built in CI from the PR head revision by the `final-kit` job (branch `bench/sl-a01b-finalkit`) and verified there from a fresh extraction: provenance, setup, compatibility check, console tour and cancellation, quick qualification, report, sanitized export and clean-up. Results: `evidence/sl-a01b-prep/final-kit/` and PR #11. Regression: 56 Node tests (12 new camera, 4 new verdict tests), 16 Rust tests, smoke, console tour and cancel, all passing locally.

**Next** · Owner: run the macOS kit on the M3 (Check, Quick, Full, One hour) and send the results ZIPs. Expect PARTIAL on the Mac even if all measured targets pass: hardware decoding cannot be verified on macOS without administrator rights. Acceptance criterion unchanged from the entry below.

## Live tracker · 27 December 2026 · SL-A01b preparation (pre-physical engineering and qualification kit)

**Verdict** · All reasonable pre-physical engineering is done and the owner has a working qualification kit; the next meaningful step is physical testing. The kit was built in CI and exercised from a freshly extracted ZIP on hosted macOS (virtual M1) and Windows: its own setup, compatibility check, quick qualification, report and results ZIP all worked. Two defects were found and fixed (frozen tiles after saving the camera list; Windows lab extraction in long folders). Physical questions remain open by design: four 1080p grid tiles on real hardware, the M3 footprint, macOS smoothness, Windows worker memory, hardware decoding evidence.

**Ledger** · Issue [#12](https://github.com/suraj-singh12/sentriface-live/issues/12) under #1, preparing #4. Branch `feature/sl-a01b-prep-qualification-kit` from `integration/standalone-live` `ddc1248`; PR [#11](https://github.com/suraj-singh12/sentriface-live/pull/11) (not merged: awaits owner authorization). Hosted campaign at `eb620a3` (run 52052395167, including the Windows 60-minute verification), correction round at `564086d` (run 52054844947: Windows kit self-test and resilience). A workflow-file error at `58a93e2` (job-level `runner` context) used the first of the two allowed correction rounds without running anything. Evidence: `evidence/sl-a01b-prep`. Exact final revisions: [HANDOFF](HANDOFF.md#exact-state).

**Blocker** · None for the preparation. SL-A01b needs the owner's M3 (available) and a Windows 11 PC (not yet available).

**Next** · Owner: run the kit on the M3 (Check, Quick, Full, One hour, optionally 24 hours) and send the results ZIPs ([MAC.md](../user-docs/qualification/MAC.md)). Acceptance criterion for SL-A01b: every target PASS, FAIL or UNSUPPORTED on the M3 and the Windows PC from reviewed results, hardware decoding evidence recorded, results on `evidence/sl-a01b`.

### Findings and dispositions

See [KNOWN_LIMITATIONS · audit](KNOWN_LIMITATIONS.md#audit-of-open-findings--sl-a01b-preparation-27-december-2026). Summary:

| Finding | Result here | Open for |
|---|---|---|
| Windows worker memory | Open: live heap flat; private bytes +9.4% after warm-up (allocator retention suspected, unconfirmed); working-set basis −47% (Windows trimming), reported PARTIAL by the kit | Physical Windows 1 h and 24 h |
| macOS 4 × 1080p smoothness | 93.1 → 60.2 ms median interval p95 (virtual M1); per-refresh painting tested and rejected as default | M3 |
| Four 1080p cameras | Grid substreams meet the targets on the virtual M1 (footprint 413–423 MiB); replay shows the lab's share of the load | Physical hardware |
| HEVC stamps | Dropped-frame figure corrected (0.44%); 26–35% of hardware-decoded HEVC stamps still unreadable | M3 |
| Resilience | Camera-list freeze found and fixed; minimise and restore keeps playing (macOS, Windows) | — |
| MJPEG | Lab fixture works on macOS and Windows | Physical MJPEG cameras (SL-A05) |

### Verification

| Platform | Unit (Rust, Node) | Smoke | Console e2e | Kit self-test (fresh ZIP) | Targeted campaign |
|---|---|---|---|---|---|
| Linux container | PASS (16 Rust, 40 Node) | PASS | PASS (tour, cancel) | PASS (setup from a fresh folder; quick run via the engine) | pacing, substream, replay, resilience |
| Hosted macOS 15 (virtual M1) | PASS (PR #11 CI) | PASS (PR #11 CI) | PASS (PR #11 CI) | PASS (setup, check, quick: FAIL on 4 × 1080p smoothness, report and ZIP produced) | completed |
| Hosted Windows Server 2025 | PASS (PR #11 CI) | PASS (PR #11 CI) | PASS (PR #11 CI) | PASS in the correction round (setup, check, quick: FAIL on 4 × 1080p delivery and latency, report and ZIP produced) | completed; 60-minute stability |
| Hosted Ubuntu 24.04 | PASS (PR #11 CI) | PASS (PR #11 CI) | PASS (PR #11 CI) | — | — |

## 26 December 2026 · SL-A01a hosted qualification

**Verdict** · B. Promising, with specific engineering gaps. The prototype runs end to end on hosted Windows x64, macOS Apple Silicon (virtual M1) and Linux runners as well as the engineering container: real RTSP over TCP, a sandboxed retina worker per camera, WebCodecs and Canvas 2D, with lock, recovery and shutdown inside every target on every platform. One to four 720p feeds and two 1080p feeds meet the frame-delivery, smoothness and latency targets everywhere except one macOS 2 × 1080p25 run. Four 1080p feeds are the limit of these small virtual machines: Windows passes in four of five runs, macOS misses smoothness, and the 4-vCPU Linux runner without a GPU drops half the frames. Hardware decoding telemetry, the M3 memory figure and physical hardware remain unproven.

**Ledger** · PR [#10](https://github.com/suraj-singh12/sentriface-live/pull/10) `feature/sl-a01a-hosted-prototype` → `integration/standalone-live`. Hosted measurement revisions: `16fcb8a` full bench (run [51966286151](https://github.com/suraj-singh12/sentriface-live/actions/runs/51966286151)), `4eb12e2` painter comparison, `ec6ac32` 60-minute stability on macOS and Linux, `f13d4e2` 60-minute stability on Windows (after three bench-harness fixes). Earlier hosted runs at `9bd0b56`, `bbfa57d` and two Windows diagnostics found the defects listed in the [CHANGELOG](../CHANGELOG.md). Exact final revisions: [HANDOFF](HANDOFF.md#exact-state).

**Blocker** · None for SL-A01a. SL-A01b needs the owner's physical Windows 11 iGPU PC and the Apple M3 8 GB.

**Next** · SL-A01b ([#4](https://github.com/suraj-singh12/sentriface-live/issues/4), [procedure](HARDWARE_QUALIFICATION.md)). Acceptance criterion: every target PASS or FAIL on both physical machines, hardware decoding shown by OS telemetry, raw records on an evidence branch.

### Target acceptance

C = Linux container (8 vCPU, no GPU). W = hosted Windows Server 2025 (4 vCPU, Hyper-V video, no GPU). M = hosted macOS 15 (virtual M1, 3 vCPU, 7 GiB). L = hosted Ubuntu 24.04 (4 vCPU, no GPU). The synthetic lab ran on the same machine in every case, using up to 1.8 cores at 4 × 1080p.

| Target | Result | Evidence |
|---|---|---|
| Delivered frames ≥ 95% of source rate, up to 4 × 720p and 2 × 1080p | **PASS** on C, W and L. **PARTIAL** on M: one 2 × 1080p25 run delivered 94.8% (23.7 of 25 fps); 2 × 1080p30 delivered 100% | [hosted matrix](PERFORMANCE.md#camera-matrix--retina-h264-high-canvas-2d-hosted) |
| Delivered frames ≥ 95% at 4 × 1080p25 | **PASS** C (100%). **PARTIAL** W (median 99.2%; one of five runs 87.6%). **PARTIAL** M (median 95.6%; runs at 81% and 94%). **FAIL** L (52%, CPU-bound) | same |
| Frame interval p95 ≤ 1.5 × nominal | **PASS** on C, W and L up to 4 × 720p, and on M up to 4 × 720p (59.8 ms against 60). At 4 × 1080p25: **PASS** C (50.6 ms), **PARTIAL** W (47.5 ms median; 70.3 ms in one run), **FAIL** M (93.1 ms median), **FAIL** L (80.0 ms) | same |
| Pipeline latency p95 ≤ 500 ms | **PASS** up to 4 × 720p on every platform (≤ 96 ms). At 4 × 1080p25: **PASS** C (79.6 ms), **PARTIAL** W (415 ms median; 793 ms in one run), **PARTIAL** M (460 ms median; 731 ms in one run), **FAIL** L (840 ms). Source to render, not glass to glass | same |
| Reconnection ≤ 10 s after source recovery | **PASS** everywhere. Worst 6.0 s (60 s outage, macOS) | [hosted faults](PERFORMANCE.md#faults-lock-and-lifecycle-hosted-2--720p25) |
| Lock hides video ≤ 100 ms | **PASS** everywhere. Worst 34.2 ms (macOS), zero canvases while locked | same |
| Zero host crashes | **PASS** everywhere. Forced renderer crashes recovered behind the lock in 683 to 766 ms (hosted) | same |
| Zero surviving workers after normal shutdown | **PASS** everywhere, every run | same |
| Worker memory growth ≤ 5% over one hour | **PASS** macOS (−2.9% over 60 min) and hosted Linux (+3.31%). **FAIL** Windows (+7.42%, 51.2 → 55.0 MiB for four workers; mostly in the first six minutes, +1.85% from minute 10 to 60). **FAIL** container (+9.1% over 25 min, earlier phase). No restarts, no survivors anywhere. 24 hours NOT EXECUTED | [hosted stability](PERFORMANCE.md#stability--4--1080p25-hosted) |
| M3 ≤ 600 MiB tree at 4 × 1080p | **NOT EXECUTED** · no M3. Virtual M1 reference: 679 MiB working set (renderer about 300, GPU process about 190) | same |
| Edge interaction regression ≤ 15% | **NOT EXECUTED** · SL-A02 | — |
| Hosted Windows x64 | **PARTIAL** · executed; targets as above | [hosted](PERFORMANCE.md#hosted-runners--windows-macos-and-linux) |
| Hosted macOS Apple Silicon | **PARTIAL** · executed; targets as above | same |
| Hardware decoding shown by OS telemetry | **NOT EXECUTED** · no decode engine on any hosted runner (Windows counters returned 0 samples on Hyper-V video) | [telemetry](PERFORMANCE.md#hardware-decoding-telemetry-hosted) |
| H.265 decoding | **PASS on macOS** (Main and Main 10, 25 fps, retina p95 23 and 26 ms, platform decoder). **FAIL** on W, L and C: no decoder without a GPU; the tile shows H.264 guidance | [H.265](PERFORMANCE.md#h265-hosted) |
| MJPEG | **NOT EXECUTED** · lab interop failure | [codecs](PERFORMANCE.md#engine-comparison--retina-versus-ffmpeg-same-streams) |
| WebGL renderer comparison | **Executed on macOS and Windows; Canvas 2D kept.** WebGL was worse on both: macOS 22.5 against 24.9 fps, p95 866 against 378 ms, 1788 against 660 MiB; Windows (software WebGL) 8.9 against 15.8 fps. Linux has no WebGL. NOT EXECUTED in the container | [renderer](PERFORMANCE.md#renderer-comparison-hosted) |
| 24-hour endurance | **NOT EXECUTED** · procedure prepared | [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md) |

### Milestones of this assignment

| Milestone | State | Notes |
|---|---|---|
| M0 Environment inventory | Completed | Container plus three hosted runner types, recorded per record |
| M1 Desktop prototype | Completed (development build) | Not packaged, not signed, not installed |
| M2 Synthetic camera lab | Completed | Runs on Windows, macOS and Linux runners. MJPEG publishing blocked by lab interop |
| M3 Engine comparison | Completed | retina selected; confirmed on all three hosted platforms |
| M4 Interface | Completed | Screenshots from container and hosted runners on the evidence branch |
| M5 Security and lifecycle | Completed in the prototype | Chromium OS sandbox active on hosted Linux. Installed-build controls remain for SL-A06 |
| M6 Hosted qualification | Completed with FAIL and PARTIAL targets | Windows, macOS, Linux. Physical hardware is SL-A01b |
| M7 Defect correction | Completed | Container and hosted defects fixed with regression tests ([CHANGELOG](../CHANGELOG.md)) |
| M8 Continuity records | Completed | This set of documents |
| M9 Deliverables | Completed | Issues #1 to #9, PR #10, evidence branch, report, bundle |

### Proposals versus approvals

| Item | Status |
|---|---|
| Requirements in [README](../README.md#approved-requirements) | Owner-approved |
| Temporary `integration/standalone-live` lifecycle | Owner-directed, 26 December 2026 |
| retina as primary ingest engine, Canvas 2D, MessagePort bridge, stall limits, bench channel | Engineering decisions from measured evidence ([DECISIONS](DECISIONS.md)). Reversible |
| Repository visibility | The owner created the repository public. Not changed |
| Edge Live Link, leases, pairing, profile summaries | **Proposal only** ([EDGE_INTEGRATION](EDGE_INTEGRATION.md)) |
| SL-F01 owner decisions D1 to D18 | **Open**. Not treated as policy |

## 26 December 2026 · SL-A01a container phase (superseded by the entry above)

**Verdict** · B. Promising, with specific engineering gaps. The architecture works end to end on Linux: real RTSP over TCP from a synthetic lab, a sandboxed per-camera retina worker, WebCodecs decoding and Canvas 2D painting of 1, 2 and 4 moving 720p and 1080p feeds, with lock, recovery and shutdown behaving as designed. Hosted Windows and macOS qualification did not run, H.265 hardware decoding and renderer memory are unproven, and the GitHub repository does not exist yet.

**Ledger** · Implementation on `feature/sl-a01a-hosted-prototype`, merged locally into `integration/standalone-live`. Measured revisions: `9e405cb` (matrix and engines), `9e405cb` plus the bench-accounting fix later committed as `215ea1a` (engine core, first fault run, renderer runs), `39f3e89` (fault rerun and 25-minute stability), `bf01b5b` (screenshots and walkthrough). The final revision and its verification are recorded in [HANDOFF.md](HANDOFF.md#exact-state).

**Blocker** · Creating `suraj-singh12/sentriface-live` returned HTTP 403 for this integration, twice. No GitHub repository, issues, PR or Actions runs exist. The complete history, branches and evidence are delivered as a Git bundle. The owner creates the private repository and runs [scripts/github-bootstrap.sh](../scripts/github-bootstrap.sh), which pushes every branch and opens the drafted master issue, sub-issues and PR ([docs/github/ISSUES.md](github/ISSUES.md)).

**Next** · Owner: create the private repository, push the bundle, open the drafted issues and PR, and dispatch the `qualification` workflow for Windows and macOS (one bounded run). Then SL-A01b physical Windows 11 and M3 qualification. Acceptance criterion for SL-A01b: every target in the matrix below reported PASS or FAIL on a physical Windows 11 iGPU PC and the M3 8 GB, with hardware decoding shown by OS telemetry, raw records preserved on an evidence branch.

### Target acceptance at the end of the container phase

| Target | Result | Evidence |
|---|---|---|
| Delivered frames ≥ 95% of source rate | **PASS** · 100% in every configuration, including 4 × 1080p25 and the 25-minute run | [PERFORMANCE](PERFORMANCE.md#camera-matrix--retina-engine-h264-high-canvas-2d) |
| Frame interval p95 ≤ 1.5 × nominal | **PASS** · 50.6 ms at 4 × 1080p25 (limit 60), 72.9 ms at 4 × 720p15 (limit 100) | same |
| Pipeline latency p95 ≤ 500 ms | **PASS** · 79.6 ms median, 81.5 ms worst run at 4 × 1080p (retina). Source to render, not glass to glass | same |
| Reconnection ≤ 10 s after source recovery | **PASS** · 1.91 s (5 s outage), 1.92 s (60 s), 55 ms (restart), 2.07 s (worker killed) | [faults](PERFORMANCE.md#faults-and-recovery--2--720p25) |
| Lock hides video ≤ 100 ms | **PASS** · max 32.6 ms over 10 cycles, zero canvases while locked | same |
| Zero host crashes | **PASS** · none in any scenario. A forced renderer crash recovered behind the lock | same |
| Zero surviving workers after normal shutdown | **PASS** · 0 in every run | same |
| Worker memory growth ≤ 5% over one hour | **FAIL** · +9.1% over 25 minutes (4.4 to 4.8 MiB in total), flat from minute 10. A 60-minute run was not possible here | [stability](PERFORMANCE.md#stability--4--1080p25-25-minutes) |
| M3 ≤ 600 MiB tree at 4 × 1080p | **NOT EXECUTED** · no M3. Container reference: 759 MiB PSS, of which about 450 MiB is renderer shared memory on the software path | [memory finding](PERFORMANCE.md#camera-matrix--retina-engine-h264-high-canvas-2d) |
| Edge interaction regression ≤ 15% | **NOT EXECUTED** · out of scope until SL-A02 | — |
| Hosted Windows x64 | **NOT EXECUTED** · no repository, so no runner | — |
| Hosted macOS Apple Silicon | **NOT EXECUTED** · same | — |
| Hardware decoding shown by telemetry | **NOT EXECUTED** · no GPU here | [hardware decoding](PERFORMANCE.md#hardware-decoding) |
| H.265 decoding | **PARTIAL** · both engines ingest H.265 Main and Main 10. Chromium cannot decode them without hardware; the unsupported state and H.264 guidance work | [codecs](PERFORMANCE.md#engine-comparison--retina-versus-ffmpeg-same-streams) |
| MJPEG | **NOT EXECUTED** · lab interoperability failure (FFmpeg RTP/JPEG rejected by MediaMTX) | same |
| WebGL renderer comparison | **NOT EXECUTED** · WebGL disabled in the container | [renderer](PERFORMANCE.md#renderer-comparison) |
| 24-hour endurance | **NOT EXECUTED** · procedure prepared | [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md) |

### Milestones at the end of the container phase

| Milestone | State | Notes |
|---|---|---|
| M0 Environment inventory | Completed | [DEVELOPMENT](DEVELOPMENT.md#engineering-environment-used-for-sl-a01a) |
| M1 Desktop prototype | Completed (development build) | Not packaged, not signed, not installed |
| M2 Synthetic camera lab | Completed | RTSP over TCP on loopback. MJPEG publishing blocked by lab interop |
| M3 Engine comparison | Completed on Linux | retina selected. GStreamer not needed |
| M4 Interface | Completed | Screenshots on the evidence branch |
| M5 Security and lifecycle | Completed in the prototype | Installed-build controls remain for SL-A06 |
| M6 Hosted qualification | Partial | Linux container only. Windows and macOS not executed |
| M7 Defect correction | Completed | Seven defects fixed, see [CHANGELOG](../CHANGELOG.md) |
| M8 Continuity records | Completed | This set of documents |
| M9 Deliverables | Completed except GitHub objects | Issues and PR drafted, not created |

### Proposals versus approvals (container phase)

| Item | Status |
|---|---|
| Requirements in [README](../README.md#approved-requirements) | Owner-approved |
| Temporary `integration/standalone-live` lifecycle | Owner-directed, 26 December 2026 |
| retina as primary ingest engine, Canvas 2D, MessagePort bridge | Engineering decisions from measured evidence, recorded in [DECISIONS](DECISIONS.md). Reversible |
| Edge Live Link, leases, pairing, profile summaries | **Proposal only** ([EDGE_INTEGRATION](EDGE_INTEGRATION.md)) |
| SL-F01 owner decisions D1 to D18 | **Open**. Not treated as policy |

## 26 December 2026 · repository bootstrap

Governance foundation only: contributor rules, operating procedure, the temporary `integration/standalone-live` lifecycle and the preserved SL-F01 feasibility package. No product code on `main` or `dev`.
