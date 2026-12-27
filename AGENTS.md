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
9. **Never mark an incomplete milestone complete.** Report every target as PASS, FAIL, PARTIAL or NOT EXECUTED. Hosted or container software measurements never certify physical hardware.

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

## Evidence handoff for every agent

Applies to Codex, Kiro, Devin and other operators on every OS. At start and before declaring completion, inventory existing local evidence, including interrupted and failed runs. The producing agent uploads it and verifies remote readback. The receiving agent retrieves and verifies it. Never assign routine file transfers to the owner.

- Keep sanitized, durable results on the relevant project's append-only `evidence/<initiative>` branch, in a unique revision/run directory. Reuse existing evidence branches where appropriate. Preserve provenance, exact commands, environment, pass/fail/blocked counts, limitations, logs, checksums and reproduction instructions. Link the commit in the tracker or handoff. Never merge evidence into product branches.
- Route large or sensitive authorized test artifacts through private `suraj-singh12/sentriface-research-assets`. Read `AGENTS.md` on `handoff/agent-transfers` first. Use `evidence/<project>/<initiative>` for permanent manifests and `temp/<project>/<run>` for disposable manifests and work. Use separate unpublished private draft assets for large payloads. Record asset IDs, size, SHA-256, revision, retention and recipient verification. Keep temporary and permanent assets separate. Never put large binaries in Git history.
- Before any public push inspect contents, screenshots, nested files and metadata. Keep secrets, personal paths, credentials, private photos, biometric outputs and model weights out of transfers. Existing stricter data policies apply. Confirm visibility and access first.
- Preserve originals until independent retrieval and hash verification. Never overwrite, force-push or delete without explicit approval. Report exact missing access or failed transfers and continue independent work. Never mark a local path, checksum alone or expiring CI artifact as archived. No changes to product approval gates.
