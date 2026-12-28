# SentriFace Live contributor and agent guidance

SentriFace Live is a separate, fully local camera viewing companion to [SentriFace Edge](https://github.com/suraj-singh12/sentri-face-edge). This repository is self-sufficient: a new agent must be able to resume from it alone.

## Standing instructions for every agent

1. **Read the active tracker first.** Start with [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md), then [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/SOP.md](docs/SOP.md).
2. **Read the relevant architecture and decision records** before changing anything: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DECISIONS.md](docs/DECISIONS.md), [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md) and, for media work, [docs/PERFORMANCE.md](docs/PERFORMANCE.md).
3. **Check live GitHub state** (branches, open issues, open PRs, CI) and reconcile it with the tracker. Record exact revisions. Do not assume an open proposal is merged.
4. **Follow the branch lifecycle below.** Never commit product changes directly to `main` or `dev`.
5. **Update the tracker during meaningful work**: dated outcome, evidence link, decision, remaining risk and next action. Preserve earlier entries.
6. **Update the handoff and every affected document before finishing.** A task is not complete until its records are current.
7. **After any merge into `main`, review all relevant documentation and the owner guides in [user-docs/](user-docs/README.md)** against the landed tree.
8. **Preserve permanent verification evidence** on an `evidence/*` branch (see [docs/TESTING.md](docs/TESTING.md#evidence-custody)). Never rely only on expiring CI artifacts. Never put binaries, runtimes or large media in normal history.
9. **Owner qualification results are not evidence until reviewed.** They arrive as results ZIPs from the kit; see [docs/SOP.md](docs/SOP.md#owner-qualification-results). Keep the kit's endurance-only overrides inside the test harness.
10. **Never mark an incomplete milestone complete.** Report every target as PASS, FAIL, PARTIAL or NOT EXECUTED. Hosted or container software measurements never certify physical hardware.
11. **The Windows handoff record is machine-read.** `records/live-windows-ready.json` (private `sentriface-research-assets`, branch `handoff/agent-transfers`) names the one kit the Windows agent may run. Change it only through the contents API with its current `sha`, keep its status truthful (PREPARING, READY or BLOCKED) and never point it at an older kit.
12. **Preserve before expiry.** Inventory CI artifacts, logs and workspace-only files at start and before finishing; preserve them as described in [docs/SOP.md](docs/SOP.md#preserving-expiring-material) (D-L49) and claim preservation only after an independent readback.

## Branch lifecycle (temporary, owner direction of 26 December 2026)

| Branch | Purpose | Who merges |
|---|---|---|
| `main` | Stable accepted content | Owner, through the normal accepted product lifecycle |
| `dev` | Product integration | Owner decision only. Promotion from the integration branch to `dev` needs a separate explicit owner decision |
| `integration/standalone-live` | **All active SentriFace Live development** | The responsible agent, after applicable CI, verification, self-review and documentation updates |
| `feature/*`, `fix/*`, `experiment/*` | One bounded change each, created from `integration/standalone-live` | PR into `integration/standalone-live` |
| `evidence/*` | Sanitized measurement records, screenshots and reports. Never merged into product branches | Agent, append-only |

Rules:

- Create feature, fix and experiment branches from the latest `integration/standalone-live`. Target their PRs at `integration/standalone-live`.
- An agent may merge a completed PR into `integration/standalone-live` once the applicable CI has passed, the change has been verified and self-reviewed, and the documentation is current. Then verify the landed revision and its post-merge checks, and continue from the updated integration branch.
- **No implementation merges into `dev` or `main`. No promotion PR to `dev` or `main`. No release branches, tags, publication or deployment.** No force pushes. No changes to branch protections.
- Keep evidence on dedicated `evidence/*` branches.
- Hosted measurement runs from `bench/*` branches (see [docs/TESTING.md](docs/TESTING.md)). They are scratch refs: never merge them, and keep their accepted results on an `evidence/*` branch.
- Keep the master issue, sub-issues, tracker, roadmap, handoff and decision records current throughout.

## Scope boundaries that do not change without owner approval

- SentriFace Edge is read-only from this repository. No Edge code, data, credentials, keys, models or browser tokens are used.
- No recording, audio, viewing history, camera control, recognition, biometric processing or tracking.
- No cloud services, telemetry, crash uploads, subscriptions or paid infrastructure.
- No physical cameras or private camera networks in automated tests. Synthetic streams only.
- Future Edge integration (authorization leases, profile summaries, pairing, Live Link) is **proposed architecture only**. See [docs/EDGE_INTEGRATION.md](docs/EDGE_INTEGRATION.md). The open owner decisions D1 to D18 from SL-F01 are not approved policy.
- Licensing is deferred. Do not add a licence file or redistribute third-party binaries.

## Engineering conventions

- Renderer: sandboxed, context isolated, no Node, strict CSP, only `app://live/`. The preload exposes named operations only. Validate every renderer input again in the main process ([app/main/validate.cjs](app/main/validate.cjs)).
- Camera input is untrusted. It is parsed only in the per-camera worker ([worker/](worker/)), which forwards encoded access units and never decodes or stores video.
- Queues are bounded everywhere. Frames are dropped to the next key frame rather than buffered. Every `VideoFrame` is closed.
- Secrets travel only on the worker's stdin. Never in argv, environment, URLs or logs.
- Pin dependency versions. Keep `package-lock.json` and `worker/Cargo.lock` committed.
- Test-only binaries (FFmpeg, MediaMTX) are downloaded by SHA-256 into `.lab-runtime/` and never committed or shipped.

## Verification

```bash
./run.sh test        # Rust and Node unit tests, then the real-window smoke test
./run.sh benchmark --suite smoke
```

Windows: `.\run.ps1 test`. Details and the full matrix: [docs/TESTING.md](docs/TESTING.md).
