# GitHub issues and pull request · original texts

Later objects created directly on GitHub: PR [#11](https://github.com/suraj-singh12/sentriface-live/pull/11) and issue [#12](https://github.com/suraj-singh12/sentriface-live/issues/12) (SL-A01b preparation).

These texts were drafted while the repository could not be created (HTTP 403). After the owner created `suraj-singh12/sentriface-live` (public), they were opened on 26 December 2026 as issues [#1](https://github.com/suraj-singh12/sentriface-live/issues/1) (master), [#2](https://github.com/suraj-singh12/sentriface-live/issues/2) SL-F01 (closed), [#3](https://github.com/suraj-singh12/sentriface-live/issues/3) SL-A01a, [#4](https://github.com/suraj-singh12/sentriface-live/issues/4) SL-A01b, [#5](https://github.com/suraj-singh12/sentriface-live/issues/5) SL-A02, [#6](https://github.com/suraj-singh12/sentriface-live/issues/6) SL-A03, [#7](https://github.com/suraj-singh12/sentriface-live/issues/7) SL-A04, [#8](https://github.com/suraj-singh12/sentriface-live/issues/8) SL-A05 and [#9](https://github.com/suraj-singh12/sentriface-live/issues/9) SL-A06, and pull request [#10](https://github.com/suraj-singh12/sentriface-live/pull/10). **The issues on GitHub are the live record**; this file keeps the original texts. [scripts/github-bootstrap.sh](../../scripts/github-bootstrap.sh) is not needed any more and must not be run against the existing repository (it would create duplicates). Each block between `<!-- issue:… -->` markers is one issue body.

<!-- issue:master title:SentriFace Live · master tracker -->
Independent, fully local camera viewing companion to SentriFace Edge. Approved requirements: see README. Tracker: `docs/PROJECT_STATE.md`. Lifecycle: all work through `integration/standalone-live`; no merges or promotion PRs to `dev` or `main` without a separate owner decision.

| Milestone | Issue | State |
|---|---|---|
| SL-F01 Technical feasibility | (closed on creation) | Completed research, 26 Dec 2026 |
| SL-A01a Hosted synthetic media prototype | #SL-A01a | Engineering complete on Linux; hosted Windows and macOS not executed |
| SL-A01b Physical Windows and M3 qualification | #SL-A01b | Open |
| SL-A02 Secure Edge integration experiment | #SL-A02 | Open |
| SL-A03 Edge Live Link implementation (Edge repository) | #SL-A03 | Open |
| SL-A04 Production Live application engineering | #SL-A04 | Open |
| SL-A05 Physical CCTV, USB and endurance qualification | #SL-A05 | Open |
| SL-A06 Packaging, distribution and controlled pilot | #SL-A06 | Open |

Open owner decisions D1 to D18 from SL-F01 are not approved policy.
<!-- end -->

<!-- issue:SL-F01 title:SL-F01 · Technical feasibility (completed research) state:closed -->
Research only, completed 26 December 2026. Preserved unchanged in `docs/research/SL-F01/`. Recommended Electron, React and Mantine, isolated per-camera workers, WebCodecs, retina versus FFmpeg, and authenticated local IPC to Edge without changing Edge's offline guarantees. No prototype or measurements. Closed as completed.
<!-- end -->

<!-- issue:SL-A01a title:SL-A01a · Hosted synthetic media prototype -->
Scope: working Electron prototype, synthetic RTSP lab, retina and FFmpeg ingestion compared, WebCodecs and Canvas 2D, professional interface, security and lifecycle protections, hosted qualification, continuity records. Synthetic content only. No Edge changes.

Acceptance: every target reported as PASS, FAIL, PARTIAL or NOT EXECUTED with evidence (`docs/PROJECT_STATE.md`).

Outcome (26 Dec 2026): verdict B. Linux container: 4 × 1080p25 at 100% delivery, 0 drops, p95 latency 80 ms, lock ≤ 33 ms, recovery ≤ 2.1 s, 25-minute stability clean except worker memory +9.1% (0.4 MiB). Not executed: hosted Windows and macOS (no repository at the time), hardware decoding, WebGL, MJPEG, 60-minute and 24-hour runs. Evidence: branch `evidence/sl-a01a`.
<!-- end -->

<!-- issue:SL-A01b title:SL-A01b · Physical Windows 11 and Apple M3 qualification -->
Depends on SL-A01a. Procedure: `docs/HARDWARE_QUALIFICATION.md`. Acceptance: every target PASS or FAIL on a physical Windows 11 iGPU PC and the M3 8 GB; hardware decoding shown by OS telemetry; H.265 policy decided; renderer memory risk R-3 resolved or confirmed; 60-minute stability; raw records on `evidence/sl-a01b`. Begins with one bounded hosted dispatch of the `qualification` workflow for Windows and macOS.
<!-- end -->

<!-- issue:SL-A02 title:SL-A02 · Secure Edge integration experiment -->
Depends on SL-A01b and owner approval. Run SL-E01 from SL-F01 against an unmodified, pinned SentriFace Edge checkout with synthetic records. Acceptance: profile summary p95 ≤ 100 ms at 10,000 persons, revocation ≤ 2 s, all negative tests refused, Edge interaction regression ≤ 15%, Edge one-window session behaviour unchanged.
<!-- end -->

<!-- issue:SL-A03 title:SL-A03 · Edge Live Link implementation (separately approved in Edge) -->
Depends on SL-A02 and owner decisions D1 to D18. Implemented in the SentriFace Edge repository through its own issue and lifecycle, not here. Acceptance: Edge tests and documentation, no change to Edge's existing offline and security guarantees.
<!-- end -->

<!-- issue:SL-A04 title:SL-A04 · Production Live application engineering -->
Depends on SL-A03. Edge sign-in and leases, OS-vault camera credentials, substream and main-stream switching, USB capture, accessibility audit, packaged-mode configuration, private-range camera networking with firewall design.
<!-- end -->

<!-- issue:SL-A05 title:SL-A05 · Physical CCTV, USB and endurance qualification -->
Depends on SL-A04. SL-E04 from SL-F01: at least two camera vendors, ONVIF Profile S or T, UVC webcam and capture device, glass-to-glass latency, 24-hour run, egress capture. Re-evaluate retina against the FFmpeg path on real cameras.
<!-- end -->

<!-- issue:SL-A06 title:SL-A06 · Packaging, distribution and controlled pilot -->
Depends on SL-A05 and the licensing decision. Signed installer, firewall rules, notices and LGPL corresponding source, controlled pilot, rollback drill. No release without separate owner approval.
<!-- end -->

## Implementation pull request

**Title:** SL-A01a · hosted synthetic media prototype

**Head:** `feature/sl-a01a-hosted-prototype` → **Base:** `integration/standalone-live`

**Body:** Implements SL-A01a (see the SL-A01a issue). Working Electron prototype with per-camera retina workers, WebCodecs and Canvas 2D, synthetic lab, bench harness and continuity records. Verified locally on a Linux container: Rust and Node unit tests, real-window smoke test, measured matrix, engines, codecs, faults, renderer comparison, 25-minute stability. Hosted Windows and macOS not executed. Already merged into `integration/standalone-live` in the delivered bundle under the owner's integration-branch authorization; on GitHub the PR records that merge. Evidence: `evidence/sl-a01a`.
