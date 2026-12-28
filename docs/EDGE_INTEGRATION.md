# Edge integration · proposed architecture only

[SL-F01 sections 4 to 6](research/SL-F01/SentriFace-Live-SL-F01-Feasibility-Report.md#4-source-level-findings-on-edge-integration) · [Roadmap](ROADMAP.md)

> **Nothing on this page is implemented or approved.** SL-A01a contains no Edge connection. The prototype's "SentriFace Edge · Profiles · Not available" entry and the demonstration session are placeholders. Owner decisions D1 to D18 from SL-F01 remain open.

## Proposed shape (from SL-F01)

| Element | Proposal | Owner decisions |
|---|---|---|
| Authority | Edge is the only account authority. Live has no accounts | D1 roles |
| Channel | "Live Link": a disabled-by-default endpoint inside the Edge backend on a per-user named pipe (Windows) or Unix socket (macOS development). No TCP listener | D11 pairing |
| Pairing | An Edge administrator approves a pairing with a short confirmation code; keys are exchanged | D11 |
| Authorization | Edge-signed, memory-only lease. Absolute expiry 8 hours, renewal every 60 s, push revocation, account stamp rechecked on renewal | D2, D3 |
| Continued viewing | Video continues until the lease expires if Edge stops. Profiles pause. Restarting Live while Edge is down fails closed | D2, D3 |
| Profile summaries | Manual name search, minimal projection through Edge's Civilian/Defence filter, optional thumbnail | D5, D6 |
| Navigation | "Open in Edge" creates a user-bound navigation intent in Edge | — |
| Camera configuration | Administrators only, authorised by Edge | D2 |

## Edge facts this depends on (from SL-F01, re-check before SL-A02)

- Edge's sign-in ends every other session for every account, so Live cannot use Edge's ordinary login.
- Edge has no URL routing to a profile.
- Edge's network guarantees (loopback bind, socket guard, per-executable outbound block) must stay unchanged. Live Link uses no network socket.

At SL-A01a time, Edge `main` was `8b85d71c` (promotion of #245 via #247) and `dev` was `94a7eca0`. PR #240 (desktop host) was still an unmerged draft. Live must not depend on it.

Re-checked read-only on 27 December 2026: `main` and `dev` are unchanged. PR #240 and the W3 desktop work (#253, #262, #263) are merged into Edge's `integration/standalone-desktop` (`ce7ba2bc`), not into `dev`. That branch adds the launch proof, `revoke_all_sessions` on workstation lock and the `X-SentriFace-Activity: background` classification. The SL-F01 facts above still hold on `dev`. Details: [SL-A02-SPEC section 2](SL-A02-SPEC.md#2-edge-assumptions-re-checked-read-only).

## What the prototype already has for this

- A clear session state machine (signed out, active, locked) that a lease can drive.
- A lock that hides video immediately and stops forwarding, independent of any server.
- A place in the interface for Edge-provided summaries, shown as unavailable.

## Next step

The experiment is specified in [SL-A02-SPEC.md](SL-A02-SPEC.md) and planned in [SL-A02-PLAN.md](SL-A02-PLAN.md) (both proposals, awaiting owner approval). The plan was re-checked against Edge read-only on 28 December 2026; the pins are unchanged.


SL-A02 runs SL-E01 from SL-F01: a harness in this repository composes an unmodified, pinned Edge checkout with a prototype Live Link listener, using synthetic records only. Edge changes come later and only through a separately approved Edge issue (SL-A03).
