# SL-A02 · Secure Edge integration plan (proposal only)

[Experiment specification](SL-A02-SPEC.md) · [Edge integration](EDGE_INTEGRATION.md) · [SL-F01 sections 4 to 6](research/SL-F01/SentriFace-Live-SL-F01-Feasibility-Report.md#4-source-level-findings-on-edge-integration) · [Roadmap](ROADMAP.md) · Issue [#5](https://github.com/suraj-singh12/sentriface-live/issues/5)

> **Proposal only. Nothing here is approved or implemented, and nothing here authorises an Edge change.** This plan turns the SL-A02 specification (the experiment) into the engineering sequence around it: what the integration must and must not do, what each prototype must show, which answers wait for physical qualification, and which Edge changes would need their own approval. The specification stays the authority for the experiment's interfaces and tests; this page does not repeat them.

Written 28 December 2026 against Edge read-only: `main` `8b85d71c`, `dev` `94a7eca0`, `integration/standalone-desktop` `ce7ba2bc`, `integration/phase2-recognition` `add18d70`. All four were unchanged from the specification's check of 27 December except the Phase 2 branch, which SL-A02 does not use.

## 1. Decisions this plan keeps

**Approved, unchanged** (README, approved requirements; owner directions of 26 December 2026; called Phase 0 here):

- Separate application and repository, on the same computer as Edge. Windows 11 x64 production, macOS Apple Silicon development and secondary validation, Linux for engineering.
- Fully local: no cloud, telemetry, subscriptions or paid infrastructure.
- Viewing only. No recording, audio, viewing history or camera control. No facial identification, biometric processing or recognition overlays.
- Configured cameras restore after authorised sign-in. Administrators alone configure cameras.
- Automatic and manual locking hide video immediately.
- Future authentication reuses Edge account authority. Future profile interaction is read-only summaries and opening the full profile in Edge.
- Viewing continues temporarily if Edge becomes unavailable, subject to valid authorisation.
- Licensing deferred. Edge is read-only from this repository. All work through `integration/standalone-live`; no merges to `dev` or `main`.

**Open, used here only as labelled assumptions:** SL-F01 owner decisions D1 to D18 (recommended defaults in SL-F01 section 12) and the specification's new questions Q-1 and Q-2.

## 2. Minimum read-only integration

The smallest integration that meets the approved requirements has four operations and nothing else.

| Need (approved requirement) | Minimum operation | Not needed for the minimum |
|---|---|---|
| Authentication reuses Edge account authority | `sign_in` → Edge-signed lease; `renew`; pushed `revoked` | Live accounts, Live passwords, a copy of Edge's user table |
| Administrators alone configure cameras | Capabilities in the lease (`administer` configures) | Any role editing in Live |
| Read-only profile summaries | `profile_search(q)`, `profile_summary(person_id)` through Edge's own projection | Thumbnails (D5, off), lists, history, sightings, recognition |
| Opening the full profile in Edge | `open_in_edge(person_id)` → a user-bound navigation intent consumed by Edge | URL routing into Edge, Live reading Edge pages |

Requirements on every operation:

1. **Read-only.** No operation writes identity, evidence, notes, recognition data, camera data or Edge configuration. Edge's audit log may record Live sign-in and revocation (D14 default); that is Edge writing its own log.
2. **No shared storage.** Live never opens Edge's database, keys, keyring entries, cookies, page token, desktop launch proof or data directory. Live's own storage holds no Edge data except the memory-only lease.
3. **No network surface.** Named pipe (Windows) or Unix socket (macOS) only, current OS user only. Edge's loopback bind, socket guard and outbound blocks stay as they are.
4. **Edge decides.** Live displays what Edge returns and enforces what the lease says. Live never infers a capability, a profile field or an account state.
5. **Off by default.** Live Link is disabled until an Edge administrator enables it and approves a pairing (D11).

## 3. Authentication and account authority

| Topic | Plan | Edge fact it rests on |
|---|---|---|
| Who verifies the password | Edge only, with its own Argon2id verifier, lockout (5 failures, 15 minutes) and `auth_audit` | `auth.py` at `dev`: `MAX_FAILED_ATTEMPTS = 5`, `LOCKOUT_MINUTES = 15`, `PASSWORD_HASHER` |
| Why not Edge's normal sign-in | `login()` ends with `_issue_session()`, which ends every other session ("one operator uses SentriFace at a time"). A Live sign-in through it would sign the Edge window out | `auth.py` `login` and `_issue_session` |
| What is missing in Edge | The verification and lockout bookkeeping are inline in `login()`; there is no function that checks credentials without issuing a session | Same; this is the main expected G3 finding |
| Experiment stance | Q-2: a harness adapter may import Edge internals without modifying Edge files. If even that is impossible, sign-in is recorded **BLOCKED (needs Edge change)** and the other tests use a harness-issued lease | SL-A02-SPEC 4.5 |
| Session limits | Lease absolute expiry 8 h and Live idle lock 30 min, matching Edge (D2) | `SESSION_HOURS = 8`, `SESSION_IDLE_MINUTES = 30` |
| Account changes | Lease carries an account stamp (password hash, roles, disabled, updated); renewal every 60 s recomputes it, so a change made even while Edge was closed revokes at the next renewal | `update_user`, `reset_password`, `change_password`, `emergency_reset_administrator` |
| Live keeps | The lease in memory only. No password, no verifier on disk. D3-a, if chosen, keeps a memory-only verifier for offline unlock until `exp` |  — |

## 4. Authorisation boundaries

| Boundary | Rule | Test |
|---|---|---|
| Roles to capabilities | View cameras and summaries: any role with `view` (viewer, operator, custodian, technician, administrator). Configure cameras: `administer` (administrator only) (D1) | SPEC A-2 |
| `recognize` | Every Edge role carries `recognize`; Live never requests, receives or uses it | SPEC section 7.6 call trace |
| Profile projection | Allowlist: `person_id`, display name, lifecycle state, tags; Rank and Country only under Defence; always through `civilian_projection` under Civilian (D5) | SPEC A-6, 7.5 |
| Configuration while Edge is closed | Refused (D2); viewing continues within the lease | SPEC section 6 |
| Pairing | Edge administrator approves a short code; one key per Live installation and OS user; unpairing revokes at once (D11) | SPEC A-1, N-3, N-4 |
| Other OS users and machines | Refused by the pipe or socket ACL before any message | SPEC N-1, N-2 |
| Replay, tampering, malformed input | Refused; the connection closes | SPEC N-5 to N-13 |
| Live inside | The renderer still sees only named bridge operations; the lease, keys and pipe stay in the main process | Existing Live security model |

## 5. Locking

Live's own lock already hides video immediately on manual lock (Ctrl+L), idle, OS lock and suspend, and stops forwarding frames; it needs no server (D-L33 and SL-A01a tests). The integration adds only the unlock path and one coupling question.

| Event | Video | Profiles | Unlock |
|---|---|---|---|
| Manual, idle, OS lock, suspend on Live's computer | Hidden at once; decoders closed; camera sessions closed after 2 min locked (D4) | Hidden | Edge running: full sign-in through Edge. Edge closed: D3-a same-account unlock before `exp`, at most 5 attempts, or D3-b stay locked |
| Lease revoked (account change, unpair, Live Link disabled) | Hidden within 2 s while connected | Ended | Sign in again |
| `exp` reached | Hidden, signed out | Ended | Sign in through Edge |
| Edge workstation lock (desktop branch `revoke_all_sessions("workstation_locked")`) | Q-1: recommended to revoke Live leases on the same machine too | Q-1 | As revoked |

Lease renewal and frame delivery never count as operator activity, for Live's idle timer or Edge's (`X-SentriFace-Activity: background` on the desktop branch).

## 6. Profile summary and opening Edge

- **Search** is manual name search only (D6), at most 20 results, query at most 64 characters, through Edge's own `engine.find`.
- **Summary** is the allowlisted projection of section 4, from `engine.get_effective_person` and `_person`, then `civilian_projection`. No thumbnails until D5 approves them.
- **Open in Edge** creates an intent bound to the signed-in account. Edge has no URL routing to a profile, so Edge must consume the intent and navigate itself; another account cannot consume it. On the desktop branch the Edge window must also come to the front (D12: added after the desktop host lands, never a dependency).
- **Failure shows nothing:** busy, offline or refused gives a plain message in Live's panel, never stale data. Live caches no profile.

## 7. Viewing when Edge is unavailable

Camera viewing must never depend on Edge being up after sign-in, and must never outlast authorisation.

| Situation | Behaviour (SL-F01 6.4) |
|---|---|
| Edge closes or crashes | Video continues until `exp` with a banner giving the end time. Profiles pause. Renewal resumes when Edge returns |
| Edge restarts | The lease is checked by signature and stamp without server state; nothing visible changes |
| Exclusive restore in Edge | Video continues; profile operations answer `busy` at once (non-blocking admission) |
| Live restarts while Edge is closed | Nothing shown; sign-in impossible; **fails closed** (D3) |
| Clock moved | Expiry by monotonic time since issue with a wall-clock cross-check; a lease issued in the future is refused |

Requirements for Live itself (SL-A04, not SL-A02): the camera list, including future camera credentials, is encrypted at rest with an OS-protected key and decrypted only after a valid lease (today's prototype stores synthetic `rtsp://127.0.0.1` entries without credentials); camera workers keep running independently of the Live Link connection; nothing about the camera network passes through Edge.

## 8. Failure containment and performance risks

| Risk | Containment | Measured by |
|---|---|---|
| Live Link load slows Edge's operators | Own thread pool of 2, never Edge's 8 HTTP handler slots; 2 s deadline; 20 requests/s and 4 connections per client; non-blocking admission | SPEC 8.3: Edge operator p95 regression **≤ 10%** under Live Link load (SL-E01) |
| Live video slows Edge on the same computer | Separate processes; Live's decoding in Chromium's GPU process; Live's camera workers bounded | **≤ 15%** Edge interaction latency regression with Live playing (SL-A01 target, SL-E02/E03). Issue #5 quotes only this figure; both apply, to different loads |
| A malformed or hostile client | Length-limited canonical JSON, signature on every request, fuzzing | SPEC N-8, N-9 |
| Edge stops or restarts | Lease continues; listener starts after Edge readiness and closes first at shutdown | SPEC section 6 |
| Live crashes | Edge unaffected; lease is memory-only and dies with Live | SPEC section 6 |
| Revocation does not arrive | Renewal every 60 s recomputes the stamp; `exp` is absolute | SPEC A-5 |
| Memory on an 8 GB computer running both | Live at 4 × 1080p measured 362.8 MiB on the M3; Edge's own footprint with recognition models is not measured here | Physical, section 10 |
| Profile search at scale | Edge's own search; p95 ≤ 100 ms at 10,000 synthetic persons | SPEC 8.3 |

## 9. Independent prototypes

Each prototype answers one question, runs with synthetic data only and leaves Edge unmodified. They can run in this order; P1 and P2 need no Edge checkout at all.

| ID | Question | Scope | Exit criterion | Where |
|---|---|---|---|---|
| P1 | Does the transport admit only the current OS user on this machine? | Named pipe with the SDDL DACL and `PIPE_REJECT_REMOTE_CLIENTS` (Windows); `0600` socket in a `0700` directory with peer-UID check (macOS); a stub server | SPEC N-1, N-2 (owner hardware, isolated network), N-10, N-11 refused 100% | Hosted runners for functional checks; owner Windows PC for N-2 |
| P2 | Is the lease and its state machine correct on its own? | Lease encoding, Ed25519 signing, stamp, monotonic expiry, renewal, revocation, Live's signed-out/active/locked machine driven by it; fuzzed frames | SPEC A-4, N-5 to N-8, clock scenarios | Container and hosted runners |
| P3 | Can Edge check credentials without ending the Edge window session? | Harness adapter importing pinned Edge (`dev` `94a7eca0`, desktop `ce7ba2bc`) without modifying it | `test_one_window_auth.py` behaviour unchanged; A-3 lockout shared; or **BLOCKED (needs Edge change)** recorded with the exact function needed | Container, then Windows 11 and M3 |
| P4 | Does the projection leak anything? | `profile_search` and `profile_summary` on F-small, F-1k, F-10k under Civilian, Defence and unenforced | SPEC A-6, 7.5 scans clean; latency thresholds | Functional on hosted; latency on Windows 11 and the M3 |
| P5 | Does Edge stay responsive? | Edge operator requests with Live Link load, then with Live playing four cameras | ≤ 10% and ≤ 15% respectively | Windows 11 and the M3 only |
| P6 | Does lock coupling work? | Live OS lock, Live idle lock, Edge workstation lock on the desktop pin (Q-1), unlock paths D3-a and D3-b | Section 5 table; recorded, Q-1 not judged | Windows 11 |

P1 to P6 together are SL-E01. Their harness lives under `experiments/sl-a02/`, outside the application and the kit.

## 10. Decisions that wait for physical qualification (SL-A01b)

| Decision | Waits for |
|---|---|
| Whether four 1080p main streams or grid substreams are the default on Windows integrated graphics | Windows Complete full matrix and substream results |
| H.265 policy (D7: hardware only, else H.264 substream) | Hardware-only H.265 with GPU Video Decode counters on Windows; the open M3 stamp-miss cause |
| The co-residence budget for P5 (how much CPU and memory Live may use next to Edge) | Windows one-hour and 24-hour memory; whole-computer load during the runs |
| Whether an 8 GB computer can run Edge and Live together | Live on the M3 measured; Edge's footprint and the Windows 8 GB reference PC (D17) |
| Reference Windows hardware (D17) | The owner's PC is AMD; the Intel reference is still open |
| Renewal cadence (60 s) and its cost | P2 on physical hardware during a 24-hour run |

## 11. Changes that would need separate Edge authorisation (gate G3)

None of these is made by SL-A02. Each would be a separately approved Edge issue with its own tests and documentation, and none may weaken an existing Edge guarantee.

| Change in Edge | Why | Edge area |
|---|---|---|
| A credential check that verifies, counts failures and audits without issuing a session | Live sign-in must not end the Edge window session | `auth.py` (`login`, `_issue_session`) |
| A Live Link listener (named pipe, Unix socket) with its own thread pool, started after readiness and closed first | The channel itself | Edge backend lifecycle, `api_server.py` `create_server` |
| A non-blocking shared admission (`try_shared`) on `OperationGate` | Answer `busy` during exclusive restore instead of waiting | `api_server.py` |
| Lease signing key derivation and custody | Production key storage; the harness derives one from the fixture's storage key only | Edge key management (pattern of `form_drafts._recipient`) |
| Revocation hooks on account change, unpair, Live Link disabled, restore and, if Q-1 is yes, workstation lock | Push revocation within 2 s | `auth.py` `update_user`, `reset_password`, `revoke_all_sessions` (desktop branch) |
| Pairing and enable/disable controls for administrators, with audit | D11, D14 | Edge settings UI and `auth_audit` |
| Consuming an "Open in Edge" intent and bringing the window forward | Edge has no profile routing | Edge frontend; desktop host after it lands (D12) |
| Classifying Live Link traffic as background activity | Renewal must never extend Edge's idle clock | Request classification (`operator_activity` on the desktop branch) |

## 12. Sequence and gates

1. Owner approves SL-A02 and answers or defers D1 to D3, D5, D11, D12, Q-1 and Q-2 (G0 for this step).
2. P1 and P2 (no Edge needed). Then P3 and P4 against the read-only pins. Functional and negative results on hosted runners and the container.
3. After SL-A01b's physical runs: P4 latency, P5 and P6 on Windows 11 and the M3.
4. G2 report: every SPEC threshold PASS or FAIL, zero negative-test admissions, the exact Edge changes from section 11 that the results require.
5. G3: the owner decides on a separate Edge issue (SL-A03). Live Link stays out of the product until then; SL-A04 builds the Live side only after G3.

Stop conditions are those of SPEC section 9. Effort: SPEC section 11.
