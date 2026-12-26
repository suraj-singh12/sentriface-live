# SentriFace Live project state

[Handoff](HANDOFF.md) · [Feasibility report SL-F01](../../SentriFace-Live-SL-F01-Feasibility-Report.md)

This record follows the SentriFace Edge [Live Project Tracker Standard](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/docs/SOP.md#live-project-tracker-standard). Preserve earlier entries. Add new dated entries above them. Keep credentials, camera addresses and private data out of Git.

## Live tracker · 26 December 2026

**Ledger** · Feasibility study SL-F01 delivered as a proposal. No Live repository, code, branch, issue, CI, package or release exists yet. Edge was read at main `cf8aec1b` and dev `94a7eca0`. Nothing was measured.

**Decisions and ownership** · The owner approved the product requirements listed in SL-F01 section 3. Every architecture choice in SL-F01 is a **proposal awaiting owner approval**. The owner decides D1 to D18. Licensing is deferred.

**Next** · Owner reviews SL-F01 and decides gate G0. If approved, run SL-A01 (media viability spike, SL-E02 and SL-E03 short runs). Acceptance criterion: every SL-E02 and SL-E03 short-run threshold reported as a measured pass or fail on Windows 11 iGPU and Apple M3 8 GB, with raw data and exact revisions, and a go or no-go recommendation for G1.

### State by track

| Track | Planned | In progress | Blocked | Completed |
|---|---|---|---|---|
| Requirements | — | — | — | Owner-approved list (SL-F01 §3) |
| Architecture | Owner review of SL-F01 | — | — | SL-F01 proposal delivered 26 Dec 2026 |
| SL-E01 integration experiment | After SL-A01 | — | Needs owner approval and Windows 11 + M3 access | — |
| SL-E02 engine comparison | SL-A01 | — | Needs owner approval, hardware and test-only tools | — |
| SL-E03 rendering and resources | SL-A01 | — | Same as SL-E02 | — |
| SL-E04 physical cameras | After G1 and G2 | — | Needs owner cameras, isolated network, Windows 11 | — |
| Edge Live Link | Separate Edge issue after G2 | — | Needs owner approval (G3) | — |
| Live repository | Create when SL-A01 is approved | — | Name and visibility (D13) | — |

Implementation, merge, release, installation and independent verification are tracked separately. None has started.

### Proposals versus approvals

| Item | Status |
|---|---|
| Live Link over a user-only named pipe (Windows) or Unix socket (macOS dev) inside the Edge backend | Proposal |
| Bounded, Edge-signed, memory-only lease (8-hour absolute expiry, 60 s renewal, push revocation) | Proposal |
| Electron host reusing #240 hardening, React, Mantine and r4 tokens | Proposal, conditional on G1 |
| Per-camera ingest worker forwarding encoded frames, WebCodecs hardware decode | Proposal, conditional on G1 |
| Firewall: block all non-private destinations for workers, block all outbound for the host | Proposal |
| Product requirements R1 to R17 | Owner-approved |

### Open risks

| ID | Risk | Mitigation or next step |
|---|---|---|
| U-1 | Hardware H.265 decoding through WebCodecs in Electron on target iGPUs is unproven | SL-E02. Fallback: H.264 substreams or alternative A2 |
| U-2 | Ingest engine compatibility with real cameras | SL-E02 and SL-E04 |
| U-3 | Resource fit of 4 × 1080p plus Edge on 8 GB | SL-E03 |
| R-1 | Edge sign-in ends all other sessions, so Live needs an Edge change | Edge issue at G3 |
| R-2 | Edge has no profile deep links | Navigation intent in the same Edge issue |
| R-3 | PR #240 conflicts with dev after #245 | Edge owner. Live must not depend on #240 |
| R-4 | Codec patent and redistribution obligations | Rights review before any distribution. Licensing deferred |

### Environment limitations recorded

SL-F01 ran in a Linux x86-64 container without GPU, camera, Windows or macOS. No experiment was executed.

## Edge baseline reference · 26 December 2026

| Ref | Revision | State |
|---|---|---|
| Edge main | `cf8aec1ba137341b304b7fa53b152ae52c637d8f` | Live tracker promotion (#234) |
| Edge dev | `94a7eca0d79e3409bd0bea562890893ff58cf2ac` | #245 Civilian/Defence profiles merged |
| PR #240 desktop host | `6cc9c3c46003360e8bc741bef231b9ff2177fc23` | Open draft, not mergeable with current dev |
| PR #247 profile promotion | `b4e9165ece4adf548ae2d8120d7d553b4651fc3f` | Open, same tree as dev |
| PRs #241, #243, #244 | Draft Phase 2 research | No Live dependency |
