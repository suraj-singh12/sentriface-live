# SentriFace Live · SL-F01 technical feasibility study

| | |
|---|---|
| **Document** | SL-F01 · research and architectural planning only |
| **Date** | 26 December 2026 (repository state refreshed 03:22 UTC) |
| **Prepared by** | Kiro, one agent, acting as architect, multimedia engineer and security reviewer |
| **Status** | Proposal. Nothing here is approved, implemented, merged, released or measured unless stated |
| **Edge baseline** | `main` [`cf8aec1b`](https://github.com/suraj-singh12/sentri-face-edge/tree/cf8aec1ba137341b304b7fa53b152ae52c637d8f) · `dev` [`94a7eca0`](https://github.com/suraj-singh12/sentri-face-edge/tree/94a7eca0d79e3409bd0bea562890893ff58cf2ac) · desktop proposal PR #240 head [`6cc9c3c4`](https://github.com/suraj-singh12/sentri-face-edge/tree/6cc9c3c46003360e8bc741bef231b9ff2177fc23) |
| **Companion** | [Live repository handoff](live-repo-seed/docs/HANDOFF.md) and [project state](live-repo-seed/docs/PROJECT_STATE.md) |

## How to read the evidence labels

Every material claim carries one label.

| Label | Meaning |
|---|---|
| **[DOC]** | Documented capability in Edge records or a primary external source. Not re-verified by execution here |
| **[SRC]** | Inspected implementation or test at the cited revision |
| **[MEAS]** | Measured evidence that already exists, with its source. **This study measured nothing new** |
| **[ASSUME]** | Assumption that an experiment or owner must confirm |
| **[PROP]** | Unverified proposal made by this study |

Targets such as 100 ms p95 profile retrieval, 500 ms video latency and 24-hour endurance are **proposed targets**, not results.

---

## 1. Executive verdict

**SentriFace Live is feasible as an independent companion on the same Windows computer, without weakening any Edge guarantee, provided three Edge-side additions are approved and three technical unknowns pass experiments.** [PROP]

1. **Camera networking stays out of Edge entirely.** Live runs its own executables. A separate, per-camera ingest worker is the only process that touches the camera network. Edge's process-wide socket guard, loopback-only bind and per-executable outbound firewall block stay unchanged. [SRC] [PROP]
2. **Integration uses a new, disabled-by-default "Live Link" inside the Edge backend over a per-user named pipe (Windows) or Unix domain socket (macOS development).** It is not HTTP and has no TCP listener, so web pages and other machines cannot reach it. The OS restricts it to the current user. Mutual key authentication from an administrator-approved pairing and a signed authorization lease gate every request. It works identically in Edge browser mode and the proposed #240 desktop mode, because both run the same Python backend. [PROP]
3. **The conflict between central account authority and continued viewing is resolved by a bounded, Edge-signed, memory-only lease.** Edge alone verifies the password and issues the lease. While Edge runs, Live renews every 60 s and Edge pushes revocation. When Edge is unavailable, video continues only until the lease's absolute expiry, which by default matches Edge's existing 8-hour session limit. Profiles and navigation pause. Locking always hides video. Restarting Live while Edge is closed fails closed. [PROP]
4. **The recommended media pipeline is an Electron host that reuses the #240 hardening patterns, React, Mantine and the r4 design tokens, a sandboxed per-camera ingest worker that forwards encoded H.264/H.265 access units without decoding them, and hardware decoding through WebCodecs in Chromium's sandboxed GPU process.** USB and capture devices use Chromium's own capture stack. No video is written to disk. [PROP]

**Three blocking unknowns** must be resolved by experiments before implementation:

| ID | Unknown | Experiment | If it fails |
|---|---|---|---|
| U-1 | Does Electron 45.x expose **hardware H.265** decoding through WebCodecs on the target Windows iGPUs and the Apple M3? Chromium has no software HEVC decoder [DOC] | SL-E02 / SL-E03 | Require H.264 substreams, or add a worker-side hardware decoder (alternative A2) |
| U-2 | Which ingest engine is compatible and robust with real cameras: Rust `retina`, FFmpeg `libavformat` (demux only) or GStreamer `rtspsrc`? | SL-E02 / SL-E04 | Pick the next engine. Isolation design is unchanged |
| U-3 | Do 4 × 1080p streams plus a running Edge fit the 8 GB M3 and a reference Windows iGPU PC within the proposed latency, smoothness and memory targets? | SL-E03 | Use substreams in the grid and the main stream only in fullscreen, or lower the supported camera count |

**Edge changes are required and need separate approval.** Edge's sign-in deliberately ends every other session for any account ([`_issue_session`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L512-L537), tested by [`test_a_new_sign_in_ends_every_other_session_for_any_account`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/tests/test_one_window_auth.py#L68)). [SRC] Live therefore cannot reuse the ordinary Edge login without signing out the Edge operator. It needs a credential check that issues a lease instead of a UI session. Edge also has no deep-link route to a profile. Navigation needs a small, user-bound "open profile" intent. [SRC]

**Recommendation.** Approve the architecture direction for experimentation only. Run **SL-E02 and SL-E03 first** as one bounded assignment on synthetic streams, because media is the larger technical risk. Then run SL-E01 against an unmodified, pinned Edge checkout. SL-E04 needs owner hardware and cameras. Section 13 defines the assignment.

---

## 2. Verified repository baseline

### 2.1 Revisions and live state

All values were read from GitHub and `git` on 26 December 2026 at about 03:22 UTC. [SRC]

| Item | Exact state | Notes |
|---|---|---|
| `main` | `cf8aec1ba137341b304b7fa53b152ae52c637d8f` · 25 Dec 2026 · "Promote the live project tracker and continuity procedure (#234)" | Tree `dbd1dd62`. Last CI ran only the documentation routing check |
| `dev` | `94a7eca0d79e3409bd0bea562890893ff58cf2ac` · 26 Dec 2026 · "Select Civilian or Defence in source development (#245)" | Tree `c1150bdf`. Post-merge dev CI passed backend on Ubuntu, Windows and macOS, frontend, browser smoke, `commercial-candidate` and `windows-package` |
| `main` → `dev` tree difference | 24 files, all from #245 | Includes `api_server.py`, `development_profile.py`, built UI assets |
| Application version file | `APP_VERSION = "2.0.0"` on both | Release branches carry their own version. See [release index](https://github.com/suraj-singh12/sentri-face-edge/blob/cf8aec1ba137341b304b7fa53b152ae52c637d8f/docs/RELEASES.md) |
| Latest published pilot | 3.1.0 private pilot, 19 Dec 2026, source `588f0472` | 3.2.0 unsigned pilot pending (#214). Its candidate run failed [DOC] |

### 2.2 Reconciled proposals

| Item | GitHub state | What it means for Live |
|---|---|---|
| **#236** desktop tracker (W0.5 #237, W1 #239, W2 #238) | Open. Consolidated checkpoint 25 Dec: engineering gates met on hosted runners, owner review pending | Direction for Edge is a Windows-first Electron host with a supervised Python child. Not merged or released |
| **PR #240** opt-in desktop host, idle-lock fix, draft recovery | **Open draft, `mergeable: false` (`dirty`)** against current dev. Base `c00984fe`. 12 files overlap with #245, including `api_server.py`, `run.sh`, `run.ps1` | Its head CI `6cc9c3c4` passed. It must be reconciled with #245 before any merge. Live must not depend on it landing. Its explicit statement: no Live endpoint, broker or integration was added, and a later broker "can sit beside the desktop proof without sharing it" [SRC] |
| **#242 / PR #245** Civilian or Defence development profiles | #245 **merged into dev** 26 Dec 02:36 UTC. #246 closed unmerged. **PR #247** promotion to main open, same tree as dev (`c1150bdf` verified), CI partly in progress at inspection | On dev, not on main, not released. Live must consume the Edge profile as data from Edge, never decide it |
| **PR #241, #243, #244** Phase 2 research and qualification | Open drafts in a stacked chain (#244 → #243 → #241 → #222 → #213 → #209 → #195). Research harness and records only | No dependency for Live. Live must not rely on any model, threshold or recognition change |
| **#232** Live Project Tracker Standard | Issue open. Standard landed on main and dev in `AGENTS.md` and `docs/SOP.md` (#233, #234) | Adopted for the Live repository seed |
| **#99** SentriFace Live concept | Open, labelled deferred concept (29 Nov 2026) | Earlier concept included recognition overlays. The **approved requirements in this assignment are live viewing only**. No automated identification is in scope |
| W0 desktop feasibility record `c5cc246f` | On `experiment/desktop-w0-validation` only | Its D2 record already proposed a "separate, disabled-by-default, peer-authenticated read broker" for future Live [DOC] |
| Edge and Edge Flex editions | Implemented on dev and main (`recognition_policy.edition()`), unreleased as paired editions | Live is edition-agnostic but must bind a pairing to one library and edition |

### 2.3 Documents read

`AGENTS.md`, `README.md`, `SECURITY.md`, `PRIVACY.md`, `docs/README.md`, `docs/HANDOFF.md`, `docs/PROJECT_STATE.md`, `docs/SOP.md`, `docs/RELEASES.md`, `docs/UI_UX_DESIGN.md` (design authority and r4 rules), `docs/DEVELOPMENT_MODE.md` (profiles and platform sections), `docs/RELEASE_PROCESS.md` (LGPL companion), `THIRD_PARTY_NOTICES.md`, all `user-docs/`, the #240 desktop record (`docs/desktop/README.md`, `FINDINGS.md`) and the W0 `SECURITY_AND_IPC.md` and `TECHNOLOGY_DECISION.md`. Long historical records (`ARCHITECTURE_EXPLANATION.md`, P10 to P14 phase records) were consulted only where relevant.

### 2.4 Environment constraints of this study

| Constraint | Effect |
|---|---|
| Sandbox: Amazon Linux 2023 container, x86-64, 8 vCPU, 30 GiB RAM, **no GPU, no camera, no Windows, no macOS** | No rendering, decoding, capture or hardware measurement was possible |
| No FFmpeg, GStreamer or VLC binaries. Network limited to common package registries | No synthetic streams were generated. Some primary documentation sites refused automated fetches (FFmpeg legal page, GStreamer licensing page, Electron FAQ returned HTTP 403). Those facts are cited through official mirrors or search results and marked for verification |
| Repository read-only by instruction | No Edge tests were run. Test names and code were inspected only |
| No owner hardware, CCTV cameras or Apple M3 | SL-E03 and SL-E04 remain fully pending |

---

## 3. Requirements interpretation

| # | Approved requirement | Interpretation used here | Ambiguity raised |
|---|---|---|---|
| R1 | Independent application, eventual separate repository | Separate executables, data directory, OS vault entry, installer and release cycle | Repository name and licence (deferred) |
| R2 | Live and Edge on the same computer | One OS user, one Edge library, both processes running concurrently | Multiple Windows users on one PC are isolated from each other |
| R3 | Windows production. macOS development including M3 8 GB | Windows 11 x64 is the qualification target. macOS has no production network-containment claim | Reference Windows hardware (D17) |
| R4 | Fully local. No cloud, telemetry, paid infrastructure or internet | No updater, no crash upload, no remote assets. Camera traffic stays on private ranges | — |
| R5 | Local IP CCTV, RTSP/ONVIF, USB and compatible capture devices | RTSP 1.0 over TCP first. ONVIF Profile S for discovery and stream URIs. UVC devices through the OS capture stack | Whether RTSP over UDP is allowed (D15) |
| R6 | Benchmarks at 1, 2 and 4 cameras | Each at 720p and 1080p, H.264 and H.265 | — |
| R7 | Live viewing only. No recording, audio or independent history | No frame or audio is persisted. No event log of what was seen | Operational logs only (D14) |
| R8 | Smooth video over maximum quality | Substreams in the grid, main stream in fullscreen, drop frames instead of buffering | — |
| R9 | Flexible grid and individual fullscreen | 1, 2×1, 2×2 layouts and per-tile fullscreen | Per-account or shared layout (D16) |
| R10 | Restore configured cameras after authorized sign-in | Camera set restores after a valid lease is issued | — |
| R11 | Reuse Edge's account authority | No Live accounts. Edge verifies credentials and roles | Role mapping (D1) |
| R12 | Manual and automatic locking. Hide video while locked | Manual, idle, OS lock and suspend. Decoding stops and surfaces are cleared | Keep camera sessions briefly while locked? (D4) |
| R13 | Administrators alone configure cameras | Edge `administer` capability | Offline configuration (D2) |
| R14 | Read-only profile summaries and navigation to the full profile in Edge | Manual name search in Live. A minimal Edge projection. "Open in Edge" | Fields and portraits (D5). Search only, no recognition (D6) |
| R15 | Viewing continues if Edge becomes unavailable, subject to valid authorization | Bounded lease | Lease length and offline unlock (D2, D3) |
| R16 | Latest accepted SentriFace design system | Frozen r4 tokens and Mantine components from Edge | How the design package is shared (D13) |
| R17 | Licensing deferred | Engineering redistribution checklist only | — |

---

## 4. Source-level findings on Edge integration

Permalinks use dev `94a7eca0` unless stated. `PR240` links use head `6cc9c3c4`.

### 4.1 Authentication, roles, sessions, expiry, revocation and locking

| ID | Finding | Evidence | Implication for Live |
|---|---|---|---|
| F-01 | Five fixed roles map to eleven capabilities. `view` covers reading people. `administer` covers accounts and model setup. No camera or Live capability exists | [`ROLE_CAPABILITIES`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L51-L60) [SRC] | Map Live capabilities onto existing ones (D1). Camera configuration maps to `administer` |
| F-02 | Login uses Argon2id, a dummy verify for unknown or disabled accounts, a persistent five-failure 15-minute lockout and an `auth_audit` record | [`login`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L165-L207), [`_audit`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L559-L563) [SRC] | Reuse exactly. Live sign-in shares the same lockout counter and audit table |
| F-03 | **Issuing a session ends every existing session for every account.** "Start the only session; one operator uses SentriFace at a time" | [`_issue_session`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L512-L537), [test](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/tests/test_one_window_auth.py#L68) [SRC] | **Blocking for naive reuse.** Live must never call `login()`. Edge needs a lease-issuing credential check that leaves the Edge UI session alone |
| F-04 | Sessions are in memory only, with an 8-hour absolute limit and 30-minute idle limit. They do not survive an Edge restart | [`SESSION_HOURS`, `SESSION_IDLE_MINUTES`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L24-L25), [`authenticate`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L209-L252) [SRC] | A lease must be verifiable after Edge restarts without a server-side record, so it must be signed and self-describing |
| F-05 | Account update, password reset, password change and the OS-custodian emergency reset revoke that account's sessions. A password stamp detects a reset made by another process | [`update_user`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L353-L372), [`emergency_reset_administrator`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L432-L446), [`_revoke_user_sessions`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L539-L543), [`_password_matches_session`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/auth.py#L255-L259) [SRC] | Hook lease revocation into the same points. Bind each lease to an account stamp so a renewal after Edge restarts detects changes |
| F-06 | Idle lock means the server ends the session and the interface shows "Locked to protect the records" with a fresh sign-in | [`AuthGate.endSession`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/frontend/src/components/AuthGate.jsx#L170) [SRC] | Live mirrors the behaviour and wording: lock hides video and requires reauthentication |
| F-07 | On dev, background polling (`GET /api/backups`, `GET /api/queue-progress`) still refreshes the idle clock. PR #240 fixes this with `operator_activity` and an `X-SentriFace-Activity: background` header | dev [`PASSIVE_AUTH_ENDPOINTS`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L300), PR240 [`operator_activity`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/src/sentriface/api_server.py#L299-L310) [SRC] | Live's own idle timer must count only operator input. Lease renewal and frame delivery are never activity |
| F-08 | PR #240 adds `revoke_all_sessions` and OS lock and suspend handling in the desktop host | PR240 [`revoke_all_sessions`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/src/sentriface/auth.py#L541-L547), [`powerMonitor` handlers](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/desktop/main.cjs#L88-L91) [SRC] | Reuse the host pattern in Live. Do not tie Live leases to Edge's desktop lock, because Live handles its own OS lock |

### 4.2 Browser and desktop launch security

| ID | Finding | Evidence | Implication |
|---|---|---|---|
| F-09 | Browser mode binds IPv4 loopback only on fixed port 8765, checks loopback `Host`, exact `Origin` and a per-launch page token, and uses an `HttpOnly SameSite=Strict` cookie | [`create_server`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L3871-L3893), [`_valid_host`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L1135-L1150), [`_valid_session`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L1182-L1186), [`_set_auth_cookie`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L1317-L1318) [SRC] | The page token is injected into `index.html` for any loopback caller ([`_serve_index`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L3562-L3573)). It defends browsers, not local processes. **Live must not reuse it** (browser-secret reuse is excluded) |
| F-10 | Desktop mode (PR #240) uses an OS-assigned port and refuses every request without a 256-bit launch proof delivered only over the inherited stdout pipe, before routing | PR240 [`DesktopRequestHandler`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/src/sentriface/desktop_service.py#L47-L91), [`readiness_record`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/src/sentriface/desktop_service.py#L98-L108), [`port=0`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/src/sentriface/desktop_service.py#L201) [SRC] | Live cannot and must not reach Edge's HTTP API in desktop mode. Any integration needs its own channel. This confirms the W0 recommendation |
| F-11 | The desktop renderer has no preload and no IPC. An in-memory partition, request policy, permission denial and profile sweep are implemented and tested | PR240 [`webPreferences`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/desktop/main.cjs#L267-L268), [`requestAllowed`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/desktop/lib/policy.cjs#L25), [`sweepProfile`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/desktop/lib/profile.cjs#L35) [SRC] | Directly reusable in Live. Live needs one deviation: a minimal, typed preload bridge, because Live has no HTTP backend to talk to (section 8.4) |

### 4.3 Profile read paths, permission checks and navigation

| ID | Finding | Evidence | Implication |
|---|---|---|---|
| F-12 | Authorization is a central path-to-capability map. Unlisted `GET` paths need `view`. Failures are logged as `authorization-denied` | [`_required_capability`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L333-L410), [`_reject_user_authorization`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L1225-L1271) [SRC] | Live Link should use its own small operation-to-capability table with the same default-deny style |
| F-13 | `GET /api/find` searches through `engine.find(q, rank_country=…)`. `GET /api/person` returns the **entire** profile: embeddings, notes, sightings, relationships, changes and management history | [`/api/find`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L1483-L1494), [`/api/person`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L1528-L1652) [SRC] | Far too much for Live. Reuse `engine.find`, `engine.get_effective_person` and [`_person`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_payloads.py#L99-L126) to build a new minimal projection |
| F-14 | Portraits come from a representative crop path and are served through `/media` with the page token | [`_representative_image`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_payloads.py#L1018-L1032) [SRC] | If portraits are approved (D5), Edge sends a downscaled JPEG of bounded size. Live never receives a path |
| F-15 | The interface has **no URL routing**: no hash, query or history handling. Profiles open through in-app state with `peopleOpen(personId)` | `grep` found no `location.hash`, `popstate` or `pushState` in `frontend/src`. [`peopleOpen`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/frontend/src/hooks/usePeopleController.js#L66) [SRC] | "Open in Edge" needs an Edge-side navigation intent bound to the signed-in account, then `peopleOpen` after operator confirmation |

### 4.4 Civilian/Defence and Edge/Flex restrictions

| ID | Finding | Evidence | Implication |
|---|---|---|---|
| F-16 | A verified licence decides Civilian or Defence. In source development, `--profile` simulates it only in an unpackaged Git checkout with licensing unenforced | [`require_eligible`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/development_profile.py#L23-L44), [`rank_country`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/licensing/authority.py#L62-L63), [tests](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/tests/test_development_profile.py#L104-L130) [SRC] | Live never chooses a profile. The lease carries Edge's effective profile for display only |
| F-17 | Every JSON response passes through `civilian_projection` when the profile is Civilian, removing Rank, Country and derived facets | [`_json`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L3575-L3589), [`civilian_projection`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/licensing/profile.py#L39-L58) [SRC] | Live Link responses must go through the same function. Reuse, do not reimplement |
| F-18 | Edition is a build constant (`source`, `edge`, `flex`). A library is admitted only by its original edition | [`edition`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/recognition_policy.py#L21-L24), [`admit`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/recognition_policy.py#L39-L52) [SRC] | Edition only affects recognition files. Live works with both. A pairing records library and edition and refuses a mismatch |

### 4.5 Database, encryption, model and media custody

| ID | Finding | Evidence | Implication |
|---|---|---|---|
| F-19 | A non-blocking OS lock gives one process ownership of a data directory | [`InstanceLock`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/runtime_hardening.py#L21-L53), [test](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/tests/test_runtime_hardening.py#L30) [SRC] | Direct database access by Live is both excluded and mechanically refused |
| F-20 | The master key lives in the OS vault under service `SentriFace Edge storage`. SQLCipher protects the database. AES-256-GCM protects media and logs. Sub-keys are derived with `hmac.digest(storage_key, label, "sha256")` | [`KEYRING_SERVICE`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/secure_storage.py#L18), [`load_or_create_master_key`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/secure_storage.py#L147-L170), [`_recipient`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/form_drafts.py#L13-L14) [SRC] | Derive the lease-signing key inside Edge the same way. Live gets only the public key. Live uses its own vault entry and never reads Edge's |
| F-21 | Edge already ships an LGPL FFmpeg plugin inside OpenCV and has a verified LGPL corresponding-source process | [`THIRD_PARTY_NOTICES.md`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/THIRD_PARTY_NOTICES.md#L42), [LGPL companion](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/docs/RELEASE_PROCESS.md#lgpl-companion) [DOC] | Reuse the compliance pipeline for Chromium's FFmpeg and any FFmpeg or GStreamer component in Live |
| F-22 | Edge's network guarantees: a process-wide Python socket guard (loopback only, `AF_UNIX` allowed), a fail-closed check for an active per-executable outbound **block** rule on Windows and server-only App Sandbox on macOS | [`install_offline_guard`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/offline_guard.py#L43-L58), [`_require_loopback_address`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/offline_guard.py#L120-L126), [`_inspect_windows_firewall`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/os_network_policy.py#L60-L179), [`Install-OfflinePolicy.ps1`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/packaging/windows/Install-OfflinePolicy.ps1#L40-L50), [test](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/tests/test_os_network_policy.py#L24) [SRC] | Named pipes are not sockets and Unix sockets are allowed, so Live Link needs no change to any network guarantee. Camera traffic never passes through Edge executables, so the block rule stays exact |

### 4.6 Startup, lifecycle, restore and concurrency

| ID | Finding | Evidence | Implication |
|---|---|---|---|
| F-23 | `OperationGate` lets normal work run concurrently and gives restore exclusive access. Shutdown stops admission and drains | [`OperationGate`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L417-L478), [`graceful_shutdown`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L1096-L1110) [SRC] | Live Link reads must take the shared gate without waiting. During an exclusive restore or shutdown they return "busy" immediately. Restore triggers a lease recheck |
| F-24 | At most 8 HTTP handlers run at once | [`MAX_HTTP_HANDLERS`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/src/sentriface/api_server.py#L233) [SRC] | Live Link gets its own small pool (proposed 2 threads) so it can never starve the Edge operator |
| F-25 | Desktop mode starts the backend as a supervised child and stops it on end of input. Browser mode runs `sentriface.ui` → `api_server.main` | PR240 [`follow_host`](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/src/sentriface/desktop_service.py#L126-L141) [SRC] | Start the Live Link listener from `create_server` after readiness in both modes, and close it first during shutdown |
| F-26 | Measured desktop costs on a hosted Windows Server runner, browser then desktop: idle process tree 497 / 433 MiB, usable sign-in 2133 / 1520 ms | [PR #240 body](https://github.com/suraj-singh12/sentri-face-edge/pull/240), [acceptance record](https://github.com/suraj-singh12/sentri-face-edge/blob/6cc9c3c46003360e8bc741bef231b9ff2177fc23/docs/desktop/ACCEPTANCE.md) [MEAS by #240, not by this study] | Budget input for SL-E03. Not Windows 11, not 8 GB physical hardware |

### 4.7 Reusable components

| Component | Source | Reuse in Live | How |
|---|---|---|---|
| Argon2id verify, lockout, audit | `auth.py::AuthService.login` | Edge side | Factor a credential-check path that does not call `_issue_session` |
| Revocation points | `auth.py::_revoke_user_sessions`, `update_user`, `reset_password`, `change_password`, `emergency_reset_administrator` | Edge side | Add lease revocation alongside |
| Capability model | `auth.py::ROLE_CAPABILITIES`, `AuthUser.has` | Edge side | Map Live operations to existing capabilities |
| Civilian projection | `licensing/profile.py::civilian_projection` | Edge side | Apply to every Live Link response |
| Search and summary reads | `engine.find`, `engine.get_effective_person`, `api_payloads._person` | Edge side | Build `live_profile_summary` from these |
| Key derivation pattern | `form_drafts._recipient` | Edge side | `hmac.digest(storage_key, b"sentriface/live-lease/v1", "sha256")` as an Ed25519 seed (PyNaCl 1.6.2 already a dependency) |
| Concurrency gate | `api_server.OperationGate` | Edge side | Add a non-blocking `try_shared()` |
| Electron hardening | PR240 `desktop/main.cjs`, `desktop/lib/policy.cjs`, `profile.cjs`, `backend.cjs` | Live host | Copy with provenance into the Live repository. Same pinned runtime discipline (`desktop/runtime.json`) |
| Design system | [`theme.js`](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/frontend/src/theme.js#L7) r4 palettes and `sentriFaceTheme`, `sentriface-interface.css`, Mantine 9.3.0, React 19, `@tabler/icons-react` 3.44.0 | Live renderer | Versioned copy or shared package (D13) |
| Profile opener | `usePeopleController.peopleOpen` | Edge UI | Called by the navigation intent after confirmation |
| Firewall rule installer and verifier | `Install-OfflinePolicy.ps1`, `os_network_policy._inspect_windows_firewall` | Live installer | Same exact-rule, fail-closed pattern for Live executables |
| LGPL companion | `scripts/build_lgpl_companion_source.py`, `packaging/lgpl/` | Live release | Same verified-source process |

### 4.8 Tests that protect the boundaries Live touches

| Test | What it locks down |
|---|---|
| `tests/test_one_window_auth.py` (14 tests, e.g. L68, L160) | One session at a time. Window check-ins are not activity. **Must still pass after Live Link lands** |
| `tests/test_auth_api.py::test_backend_enforces_each_role_boundary` (L98), `test_lockout_and_last_administrator_protection` (L342) | Role boundaries and lockout |
| `tests/test_api_security.py` (L31, L47) | Non-local origins refused |
| `tests/test_os_network_policy.py` (9 tests) | Exact outbound block rule and fail-closed startup |
| `tests/test_runtime_hardening.py` (L30, L94) | Instance lock and shutdown drain |
| `tests/test_development_profile.py` (L104, L125, L316) | Civilian and Defence policy and licence precedence |
| `tests/test_edition_browser.py` | Edge and Flex operator flows |
| PR240 `tests/test_desktop_service.py`, `test_activity_classification.py`, `test_operator_drafts.py`, `desktop/test/host.test.cjs` | Launch proof, idle classification, drafts, host policy |

---

## 5. Local communication options

### 5.1 Comparison

Scores are prior assessments from inspected code and documentation, not benchmarks. 5 is best. Weighted maximum is 500. [PROP]

| Criterion (weight) | C1 Authenticated loopback API | C2 Named pipe / Unix socket into Edge backend | C3 Separate broker service | C4a gRPC over pipes | C4b Local TLS | C4c Custom URL scheme |
|---|---|---|---|---|---|---|
| Security (30) | 3: any local user and any browser page can reach a TCP port. Needs app-layer auth, Host and Origin defences and a discoverable port file | **5**: OS restricts to the user SID. Remote clients refused. Not reachable from web pages | 3: either reads Edge's database (excluded) or relays to Edge (adds a privileged hop). A Windows service raises privilege | 5, same transport as C2 | 4: still a TCP listener plus certificate lifecycle | 1: unauthenticated, any app can invoke |
| Browser and desktop compatibility (15) | 5, but desktop mode needs a second listener outside the launch-proof boundary | **5**: lives in the Python backend used by both modes | 4 | 5 | 5 | 3 |
| Complexity (15) | 4 | 3: two small OS-specific listeners, peer checks | 2 | 2: protobuf and gRPC runtimes in Python and Node | 2 | 4 |
| Latency (10) | 5 | **5** | 4 | 5 | 4 | 2 |
| Portability (10) | 5 | 4: Windows pipes and macOS sockets | 3 | 4 | 5 | 3 |
| Maintenance (10) | 4 | 4 | 2 | 3 | 2 | 4 |
| Preserves Edge guarantees (10) | 4: another listening socket inside Edge | **5**: no network surface | 3 | 5 | 3 | 4 |
| **Weighted total** | 405 | **450** | 300 | 425 | 340 | 255 |

### 5.2 Decision

**Choose C2: "Live Link", an in-process, disabled-by-default endpoint in the Edge backend.** [PROP]

| Property | Windows production | macOS development |
|---|---|---|
| Transport | `\\.\pipe\SentriFaceEdge-Live-<library-hash>` created with `CreateNamedPipeW` through `ctypes` (Edge has no pywin32, and CPython's `_winapi.CreateNamedPipe` only accepts a null security descriptor [ASSUME, verify]) | Socket in a per-user `0700` runtime directory |
| OS access | DACL from SDDL: current user SID full access, `NT AUTHORITY\NETWORK` denied, no Everyone or Anonymous. `PIPE_REJECT_REMOTE_CLIENTS`. `FILE_FLAG_FIRST_PIPE_INSTANCE` to prevent squatting. Microsoft documents that the default pipe descriptor also grants read access to Everyone and that pipes are remotely reachable when the Server service runs, so both settings are mandatory [DOC, [named pipe security](https://learn.microsoft.com/windows/win32/ipc/named-pipe-security-and-access-rights), [named pipes](https://learn.microsoft.com/windows/win32/ipc/named-pipes)] | Socket mode `0600`. Peer UID check with `getpeereid` |
| Peer identity (defence in depth) | `GetNamedPipeClientProcessId` → image path must be the installed Live executable under protected Program Files. Authenticode check once signing exists | Code-signature check of the peer in later packaging. Development accepts the source build |
| Application authentication | Mutual challenge-response with Ed25519 keys exchanged at pairing. Each message carries a sequence number and is bound to the per-connection nonce | Same |
| Messages | Length-prefixed canonical JSON. Request ≤ 64 KiB. Response ≤ 128 KiB, including one bounded thumbnail. Protocol major version negotiated and unknown majors refused | Same |
| Server side | Own thread pool of 2. `try_shared()` on `OperationGate`. 2 s per-request timeout. Per-connection rate limit, for example 20 requests per second | Same |
| Client side | Node `net.connect` in the Live main process supports both pipe and socket paths natively [ASSUME, verify in SL-E01] | Same |

**Why not C1?** It would expose a new loopback TCP surface that every local OS user and every browser tab can probe, require a discovery file and duplicate the Host, Origin and DNS-rebinding defences Edge already maintains for its HTTP API. **Why not C3?** A separate broker either needs the database, which is excluded and locked by `InstanceLock`, or relays to Edge and adds a process without adding a control. **gRPC over pipes** is credible but adds two heavy runtimes for about eight operations.

### 5.3 Operations exposed

| Operation | Capability (proposed, D1) | Edge must be running | Notes |
|---|---|---|---|
| `hello` / `pair` | Edge administrator approves in the Edge UI | Yes | Short authentication string shown in both applications |
| `sign_in(username, password)` | Any enabled account. Lease capabilities derived from roles | Yes | Same lockout and audit as Edge. Refused if `must_change_password` |
| `renew(lease)` | Lease holder | Yes | Returns a fresh lease or a revocation reason |
| `subscribe_revocations` | Lease holder | Yes | Server push on account change, Live Link disable or restore |
| `profile_search(q)` | `view` | Yes | Name search through `engine.find`. At most 20 results. Debounced |
| `profile_summary(person_id)` | `view` | Yes | Minimal projection (section 6.5) |
| `profile_thumbnail(person_id)` | `view` and owner approval (D5) | Yes | Downscaled JPEG ≤ 32 KiB, memory only in Live |
| `open_in_edge(person_id)` | `view` | Yes | Creates a navigation intent bound to the same Edge account |
| `camera_config_authorize` | `administer` | Yes (proposed, D2) | Edge records an audit entry. The configuration itself stays in Live |

No write to identity, evidence, notes or recognition exists or will be added. [PROP]

---

## 6. Authorization: central authority with continued viewing

### 6.1 The conflict

Edge is the only account authority and its sessions exist only while Edge runs (F-04). The requirement asks for camera viewing to continue when Edge is unavailable. Any viewing without Edge must therefore rely on something Edge issued earlier and that expires by itself.

### 6.2 Options compared

| Option | Continuity when Edge is down | Stale-authorization exposure | Secrets at rest in Live | Verdict |
|---|---|---|---|---|
| A. Online only. Every frame batch needs Edge | None | None | None | Fails R15 |
| B. Long-lived refresh token persisted by Live | Full, even after restarts | Days or weeks | A bearer token on disk | Rejected. Too much stale authority |
| **C. Bounded signed lease in memory, renewed while Edge runs** | Until absolute expiry | Bounded by expiry when Edge is down. ≤ renewal interval or push latency when Edge is up | None. Pairing key only | **Recommended** |
| D. Live-side copies of accounts or password hashes | Full | Unbounded | Replicated hashes | Rejected. Database replication and secret reuse |
| E. Periodic reauthentication only | Until the next prompt | Prompt interval | None | Poor usability. Still needs C for the gaps |

### 6.3 Lease specification [PROP]

| Field | Value |
|---|---|
| `v`, `lid` | Format version and random lease ID |
| `cid` | Live client key ID from pairing. Every request is signed with that key, so a copied lease alone is useless |
| `uid`, `username`, `display_name` | From Edge |
| `caps` | `live.view`, `live.profiles`, `live.configure`, derived from Edge roles at issue |
| `profile`, `edition`, `library` | Edge's effective Civilian, Defence or unenforced profile, edition and a library ID hash. Display only |
| `iat`, `exp` | `exp = iat + 8 h` (Edge `SESSION_HOURS`). Renewal never extends `exp` |
| `idle_minutes` | 30 (Edge `SESSION_IDLE_MINUTES`). Enforced by Live with a monotonic clock |
| `renew_s` | 60 |
| `stamp` | `HMAC(lease key, user_id ‖ password_hash ‖ roles ‖ disabled ‖ updated_at)`. Recomputed on every renewal, so changes made while Edge was closed (for example `sentriface-admin-reset`) revoke at the next renewal |
| Signature | Ed25519 over the canonical JSON. Private key derived inside Edge from the storage key. Live pins the public key from pairing |

### 6.4 Behaviour and failure table [PROP]

| Event | Video | Profiles and "Open in Edge" | Recovery |
|---|---|---|---|
| Sign-in succeeds | Configured cameras restore | Available | — |
| Edge closes or crashes | **Continues** until `exp`. Banner: "Edge is closed. Viewing continues until 14:32" | Paused | Reconnects automatically when Edge returns. Renewal rechecks the stamp |
| Edge restarts | Continues | Resumes after renewal | Lease signature and stamp verified without server state |
| Edge library restore (exclusive) | Continues | "Busy" | After restore, renewal rechecks accounts. A changed account revokes |
| Account disabled, roles changed, password reset or changed | **Hidden within the push latency** (target ≤ 2 s) | Ended | Sign in again |
| Administrator disables Live Link or unpairs | Hidden | Ended | Re-pair |
| Manual, idle (30 min), OS lock or suspend | **Hidden immediately.** Decoders closed, surfaces cleared | Hidden | Reauthenticate (below) |
| Unlock while Edge runs | Restores | Restores | Full sign-in through Edge |
| Unlock while Edge is down | Option D3-a: same account unlocks with a memory-only Argon2id verifier made at the last online sign-in, ≤ 5 attempts, only before `exp`. Option D3-b: stays locked until Edge returns | — | Owner decision D3 |
| `exp` reached | Hidden. Signed out | Ended | Sign in through Edge |
| Live restarts while Edge is down | Nothing shown. Sign-in impossible | — | **Fails closed** (D3) |
| Clock moved back or forward | Expiry uses monotonic time since issue plus a wall-clock cross-check | — | A lease issued in the future is refused |
| Worker or GPU process crash | Tile shows "Reconnecting". Others unaffected | Unaffected | Supervised restart with backoff |

### 6.5 Profile summary projection [PROP]

Included: effective `person_id`, display name, lifecycle state (Active or Archived; merged IDs resolve to the survivor), placeholder flag, tags, Rank and Country only under Defence, profile-updated time and an optional portrait thumbnail (D5). Excluded: embeddings, recognition details, notes, sightings, Events, relationships, management history, file paths and media IDs. The response passes through `civilian_projection` before leaving Edge.

### 6.6 State machine

```mermaid
%% id: state
stateDiagram-v2
    [*] --> NotPaired
    NotPaired --> SignedOut: Edge administrator approves pairing
    SignedOut --> Authenticating: credentials entered
    Authenticating --> ActiveOnline: Edge issues signed lease
    Authenticating --> SignedOut: refused, locked out or Edge unavailable
    ActiveOnline --> ActiveDegraded: renewal cannot reach Edge
    ActiveDegraded --> ActiveOnline: renewal succeeds
    ActiveOnline --> Locked: manual, idle, OS lock or suspend
    ActiveDegraded --> Locked: manual, idle, OS lock or suspend
    Locked --> ActiveOnline: reauthenticated through Edge
    Locked --> ActiveDegraded: offline unlock within lease (if D3-a)
    ActiveOnline --> Revoked: push or renewal refused
    Locked --> Revoked: push or renewal refused
    ActiveOnline --> Expired: absolute expiry
    ActiveDegraded --> Expired: absolute expiry
    Locked --> Expired: absolute expiry
    Revoked --> SignedOut: video hidden, lease discarded
    Expired --> SignedOut: video hidden, lease discarded
    ActiveOnline --> SignedOut: sign out
    ActiveDegraded --> SignedOut: sign out or Live restart
```

Video is visible only in **ActiveOnline** and **ActiveDegraded**. Profiles are available only in ActiveOnline.

### 6.7 Sign-in, renewal and revocation sequence

```mermaid
%% id: sequence
sequenceDiagram
    participant UI as Live renderer
    participant Host as Live host
    participant Link as Edge Live Link
    participant Auth as Edge AuthService
    UI->>Host: sign in (username, password)
    Host->>Link: mutual key handshake over user-only pipe
    Host->>Link: sign_in, signed with Live client key
    Link->>Auth: verify credentials (lockout, audit), no UI session issued
    Auth-->>Link: account, roles, stamp
    Link-->>Host: Ed25519-signed lease (exp = 8 h)
    Host-->>UI: unlocked, cameras restore
    loop every 60 s while Edge runs
        Host->>Link: renew(lease)
        Link-->>Host: fresh lease or revoked(reason)
    end
    Auth--)Link: account changed
    Link--)Host: revoked(reason)
    Host-->>UI: hide video, show sign-in
```

---

## 7. Multimedia architecture

### 7.1 Inputs and formats

| Input | Protocols and formats | Notes |
|---|---|---|
| IP cameras | RTSP 1.0 with RTP over TCP (interleaved) or UDP. Digest or Basic authentication. H.264 (RFC 6184), H.265 (RFC 7798), MJPEG (RFC 2435) | Many cameras default the main stream to H.265 and offer an H.264 substream [ASSUME, verify in SL-E04]. Vendor "smart codec" modes use long GOPs, which slow the first frame |
| ONVIF | WS-Discovery multicast probe on `239.255.255.250:3702`, then SOAP `GetProfiles` and `GetStreamUri`. Profile S covers streaming. Profile T adds H.265 and imaging [DOC, [ONVIF Profile S](https://www.onvif.org/wp-content/uploads/2019/12/ONVIF_Profile_-S_Specification_v1-3.pdf)] | Discovery needs inbound UDP responses. Keep it an administrator action. Manual address entry is primary |
| USB and capture devices | UVC through Media Foundation (Windows) and AVFoundation (macOS). YUY2, NV12, MJPEG, sometimes H.264 | Chromium's capture stack handles these in the renderer through `getUserMedia` |

Camera vendor quality varies widely. The go2rtc author's notes describe some vendors' RTSP and SDP implementations as broken or lossy [DOC, [go2rtc README](https://github.com/AlexxIT/go2rtc)]. This is why SL-E04 tests several vendors.

### 7.2 Engines and libraries

| Candidate | Role | Strengths | Concerns | Licence [DOC, verify at exact version] |
|---|---|---|---|---|
| **FFmpeg** `libavformat`/`libavcodec` | RTSP demux, decode, hardware decode (D3D11VA, VideoToolbox) | Widest camera compatibility. Used under Frigate and go2rtc | Large C attack surface. 2026 advisories include RTP depacketizer overflows and an RTSP redirect that bypasses `-protocol_whitelist` to probe internal hosts ([CVE-2026-135705](https://ubuntu.com/security/CVE-2026-135705), [CVE-2026-107698](https://ubuntu.com/security/CVE-2026-107698)) | LGPL-2.1+ unless built with `--enable-gpl` or `--enable-nonfree` ([FFmpeg licence](https://ffmpeg.org/doxygen/8.1/md_LICENSE.html)) |
| **GStreamer** `rtspsrc`, `d3d11`/`d3d12`, `vtdec` | Full pipelines with hardware decode | Mature pipeline model and good Windows D3D11 support | Plugin licensing split into good, bad and ugly sets. 2026 advisories include heap out-of-bounds writes reachable from a malicious RTSP server or SDP ([SA-2026-0088](https://gstreamer.freedesktop.org/security/sa-2026-0088.html), [SA-2026-0100](https://gstreamer.freedesktop.org/security/sa-2026-0100.html)) | Core LGPL. Some plugins GPL or patent-encumbered ([splitup](https://gstreamer.freedesktop.org/documentation/additional/splitup.html)) |
| **Rust `retina`** | RTSP client and RTP depacketization only | Memory-safe. Written for Moonfire NVR and tolerant of broken ONVIF cameras ([retina](https://github.com/scottlamb/retina)) | Small maintainer base. H.265 support level must be verified ([issue #57](https://github.com/scottlamb/retina/issues/57)) | MIT or Apache-2.0 |
| **WebCodecs** in Chromium/Electron | Decode encoded access units in the GPU process | Hardware decode with Chromium's sandboxing and patch cadence. No copies of decoded frames to JavaScript | H.265 only with platform hardware decoders. Chromium has no software HEVC decoder ([OpenIPC note](https://github.com/OpenIPC/chrome-hevc-qa/blob/master/README.md)) | Chromium notices. Electron's bundled FFmpeg includes proprietary H.264 decoding ([electron-builder #7210](https://github.com/electron-userland/electron-builder/issues/7210)), which raises a patent-licensing review item ([electron #48097](https://github.com/electron/electron/issues/48097)) |
| Media Foundation / AVFoundation directly | Native capture and decode | Best OS integration | Two native implementations to maintain | OS components |
| libVLC | Playback engine | Very broad compatibility | Decodes everything in-process. Native window embedding in Electron is awkward | Core LGPL-2.1. Modules vary |
| Qt 6 Multimedia (FFmpeg backend) | Native UI and playback | Efficient native rendering | Loses React and Mantine reuse and the Edge desktop direction | LGPL-3 or commercial |
| OpenCV `VideoCapture` (already in Edge) | Simple capture | Already shipped | No reconnection, latency or buffering control | Apache-2.0 plus LGPL FFmpeg plugin |
| live555 | RTSP client | Long-standing | C++ memory safety. Smaller ecosystem today | LGPL |

### 7.3 Reference projects: ideas to reuse versus dependencies

| Project | What it does | Reusable ideas | Production dependency? |
|---|---|---|---|
| **Frigate** | NVR with detection and recording. Live view through go2rtc, MSE preferred and WebRTC fallback, jsmpeg without go2rtc ([live docs](https://github.com/blakeblackshear/frigate/blob/dev/docs/docs/configuration/live.md), [troubleshooting](https://docs.frigate.video/troubleshooting/go2rtc/)) | Per-camera process supervision. Substream for overview and main stream for focus. Codec fallback chain. Vendor hardware-acceleration presets | **No.** Server and container oriented, recording-centric, LAN-facing web UI |
| **go2rtc** | Single-binary media router | Codec negotiation, keepalive and camera-quirk knowledge. Low-latency client flags | **No.** By default its API, RTSP and WebRTC ports are reachable from the LAN without authorization, and API access with `exec` or `echo` sources can give full control of the host ([README, Security](https://github.com/AlexxIT/go2rtc)). Usable as a test tool only |
| **MediaMTX** | Zero-dependency media server and proxy with authentication ([README](https://github.com/bluenviron/mediamtx)) | Clean path model | **Test only.** Ideal synthetic RTSP server for SL-E02. Live needs no server |
| **Moonfire NVR** | Rust NVR built on `retina` | Memory-safe ingest and broken-camera workarounds | Ideas only. Its licence and recording scope do not fit |

### 7.4 Rendering options

| Option | Latency | Smoothness control | Reuse | Security |
|---|---|---|---|---|
| **WebCodecs `VideoDecoder` → canvas in the renderer** | Lowest available in Chromium. Frames presented on arrival | Full: bounded decode queue, timestamp pacing, explicit drops | React, Mantine, Electron | Untrusted bitstream decoded in Chromium's GPU process, not in Live code |
| MSE with fragmented MP4 | Buffering adds latency. Needs live-edge tuning | Limited | Same | Same decode location. Extra remux in the worker |
| WebRTC through a local media server | Low | Good | Same | Adds listening sockets and a server (go2rtc concerns) |
| Native decode in the worker, raw frames through shared memory to WebGL | Low | Full | Same UI | Worker needs GPU access and decoders. 1080p NV12 is about 3 MB per frame, so 4 cameras at 25 fps move about 300 MB/s |
| Native UI (Qt) | Low | Full | **None** | Decoders in the application process unless split |

### 7.5 Pipeline design [PROP]

```mermaid
%% id: pipeline
flowchart LR
    Cam[IP camera<br/>untrusted] -->|RTSP over TCP| W[Ingest worker<br/>one per camera<br/>restricted, no files]
    W -->|validated access units<br/>bounded ring, drop to keyframe| H[Live host<br/>framing check only]
    H -->|transferable buffers<br/>MessagePort per camera| R[Sandboxed renderer]
    R -->|EncodedVideoChunk| G[Chromium GPU process<br/>hardware decode]
    G -->|VideoFrame| C[Canvas tile<br/>close frame after draw]
    U[USB or capture device] -->|getUserMedia, video only| R
```

| Concern | Design |
|---|---|
| Hardware decoding | WebCodecs with `hardwareAcceleration: "prefer-hardware"`. Probe `isConfigSupported` for each stream. H.265 without hardware: tell the administrator to choose an H.264 substream (D7) |
| Bounded memory | Worker ring buffer ≤ 4 MiB or one GOP per camera, whichever is smaller. On backpressure drop to the next keyframe. Renderer decode queue ≤ 3. Every `VideoFrame` closed after drawing. Worker memory capped by a Windows Job Object (proposed 256 MiB) |
| Latency | TCP interleaved RTSP. No jitter buffer beyond reordering. Present on arrival, drop late frames. Target ≤ 500 ms glass to glass on a LAN [PROP target] |
| Smoothness over quality | Grid uses substreams (for example 640×360 to 1280×720 at ≤ 15 fps). Fullscreen switches to the main stream. Hidden or locked tiles stop decoding |
| Reconnection | Exponential backoff 1 s → 30 s with jitter. Stall detection after 5 s without frames. On 401 back off to 5 minutes and show "Check the camera's sign-in details" so camera lockouts are not triggered. Refuse RTSP redirects to unconfigured addresses |
| Workload | One worker process per camera, so one malformed stream cannot affect others. Workers run at normal priority. Live never throttles Edge, and SL-E03 measures contention |
| USB | Renderer `getUserMedia({video: {deviceId}, audio: false})`. The permission handler allows only `videoinput` for the owning window and the administrator-configured device. Audio permission always denied |

### 7.6 Media decision matrix

Weighted prior assessment, 5 best, maximum 500. Not a benchmark. [PROP]

| Pipeline (weight) | Security isolation (25) | Latency and smoothness (15) | Camera and codec compatibility (15) | Resources on 8 GB and iGPU (10) | Reuse with Edge (10) | Packaging and licensing (10) | Maintenance (10) | Portability (5) | **Total** |
|---|---|---|---|---|---|---|---|---|---|
| M1 Rust `retina` worker + WebCodecs (Electron) | 5 | 4 | 3 | 4 | 5 | 4 | 3 | 5 | **415** |
| M2 FFmpeg demux-only worker + WebCodecs (Electron) | 4 | 4 | 5 | 4 | 5 | 3 | 4 | 5 | **420** |
| M3 Worker remux to fMP4 + MSE | 4 | 2 | 4 | 4 | 5 | 3 | 4 | 4 | 370 |
| M4 Local go2rtc or MediaMTX + WebRTC | 2 | 5 | 4 | 3 | 4 | 4 | 3 | 5 | 350 |
| M5 Worker hardware decode (FFmpeg or GStreamer) + shared-memory frames | 3 | 4 | 5 | 2 | 4 | 3 | 2 | 4 | 340 |
| M6 Qt 6 QML + GStreamer or Qt Multimedia | 3 | 5 | 5 | 5 | 1 | 2 | 2 | 4 | 345 |
| M7 libVLC | 2 | 3 | 5 | 4 | 2 | 2 | 3 | 4 | 300 |
| M8 OpenCV `VideoCapture` | 2 | 2 | 3 | 2 | 3 | 4 | 2 | 4 | 255 |

**Reading the matrix.** M1 and M2 are one architecture with two ingest engines. They differ only by the trade between memory safety and camera compatibility, which is exactly what SL-E02 and SL-E04 measure. **Sensitivity:** if U-1 fails (no hardware H.265 in Electron on target PCs) and H.265-only cameras are common, M5 as an H.265-only fallback inside the same Electron UI becomes the best alternative. If the owner later drops the React reuse requirement, M6 leads on raw efficiency.

### 7.7 Redistribution and offline packaging checklist (engineering, not legal clearance)

| Component | Obligation to verify |
|---|---|
| Electron (MIT), Chromium notices (`LICENSES.chromium.html`), Node | Ship notices unchanged. The #240 checklist already lists these [DOC] |
| Chromium's `ffmpeg.dll` | LGPL corresponding source for the exact Chromium revision. Patent review for the proprietary H.264 decoder or use of the non-proprietary build with OS or hardware decoding (#7210, #48097) |
| Rust ingest worker and crates | MIT or Apache-2.0 notices through `cargo about` or equivalent. Verify `retina` at the pinned version |
| FFmpeg (if M2 is chosen) | LGPL build only. No `--enable-gpl`, no `--enable-nonfree`, no libx264 or libx265. Dynamic linking and replacement instructions. Reuse Edge's LGPL companion pipeline |
| H.264 and H.265 patents | Owner and legal review. Licensing decision is deferred (R17) |
| Offline | All binaries in the installer. Pinned SHA-256. No updater, no crash upload, no runtime downloads (unlike source development, which downloads Electron as in #240) |

---

## 8. Recommended architecture and alternatives

### 8.1 System and trust boundaries

```mermaid
%% id: trust
flowchart TB
    subgraph OSU[Windows standard user session]
      subgraph EDGE[SentriFace Edge · unchanged processes · outbound blocked]
        EUI[Edge interface<br/>browser or #240 desktop]
        EB[Edge Python backend]
        LL[Live Link endpoint<br/>new · disabled by default]
        DB[(Encrypted library)]
        EUI -->|loopback HTTP, page token, cookie| EB
        EB --- LL
        EB --> DB
      end
      subgraph LIVE[SentriFace Live · separate executables]
        LH[Live host · Electron main<br/>outbound blocked]
        LR[Sandboxed renderer<br/>React, Mantine, WebCodecs]
        GPU[Chromium GPU process]
        W1[Camera worker 1]
        W2[Camera worker N]
        CFG[(Live configuration<br/>encrypted, own vault key)]
        LH <-->|typed bridge, MessagePorts| LR
        LR --> GPU
        LH <-->|inherited pipes| W1
        LH <-->|inherited pipes| W2
        LH --> CFG
      end
      LH <==>|user-only named pipe<br/>mutual keys, signed lease| LL
    end
    subgraph NET[Camera network · untrusted]
      C1[IP cameras]
    end
    USB[USB and capture devices] -->|OS capture stack| LR
    W1 -->|RTSP/ONVIF to private ranges only| C1
    W2 --> C1
    X1[Other OS users] -. denied by DACL .-> LL
    X2[Remote hosts and web pages] -. no TCP listener .-> LL
    EB -. never connects .-> C1
```

### 8.2 Components [PROP]

| Component | Technology | Privilege and containment |
|---|---|---|
| `SentriFaceLive.exe` host, renderer, GPU and utility roles | Electron (pinned, fused, renamed as in #240's W3 plan), React 19, Mantine 9.3, r4 tokens | Per-executable outbound **block** rule, verified at start like Edge, fail closed. In-memory partition, HTTP cache off, crash reporter off |
| `SentriFaceLiveCamera.exe` | Rust; `retina` or FFmpeg demux per SL-E02. Minimal ONVIF SOAP client | One process per camera. Job Object: kill on close, memory cap, single process. Low-integrity token or AppContainer with `privateNetworkClientServer` and no `internetClient` (to evaluate in SL-E02). Firewall block rule for all non-private destinations. No inbound rules. No file writes |
| Live Link client | Node `net` in the host | Holds pairing key (from Live's vault) and lease in memory |
| Live configuration | Encrypted file in `%LOCALAPPDATA%\SentriFace Live`, key in the OS vault under service `SentriFace Live` | Camera passwords as separate vault entries. Passed to a worker only through its stdin pipe |
| Edge Live Link | Python module in the Edge backend | Disabled until an administrator enables and pairs. Own threads, limits and audit |

### 8.3 Network containment that preserves Edge guarantees

Windows Firewall gives explicit block rules precedence over allow rules [DOC, [Windows Firewall rules](https://learn.microsoft.com/windows/security/operating-system-security/network-security/windows-firewall/rules)]. A worker therefore cannot be "blocked except cameras" with an allow rule. The proposal is a **block rule for the worker covering every address outside the private and link-local ranges** (the complement of `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`), plus all non-local IPv6 unless approved. The installer creates it once with elevation. Per-camera restriction is enforced in the application, which refuses any address not configured by an administrator. The OS guarantee is "no internet from any Live process". The application guarantee is "only configured cameras". [PROP, verify in SL-E02]

Edge executables, rules, guards and checks are untouched. Live Link is a local pipe, not network traffic.

On macOS, Local Network privacy requires user permission before an app reaches LAN devices (macOS 15 and later) [DOC, [Apple developer forums](https://developer.apple.com/forums/thread/663874)]. App Sandbox cannot limit client traffic to the LAN, so **macOS has no OS-enforced egress claim**. That is acceptable for development only.

### 8.4 Renderer bridge

Edge's desktop renderer has no preload because it talks HTTP to its own backend. Live has no backend, so it needs one of:

| Option | Description | Trade-off |
|---|---|---|
| **B1 (preferred)** Minimal `contextBridge` preload | Exposes exactly `live.call(op, args)` for an allowlist of about ten operations and `live.openCamera(id)` returning a `MessagePort`. Schema, size and rate validation in the main process. Transferable buffers avoid copies | A small privileged surface. The standard Electron pattern |
| B2 Private scheme with streaming responses | `protocol.handle` serves assets, JSON operations and per-camera streams. No preload | Unknown buffering latency for streamed custom-protocol bodies. Needs #240-style request policy |

SL-E03 measures both. [PROP]

### 8.5 Credible alternatives

| ID | Alternative | When to choose it |
|---|---|---|
| A1 | M2: FFmpeg `libavformat` demux-only worker instead of `retina` | If `retina` fails camera compatibility in SL-E02 or SL-E04 |
| A2 | M5 hybrid: worker hardware-decodes only H.265 and sends frames by shared memory | If U-1 fails and H.265-only cameras must be supported |
| A3 | Direct Win32 + Fixed Version WebView2 host (W0's fallback) | If Electron fails Windows containment, servicing or memory on the reference PC |
| A4 | Qt 6 native application | If React reuse is dropped and native efficiency dominates |
| A5 | Live as a window inside the Edge desktop host | **Rejected.** Camera access would require relaxing Edge's outbound block. Violates the independence requirement |
| A6 | Live with its own accounts | **Rejected.** Violates R11 |

---

## 9. Security

### 9.1 Assets

Edge library and keys. Account credentials while typed. Live pairing key and leases. Camera credentials and addresses. Live video, which may show identifiable people. Profile summaries and portraits. Configuration integrity.

### 9.2 Threat model

| ID | Threat | Mitigation [PROP] | Residual |
|---|---|---|---|
| T1 | Another process of the same user connects to Live Link | Pairing key and mutual authentication. Every request signed and bound to a lease. Peer image check. Rate limits. Audit | Same-user malware can read the user's vault, the pairing key and typed passwords. Out of scope, as for Edge ([SECURITY.md](https://github.com/suraj-singh12/sentri-face-edge/blob/94a7eca0d79e3409bd0bea562890893ff58cf2ac/SECURITY.md)) |
| T2 | Another OS user on the same PC | Pipe DACL limited to the user SID. Socket `0600` in a `0700` directory. Live data in the user profile with DPAPI-protected key | Administrators |
| T3 | Remote host | `PIPE_REJECT_REMOTE_CLIENTS`, NETWORK SID denied, no TCP listener | None known |
| T4 | Malicious web page (CSRF, DNS rebinding) | No HTTP endpoint added. Edge HTTP unchanged | None known |
| T5 | Malicious or spoofed camera sending crafted RTSP, SDP, RTP or bitstreams | Memory-safe ingest preferred. One worker per camera with no file access, no keys and capped memory. Decoding inside Chromium's GPU process. Strict size limits. Patch cadence for Electron and the worker | GPU driver and Chromium GPU-process bugs. Zero-days |
| T6 | Camera redirects the client elsewhere (SSRF, compare CVE-2026-107698) | Refuse redirects. Connect only to the configured address and port. OS blocks public ranges | LAN destinations remain reachable to a compromised worker |
| T7 | Compromised worker | Holds only its own camera's credentials. Cannot reach Live Link or Edge. Host validates framing and sizes. Supervisor restarts with backoff and a per-hour limit | LAN scanning within private ranges. Fake video on its own tile |
| T8 | Camera credential theft | OS vault. Never in argv, environment, URLs, logs or plaintext configuration. Masked in the UI. Digest preferred over Basic. RTSPS where supported | Plaintext RTSP on the LAN can be sniffed. Recommend a dedicated camera network |
| T9 | Live exposes the PC on the network | No listening sockets. TCP-only RTSP by default. Discovery runs only on demand | UDP transport, if approved (D15), needs inbound rules |
| T10 | Stale authorization | Absolute expiry. 60 s renewal. Push revocation. Account stamp. Monotonic timers | While Edge is closed, a revoked account cannot be revoked in Live before expiry. Bounded by D2 |
| T11 | Crash residue | No frame or profile writes. In-memory partition, cache off, crash reporter off. Windows Error Reporting local dumps disabled for Live executables by installer policy (to verify). Profile sweep at start (from #240) | Pagefile, hibernation file and GPU driver dumps |
| T12 | Sensitive logging | Allowlisted structured fields. No URLs with credentials, names, portraits or frames. Encrypted, size-bounded logs | Operator-visible metadata such as camera names |
| T13 | Accidental retention | No recording, snapshot, export or clipboard of video. Portraits and summaries in memory only, cleared on lock. Optional content protection against screen capture (D10) | Screen capture by other programs and cameras pointed at the screen |
| T14 | Unattended screen | Idle, manual, OS lock and suspend hide video at once | Shoulder surfing while unlocked |
| T15 | Renderer injection through camera or person names | React text rendering, strict CSP, no remote content, sandbox, no Node | A Chromium renderer exploit can use the bridge within the lease |
| T16 | Live overloads Edge | Two-thread pool, rate limits, non-blocking gate, 2 s timeout, refuse during restore | Measured in SL-E01 |
| T17 | Lease forgery or replay | Ed25519 signature, client-key proof on every request, expiry, nonce binding | Same-user malware (T1) |
| T18 | Version skew between Live and Edge | Protocol version negotiation. Unknown major refused with a clear message | — |
| T19 | Administrator misuse, such as adding feeds without authority | Edge audit of configuration authorizations. Live local audit | Organizational control. Not technically preventable |
| T20 | Profile leakage across Civilian and Defence | `civilian_projection` applied by Edge before sending | — |
| T21 | Pairing hijack | Pairing only after an Edge administrator acts in Edge and confirms a short code shown by Live | Same-user malware racing the pairing window |

### 9.3 Defensible guarantees and limitations

**Defensible**, assuming an uncompromised OS, a standard user account and protected install locations: [PROP, each verified by an experiment in section 10]

1. Edge processes never open connections to the camera network. Edge's loopback bind, socket guard and exact outbound block rule are unchanged.
2. Live never reads Edge's database, keys, cookies, page token or desktop proof. It receives only the allowlisted projection after Edge's own role and profile checks.
3. Other OS users and remote machines cannot connect to Live Link. Web pages cannot reach it.
4. No Live process can reach the internet while the installed firewall rules are active, and Live refuses to start if they are missing, as Edge does.
5. Live writes no video, audio, portrait or profile data to disk through its own code.
6. Authorization is bounded by the lease expiry. Revocation takes effect within the renewal interval while Edge runs, and within the push latency while connected.
7. A compromised camera worker cannot read Edge data, other cameras' credentials or Live Link keys.

**Limitations** that must be stated to operators:

- Malware running as the same unlocked user, an administrator or a compromised OS can read the screen, process memory and the user's vault, and can impersonate Live. This matches Edge's stated boundary.
- OS paging, hibernation and driver crash dumps can contain frames.
- Plain RTSP traffic on a shared LAN can be viewed by anyone on that network, independently of Live.
- Cameras themselves may be compromised or backdoored.
- macOS development builds have no OS-enforced egress restriction.
- When Edge is closed, account changes cannot reach Live until Edge returns or the lease expires.

---

## 10. Experiment specifications

All experiments use synthetic records and synthetic streams except SL-E04, which uses owner-provided cameras pointed at non-sensitive scenes. No automated identification, real photographs or biometric records. Each experiment runs in a disposable OS account and data directory and records exact revisions, hashes, hardware and OS builds. Raw outputs are stored as sanitized JSON with checksums under the Live repository's evidence custody rules.

### SL-E01 · Secure companion integration (synthetic records)

| Item | Specification |
|---|---|
| Prerequisites | Owner approval. Edge checkout pinned to dev `94a7eca0` (or a newer approved revision) used **read-only**. A harness in the Live repository composes `create_server(runtime="dev")` with a prototype Live Link listener in the same process, without modifying Edge source. Synthetic library from `scripts/create_synthetic_installation_fixture.py` or generated geometric images, 1,000 and 10,000 persons. Windows 11 and macOS M3 |
| Candidates | C2 named pipe (Windows) and Unix socket (macOS). C1 loopback TCP as a latency control only |
| Test matrix | Sign-in, renewal, revocation (disable, role change, reset, emergency reset while Edge closed), Edge restart, exclusive restore, Live Link disabled. Profiles: Civilian, Defence, unenforced. Editions: source, plus edge and flex identities where available. Concurrent Edge operator activity (synthetic queue scan, review, People browsing) |
| Negative tests | Second OS user, remote pipe open, unpaired client, wrong key, replayed or expired lease, tampered stamp, oversized and malformed messages, 10,000-message fuzz, unknown protocol major |
| Measurements | p50, p95 and p99 latency of `profile_search`, `profile_summary` and `profile_thumbnail`. Revocation propagation time. Edge operator request latency with and without Live load. CPU and memory of Edge |
| Expected failures | Refusals with reason codes, never crashes. Edge window session stays signed in when Live signs in |
| Proposed thresholds | Summary p95 ≤ 100 ms and search p95 ≤ 100 ms at 10,000 persons. Thumbnail p95 ≤ 150 ms. Revocation ≤ 2 s when connected. Edge operator p95 regression ≤ 10 %. 100 % of negative tests refused. `test_one_window_auth.py` behaviour unchanged |
| Reproducibility | One script, fixed seeds, five repetitions, warm-up excluded |
| Stop conditions | Any negative test admitted. Any Edge guarantee needs relaxing. Edge session disturbed by Live sign-in |

### SL-E02 · Multimedia engine comparison (synthetic streams)

| Item | Specification |
|---|---|
| Prerequisites | Test-only tools: FFmpeg CLI (LGPL build) with `testsrc2` plus burnt-in frame counter and timestamp, and MediaMTX as RTSP server on loopback or an isolated test network. Electron 45.8.2 pinned as in #240. Windows 11 PC with Intel iGPU (Iris Xe class) and the M3 8 GB |
| Candidates | Ingest: `retina`, FFmpeg `libavformat` demux only, GStreamer `rtspsrc`. Decode: WebCodecs (hardware preferred), FFmpeg hardware decode (A2 fallback) |
| Test matrix | H.264 baseline, main, high. H.265 main and main10. MJPEG. 720p and 1080p. 15, 25, 30 fps. GOP 1, 2, 4 s. B-frames on and off. RTSP over TCP and UDP. Digest and Basic. Malformed corpus: fuzzed SDP, RTP and NAL units, oversized packets, redirects, long silences |
| Measurements | `isConfigSupported` results per codec and platform. Time to first frame. Decode errors. Worker CPU and RSS. Crash containment. Reconnection time after server kill, 5 s and 60 s network loss, and credentials change |
| Expected failures | Unsupported codec reported clearly. Malformed streams terminate only their worker. Host and other tiles unaffected |
| Proposed thresholds | Zero host crashes over the malformed corpus. Reconnection ≤ 10 s after the source returns. Worker RSS growth ≤ 5 % over 1 hour. Firewall rule blocks a public destination and allows a private one |
| Reproducibility | Stream definitions as scripts with fixed seeds. Hashes of every binary. Corpus stored with checksums |
| Stop conditions | U-1 negative on both platforms and no acceptable fallback. A required containment control (Job Object, restricted token or firewall) breaks capture or decoding |

### SL-E03 · Rendering and resource benchmarks

| Item | Specification |
|---|---|
| Prerequisites | SL-E02 harness. Same hardware. Edge running concurrently from source in `dev` runtime with a synthetic queue scan. Real ONNX load is out of scope without licensed models and needs separate authorization |
| Candidates | WebCodecs → 2D canvas, WebGL and WebGPU drawing. Bridges B1 and B2 |
| Test matrix | 1, 2 and 4 cameras × 720p and 1080p × H.264 and H.265 × grid and fullscreen. Edge idle and busy. Window resize, layout change, lock and unlock cycles. 24-hour run at 4 × 1080p (or 4 × substream grid plus one fullscreen main) |
| Measurements | Total and per-process CPU. GPU utilization and decoder engine use. Memory (private working set on Windows, footprint on macOS). Delivered frame rate, drops and frame-interval jitter. Pipeline latency from embedded timestamps. Edge review and People latency |
| Proposed thresholds | Delivered frames ≥ 95 % of source rate. Frame-interval p95 ≤ 1.5 × nominal. Pipeline latency p95 ≤ 500 ms. Live memory ≤ 600 MiB at 4 × 1080p on the M3. Edge latency regression ≤ 15 %. 24 hours: no host crash, memory slope < 1 MiB per hour after warm-up, no unrecovered stall over 2 s. Lock hides video in ≤ 100 ms |
| Reproducibility | Fixed stream set, fixed window sizes, scripted interactions, five repetitions for short runs, one 24-hour run per platform |
| Stop conditions | M3 swaps heavily or Edge becomes unresponsive at 2 cameras. Latency p95 > 1 s at 1 camera |

### SL-E04 · Physical CCTV and USB acceptance (separate)

| Item | Specification |
|---|---|
| Prerequisites | Owner-provided cameras from at least two vendors, at least one ONVIF Profile S or T device, one UVC webcam and one UVC HDMI capture device. Isolated camera network or VLAN. Windows 11 standard user, internet disconnected and egress monitored. Scenes without people, or only consenting staff. Nothing recorded |
| Test matrix | Discovery, `GetStreamUri`, main and substreams in H.264 and H.265. Camera reboot, cable pull, IP change, wrong credentials, camera lockout policy. USB unplug and replug, device identity across restart (Chromium device IDs may change with an in-memory partition [ASSUME]) |
| Measurements | Glass-to-glass latency with an on-screen millisecond clock filmed by the camera. Reconnection time. CPU, GPU and memory. Egress capture showing no non-camera destinations |
| Proposed thresholds | Glass-to-glass p95 ≤ 500 ms on H.264 substreams. 24-hour run without operator intervention. Zero packets to non-camera addresses |
| Stop conditions | A vendor needs a protocol Live cannot support safely. Egress outside the camera network |

---

## 11. Acceptance gates

| Gate | Evidence required | Owner |
|---|---|---|
| G0 Direction | This report reviewed. Decisions D1 to D18 answered or deferred explicitly | Owner |
| G1 Media viability | SL-E02 and SL-E03 short runs meet thresholds on Windows and M3. U-1, U-2, U-3 closed | Owner, multimedia engineer |
| G2 Integration viability | SL-E01 meets thresholds with zero negative-test admissions | Owner, security reviewer |
| G3 Edge change approval | Separate Edge issue for Live Link with exact scope, tests and documentation. No change to existing guarantees | Owner |
| G4 Live MVP engineering | Implementation in the Live repository passes its own CI and SL-E03 endurance | Owner |
| G5 Field acceptance | SL-E04 on owner hardware. Packaging, firewall rules and redistribution checklist | Owner, release engineer, rights reviewer |

---

## 12. Open owner decisions

| ID | Decision | Recommended default |
|---|---|---|
| D1 | Which Edge roles may view cameras and profile summaries | View cameras and summaries: any role with `view`. Configure: `administer` only |
| D2 | Lease absolute expiry and whether configuration may change while Edge is closed | 8 hours, matching Edge. Configuration only while Edge runs |
| D3 | Offline unlock while Edge is closed. Sign-in after a Live restart while Edge is closed | D3-a: allow same-account unlock within the lease. Restart: fail closed |
| D4 | Keep camera sessions open while locked | Stop decoding at once. Close camera sessions after 2 minutes locked |
| D5 | Summary fields and portrait thumbnails | Name, state, tags, Defence Rank and Country. Portraits off until approved |
| D6 | Profile lookup | Manual name search only. No recognition |
| D7 | H.265 policy | Supported only with hardware decoding. Otherwise use an H.264 substream |
| D8 | Camera network scope | OS: private and link-local only. Application: configured cameras only. Recommend a dedicated camera network |
| D9 | Firewall elevation model | Installer creates rules once with elevation |
| D10 | Screen-capture content protection | On by default, documented as best effort |
| D11 | Live Link enablement and pairing | Disabled by default. Edge administrator pairs with a confirmed short code |
| D12 | Sequencing with #240 | Live Link must not depend on #240. Desktop focus for "Open in Edge" added after #240 lands |
| D13 | Live repository, name and design-system sharing | Private repository `sentriface-live`. Versioned copy of r4 tokens with provenance until a shared package is justified |
| D14 | Audit and logs | Edge `auth_audit` records Live sign-in, revocation and configuration authorizations. Live keeps encrypted operational logs for 7 days |
| D15 | RTSP over UDP | Off by default |
| D16 | Layout per account or shared | Shared administrator layout. Personal layout later |
| D17 | Reference Windows hardware | One Intel Iris Xe class laptop with 8 GB and one low-end UHD 620 class PC |
| D18 | Host technology confirmation | Electron, conditional on G1. Fallback A3 |

---

## 13. Recommended next bounded assignment

**SL-A01 · Media viability spike (SL-E02 and SL-E03 short runs).** [PROP]

| Item | Scope |
|---|---|
| Objective | Close U-1, U-2 and U-3 with measured evidence and recommend the ingest engine and bridge |
| Deliverables | A throwaway harness in a new private Live repository (or an owner-approved experiment location), sanitized measurements, a report and an updated project state |
| In scope | Synthetic streams only. Electron 45.8.2 pinned. `retina` and FFmpeg demux workers. WebCodecs decode. Bridges B1 and B2. Windows 11 iGPU PC and M3 8 GB. Edge from source in `dev` runtime for concurrency |
| Out of scope | Edge source changes. Live Link implementation. Packaging, signing, installers, releases. Real cameras (SL-E04). Recognition |
| Prerequisites | Owner approval. Hardware access. Permission to install test-only FFmpeg CLI and MediaMTX on the test machines |
| Acceptance criterion | Every SL-E02 and SL-E03 short-run threshold is reported as measured pass or fail on both platforms, with raw data and exact revisions. A go or no-go recommendation for G1 |
| Effort estimate | About 5 to 8 engineer-days [ASSUME] |

**Then SL-A02 · Integration spike (SL-E01)** against an unmodified, pinned Edge checkout, followed by a separately approved Edge issue for the production Live Link (G3).

---

## Appendix A · Primary and supporting sources

Edge repository sources are linked inline at exact revisions. External sources (accessed 26 December 2026; some facts were taken from search excerpts because the sites refused automated fetches, and must be re-verified at implementation time):

- Electron releases (45.8.2 on Chromium 156.0.8078.159): <https://releases.electronjs.org/>
- Electron `utilityProcess`: <https://electronjs.org/docs/api/utility-process> · security guide: <https://electronjs.org/docs/latest/tutorial/security>
- WebCodecs status: <https://chromestatus.com/feature/5669293909868544>
- Chromium HEVC notes: <https://github.com/StaZhu/enable-chromium-hevc-hardware-decoding> · <https://github.com/OpenIPC/chrome-hevc-qa>
- FFmpeg licence: <https://ffmpeg.org/doxygen/8.1/md_LICENSE.html> · legal mirror: <http://ffmpeg.mplayerhq.hu/legal.html>
- FFmpeg 2026 RTP/RTSP advisories: <https://ubuntu.com/security/CVE-2026-135705> · <https://ubuntu.com/security/CVE-2026-107698> · <https://ubuntu.com/security/CVE-2026-135703>
- GStreamer licensing and plugin sets: <https://gstreamer.freedesktop.org/documentation/additional/splitup.html> · <https://github.com/GStreamer/gst-docs/blob/master/markdown/legal-information.md>
- GStreamer security advisories: <https://gstreamer.freedesktop.org/security/>
- go2rtc: <https://github.com/AlexxIT/go2rtc> · MediaMTX: <https://github.com/bluenviron/mediamtx>
- Frigate live view: <https://github.com/blakeblackshear/frigate/blob/dev/docs/docs/configuration/live.md>
- retina: <https://github.com/scottlamb/retina> · Moonfire NVR: <https://github.com/scottlamb/moonfire-nvr>
- ONVIF Profile S: <https://www.onvif.org/wp-content/uploads/2019/12/ONVIF_Profile_-S_Specification_v1-3.pdf>
- Windows named pipe security: <https://learn.microsoft.com/windows/win32/ipc/named-pipe-security-and-access-rights> · named pipes: <https://learn.microsoft.com/windows/win32/ipc/named-pipes> · `GetNamedPipeClientProcessId`: <https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-getnamedpipeclientprocessid>
- Windows Firewall rule precedence: <https://learn.microsoft.com/windows/security/operating-system-security/network-security/windows-firewall/rules>
- Apple Local Network privacy FAQ: <https://developer.apple.com/forums/thread/663874>
- Electron FFmpeg and codec licensing discussions: <https://github.com/electron-userland/electron-builder/issues/7210> · <https://github.com/electron/electron/issues/48097>

External text was paraphrased for licensing compliance.

## Appendix B · What this study did not do

No code, branch, commit, push, issue, PR, CI run, package or release. No Edge test execution. No stream generation, decoding, rendering or hardware measurement. No access to credentials, real photographs, biometric records or models. No paid services. The only measured numbers quoted come from PR #240's own evidence and are labelled.
