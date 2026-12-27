# SL-A02 · Integration experiment specification (proposal only)

[Edge integration](EDGE_INTEGRATION.md) · [SL-F01 sections 4 to 6, 9 and 10](research/SL-F01/SentriFace-Live-SL-F01-Feasibility-Report.md#4-source-level-findings-on-edge-integration) · [Roadmap](ROADMAP.md)

> **Proposal only. Not approved and not implemented.** This page specifies the SL-A02 experiment that would run SL-E01 from SL-F01. Nothing here authorises Live Link, pairing, authentication, profile access, recognition or any production integration. Edge is not modified by SL-A02. Owner decisions D1 to D18 from SL-F01 are still open; where this page needs one, it names the recommended default and marks it as an assumption.

Written 27 December 2026 on PR #11. Edge was re-checked read-only the same day (section 2).

## 1. Objective and outcome

SL-A02 answers one question with measurements: **can a small, separate local channel give Live bounded, revocable authorisation and a minimal profile projection from Edge without weakening any Edge guarantee?**

The experiment produces:

- A throwaway harness in this repository under `experiments/sl-a02/` (not shipped, not in the kit).
- Sanitized JSON results, a report and verdicts for every threshold in section 9, on Windows 11 and the M3 (hosted runners may run the functional and negative tests, never the latency verdicts).
- A go or no-go recommendation for gate G2, and a draft of the separately approved Edge issue for gate G3.

It does not produce a product feature. The harness is deleted or archived after G2.

## 2. Edge assumptions, re-checked read-only

Checked against the Edge repository on GitHub. The local Edge checkout was not modified.

| Item | State at check | Effect on SL-A02 |
|---|---|---|
| Edge `main` | `8b85d71c`, unchanged since SL-F01 | — |
| Edge `dev` | `94a7eca0`, unchanged since SL-F01 | SL-A02 pins this revision. Every SL-F01 permalink still applies |
| `auth.py` at dev | `SESSION_HOURS = 8`, `SESSION_IDLE_MINUTES = 30`, `login()` calls `_issue_session()` which ends every other session (F-03, F-04) | Still blocking for naive reuse. The harness must never call `login()` |
| `api_server.py` at dev | `MAX_HTTP_HANDLERS = 8`, `OperationGate` without `try_shared`, `create_server(host, port, data_dir, runtime, …)`, `PASSIVE_AUTH_ENDPOINTS` only covers status and window | Harness adds a non-blocking shared admission wrapper of its own (section 4.4) |
| `licensing/profile.py::civilian_projection` | Present at dev | Every harness response passes through it (F-17) |
| `scripts/create_synthetic_installation_fixture.py` | Present at dev | Fixture source (section 5) |
| `integration/standalone-desktop` | `ce7ba2bc`, 53 commits ahead of dev. Contains the desktop host: PRs #240, #253, #262 and #263 merged there, **not into dev** | Live must not depend on it (D12 default). It is the second pin in the matrix, because it changes three facts below |
| Desktop branch: launch proof | `DesktopRequestHandler` refuses any request without the 256-bit `X-SentriFace-Desktop` proof, exact loopback `Host` and empty or exact `Origin` | Confirms F-10: Live cannot reach Edge's HTTP API in desktop mode, and must not try |
| Desktop branch: `revoke_all_sessions(reason)` with `workstation_locked` and `desktop_recovered` | Edge ends every session when its host sees the computer lock | Live leases are separate from Edge UI sessions. Whether an Edge workstation lock should also revoke Live leases is a new owner question (Q-1, section 10). Live already hides video on its own OS lock |
| Desktop branch: `operator_activity()` and `X-SentriFace-Activity: background` | Polling no longer extends the idle clock | Live Link renewal must never count as Edge operator activity, in both pins |
| Phase 2 (`integration/phase2-recognition`, PR #266 open) | Recognition work, separate branch | Out of scope. SL-A02 never calls recognition |

## 3. Scope

**In scope:** a harness process that imports an unmodified, pinned Edge checkout, starts `create_server(runtime="dev")` on a synthetic data directory, and runs a prototype Live Link listener in the same Python process. A Node client in the harness (not in `app/`) plays the Live side. Synthetic records only.

**Out of scope:** any change to Edge source, Edge tests or Edge data formats; any change to the shipped Live application, kit or worker; real accounts, photographs, biometric records or cameras; recognition, embeddings and sightings; packaging, signing, installers or releases; production key storage.

**Isolation:** each run uses a disposable OS user profile or temporary home, a fresh temporary data directory, and a temporary keyring backend (Edge's tests already use one). The harness refuses to start if the data directory already contains a non-synthetic library (fixture marker missing).

## 4. Interfaces

### 4.1 Transport

| Platform | Transport | Required properties (each is a test in section 8) |
|---|---|---|
| Windows 11 | Named pipe `\\.\pipe\SentriFaceLive-SLA02-<run-id>` created with `CreateNamedPipeW` via `ctypes` | DACL from SDDL: current user SID full access, `NT AUTHORITY\NETWORK` denied, no Everyone or Anonymous ACE. `PIPE_REJECT_REMOTE_CLIENTS`. `FILE_FLAG_FIRST_PIPE_INSTANCE` |
| macOS | Unix socket in a per-run `0700` directory under the user's temporary directory | Socket mode `0600`. Peer UID checked with `getpeereid` (`LOCAL_PEERCRED`) |
| Control only | Loopback TCP on an OS-assigned port | Latency comparison only. Never used for authorisation tests |

Edge's socket guard allows `AF_UNIX` and named pipes are not sockets (F-22), so no Edge network guarantee changes. The harness verifies this (N-12).

### 4.2 Framing

- Length-prefixed (4-byte big-endian) canonical JSON: UTF-8, sorted keys, no floats, no duplicate keys.
- Request ≤ 64 KiB, response ≤ 128 KiB. Larger frames close the connection with `too_large`.
- First message is `hello {proto: {major: 1, minor: 0}, cid, nonce_c}`; server answers `{proto, nonce_s, server_key_id}`. Unknown major closes with `unsupported_protocol`.
- Every later request carries `seq` (strictly increasing per connection), `lease` (except `pair` and `sign_in`) and `sig`: Ed25519 by the client key over `nonce_s ‖ seq ‖ op ‖ canonical(args)`. Replays, gaps or reordering close the connection.

### 4.3 Operations

Same table as SL-F01 section 5.3, narrowed for the experiment:

| Operation | Capability (D1 default, assumed) | Returns | Notes |
|---|---|---|---|
| `pair_begin` / `pair_confirm(code)` | Harness stands in for an Edge administrator action | Server public key, client key ID | Short code shown on both sides. Pairing state is in memory for the run only |
| `sign_in(username, password)` | Any enabled account | Lease or reason | Uses a credential-check path that reuses Edge's Argon2id verify, lockout counter and `auth_audit`, **without** `_issue_session` (section 4.5) |
| `renew(lease)` | Lease holder | New lease with the same `exp`, or reason | Recomputes the account stamp |
| `subscribe` | Lease holder | Stream of `revoked {reason}` | Push on account change, Live Link disabled, unpair, restore |
| `profile_search(q)` | `view` | ≤ 20 `{person_id, display_name}` | Through `engine.find(q, rank_country=…)`. Query ≤ 64 characters |
| `profile_summary(person_id)` | `view` | Projection of section 4.6 | Through `engine.get_effective_person` and `_person`, then `civilian_projection` |
| `profile_thumbnail(person_id)` | `view` plus D5 approval | ≤ 32 KiB JPEG | **Off by default.** Fixture portraits are geometric images, never photographs |
| `open_in_edge(person_id)` | `view` | `intent_id` | Harness records the intent only. No Edge UI change |

No operation writes identity, evidence, notes, recognition data or camera data.

### 4.4 Server side

- Own thread pool of 2. Never shares Edge's 8 HTTP handler slots.
- Admission is non-blocking: the harness wraps `OperationGate` and returns `busy` immediately during exclusive restore or shutdown, rather than waiting.
- 2 s per-request deadline, 20 requests per second per connection, 4 concurrent connections.
- The listener starts after Edge readiness and closes first during shutdown.

### 4.5 Authorization and lease

The lease follows SL-F01 section 6.3 exactly: `v, lid, cid, uid, username, display_name, caps, profile, edition, library, iat, exp (= iat + 8 h), idle_minutes (30), renew_s (60), stamp`, Ed25519 signed.

- Signing key: in the harness, an Ed25519 seed derived as `hmac.digest(storage_key, b"sentriface/live-lease/v1", "sha256")` from the fixture's temporary storage key, matching the `form_drafts._recipient` pattern (F-20). Production key custody is an SL-A03 question.
- Stamp: `HMAC(lease key, user_id ‖ password_hash ‖ roles ‖ disabled ‖ updated_at)`, recomputed on every renewal so changes made while Edge was closed revoke at the next renewal.
- Live keeps the lease in memory only. Nothing is written to disk.
- Renewal and frame delivery are never operator activity, for Live's idle timer or for Edge's.

Credential check: the harness calls Edge's own password verification and lockout bookkeeping through a small adapter that does not issue an Edge session. If that cannot be done without modifying Edge, the experiment records **BLOCKED (needs Edge change)** for sign-in and continues with a harness-issued lease for the remaining tests. This is the main expected finding for G3.

### 4.6 Profile projection

Included: effective `person_id`, display name, lifecycle state (Active or Archived), tags, and under Defence only Rank and Country (D5 default, assumed). Excluded always: embeddings, sightings, notes, relationships, change and management history, file paths, media URLs and the page token. The projection is an allowlist built from `_person`, then passed through `civilian_projection` when the profile is Civilian.

### 4.7 Revocation

| Trigger | Mechanism | Target |
|---|---|---|
| Account disabled, roles changed, password reset or changed, emergency reset | Push `revoked`; renewal also fails on stamp mismatch | ≤ 2 s while connected |
| Live Link disabled or unpaired | Push, then connection closed | ≤ 2 s |
| Exclusive restore completes | Push `recheck`; next renewal recomputes stamps | Next renewal |
| Change made while Edge is closed | Detected at next renewal after Edge returns | ≤ 60 s after Edge returns |
| Lease `exp` | Live hides video and signs out by its own timer | At `exp` |

## 5. Synthetic fixtures

| Fixture | Source | Contents |
|---|---|---|
| F-small | `scripts/create_synthetic_installation_fixture.py` from the pinned Edge checkout, run unmodified into a temporary directory | Edge's own synthetic installation |
| F-1k, F-10k | Harness generator, fixed seed | 1,000 and 10,000 persons with generated names (syllable generator, no real-name lists), tags, lifecycle states, Rank and Country from a fixed synthetic vocabulary, and geometric 64×64 images as portraits |
| Accounts | Harness generator | One account per role, plus one disabled, one with `must_change_password`, one locked out |
| Profiles | Edge development profile simulation (F-16) | Civilian, Defence and unenforced, each only in an unpackaged checkout with licensing unenforced |

Every fixture writes a marker file and a manifest with seed, counts and SHA-256. Results record the manifest hash. No fixture contains a photograph or a real name list.

## 6. Outage and lifecycle behaviour to observe

Each row is a scripted scenario. Expected behaviour comes from SL-F01 section 6.4; D3 and D4 use their recommended defaults as assumptions.

| Scenario | Expected video (simulated tile) | Expected profiles | Recorded |
|---|---|---|---|
| Edge process killed | Continues until `exp`, banner with end time | Paused | Time to detect, banner time |
| Edge restarted | Continues | Resume after renewal | Time to resume, signature verified without server state |
| Exclusive restore | Continues | `busy` | Edge operator latency during restore |
| Account change while connected | Hidden ≤ 2 s | Ended | Propagation time |
| Account change while Edge closed, then Edge returns | Hidden at next renewal | Ended | Detection time |
| OS lock or suspend on Live's machine | Hidden at once | Hidden | Uses the existing Live lock path |
| Edge workstation lock (desktop pin only) | Q-1: recorded, not judged | Q-1 | Whether Live notices at all |
| Live restarted while Edge closed | Nothing shown, sign-in refused | — | Fails closed |
| Wall clock moved ±2 h | Expiry by monotonic time with wall-clock cross-check | — | Lease issued in the future refused |

## 7. Security boundaries

Each boundary is a hard test; any admission is a stop condition.

1. Edge source tree unchanged: `git status --porcelain` empty and the pinned revision verified before and after every run.
2. Live never reads Edge's database, keys, cookies, page token or desktop proof. The client side has no file access to the data directory (separate temporary user or path not passed).
3. Edge's one-session rule holds: a Live `sign_in` never ends the Edge window session (`tests/test_one_window_auth.py` behaviour re-run unchanged against the harness process).
4. No new TCP listener in Edge's process except the control candidate, which is off for every authorisation test.
5. Every response passes through `civilian_projection` under Civilian. Rank and Country never appear in Civilian results (scan of all responses).
6. No recognition, embedding or image-analysis call is reachable from Live Link (import and call trace).
7. Logs contain no passwords, leases, keys, names or images (pattern scan with the Live sanitizer plus a lease-shaped token scan).

## 8. Acceptance tests

### 8.1 Functional

| ID | Test |
|---|---|
| A-1 | Pair with the correct code; pairing with a wrong code fails and is rate limited |
| A-2 | Sign in for each role; capabilities in the lease match D1 defaults |
| A-3 | Disabled, locked-out and `must_change_password` accounts refused with reason codes; lockout counter shared with Edge |
| A-4 | Renewal keeps `exp`; 500 renewals do not extend it |
| A-5 | Each revocation trigger in section 4.7 meets its target |
| A-6 | Search, summary and thumbnail (when enabled) return exactly the allowlisted fields under Civilian, Defence and unenforced |
| A-7 | Each outage scenario in section 6 shows the expected behaviour |
| A-8 | Edge window session remains signed in across Live sign-in, renewal and revocation |
| A-9 | `open_in_edge` creates an intent bound to the same account; another account cannot consume it |

### 8.2 Negative (100 % must be refused)

| ID | Test |
|---|---|
| N-1 | Second OS user opens the pipe or socket |
| N-2 | Remote pipe open from another machine (Windows, isolated network only, owner hardware) |
| N-3 | Unpaired client key |
| N-4 | Correct lease, wrong client key |
| N-5 | Replayed request (same `seq`), reordered `seq`, request from another connection's nonce |
| N-6 | Expired lease, lease with `iat` in the future, lease with tampered field, lease signed by another key |
| N-7 | Tampered stamp |
| N-8 | Oversized frame, truncated frame, invalid UTF-8, duplicate keys, floats, deep nesting |
| N-9 | 10,000-message structured fuzz (fixed seed): no crash, no admission, Edge still responsive |
| N-10 | Unknown protocol major |
| N-11 | Rate limit and connection limit exceeded |
| N-12 | Edge offline guard still refuses a non-loopback connection from the harness process |
| N-13 | Search query injection (SQL-like, wildcard, 10 KiB string) refused or bounded |

### 8.3 Measurements and thresholds

From SL-F01 SL-E01, unchanged:

| Measurement | Threshold |
|---|---|
| `profile_search` p95 at F-10k | ≤ 100 ms |
| `profile_summary` p95 at F-10k | ≤ 100 ms |
| `profile_thumbnail` p95 | ≤ 150 ms |
| Revocation while connected | ≤ 2 s |
| Edge operator request p95 regression under Live load | ≤ 10 % |
| Negative tests refused | 100 % |
| Edge one-window behaviour | Unchanged |

Five repetitions with warm-up excluded, fixed seeds, exact Edge and Live revisions, OS build and hardware recorded. Verdicts follow D-L30: any FAIL is FAIL, missing mandatory evidence is PARTIAL. Hosted runners may record functional and negative results; latency verdicts need Windows 11 and the M3.

## 9. Stop conditions

- Any negative test admitted.
- Any Edge guarantee would need relaxing, or the experiment needs an Edge source change to proceed (record BLOCKED and the exact change for G3 instead of making it).
- Live sign-in disturbs the Edge window session.
- A fixture or log contains a non-synthetic record.

## 10. Owner decisions needed before SL-A02 starts

| ID | Question | Recommended default |
|---|---|---|
| Approve | Run SL-A02 at all, with Edge dev `94a7eca0` and the desktop branch `ce7ba2bc` as read-only pins | Yes, read-only |
| D1 | Roles for viewing, summaries and configuration | `view` views; `administer` configures |
| D2 | Lease expiry; configuration while Edge is closed | 8 h; no |
| D3 | Offline unlock and Live restart while Edge is closed | D3-a unlock; restart fails closed |
| D5 | Summary fields; thumbnails | Name, state, tags, Defence Rank and Country; thumbnails off |
| D11 | Pairing | Disabled by default, administrator confirms a short code |
| D12 | Dependency on the desktop host | None. Test both pins |
| Q-1 (new) | Should an Edge workstation lock (`revoke_all_sessions("workstation_locked")` on the desktop branch) also revoke Live leases on the same machine? | Yes when connected; it is the same unattended screen |
| Q-2 (new) | May the harness add a credential-check adapter that imports Edge internals without modifying Edge files? | Yes for the experiment; production needs an Edge issue (G3) |

## 11. Effort and exit

About 5 to 7 engineer-days [ASSUME], plus owner hardware time for latency and N-2. Exit is a G2 recommendation and, if positive, a draft Edge issue listing the exact Edge changes (credential-check path without session issue, lease key derivation, revocation hooks, `try_shared`, listener lifecycle) for separate approval. Live Link stays unimplemented in the product until G3.
