# SentriFace Live operating procedure

[Instructions](../AGENTS.md) · [Project state](PROJECT_STATE.md) · [Handoff](HANDOFF.md) · [Roadmap](ROADMAP.md)

## Ordinary changes

1. Find or open the issue for the work under the master issue. Record scope, acceptance criteria and dependencies.
2. Branch from the latest `integration/standalone-live`: `feature/<issue>-<topic>`, `fix/<issue>-<topic>` or `experiment/<issue>-<topic>`.
3. Implement with tests. Use synthetic streams and fictional data only.
4. Run `./run.sh test` (or `.\run.ps1 test`). Run the bench suites the change affects. Preserve evidence on an `evidence/*` branch with the exact revision.
5. Update the tracker, handoff, roadmap, decisions and every affected document in the same PR.
6. Open the PR into `integration/standalone-live`. Self-review the complete diff.
7. When the applicable CI passes and the change is verified, the responsible agent merges into `integration/standalone-live`, then checks the landed revision and its post-merge run.

## Temporary integration lifecycle

`integration/standalone-live` collects all SentriFace Live development until the owner separately decides to promote it to `dev`. Agents never merge into `dev` or `main`, never open promotion PRs to them and never create release branches, tags, publications or deployments. Promotion from `dev` to `main` follows the normal accepted product lifecycle. See [AGENTS.md](../AGENTS.md#branch-lifecycle-temporary-owner-direction-of-26-december-2026).

## CI use

- Pull requests and pushes to the integration branch run unit tests and the smoke test on Windows, macOS and Linux.
- The measured matrix runs on manual dispatch or a push to a `bench/*` branch (`-windows` limits it to Windows, `-diag` to the smoke suite, `-campaign` runs the kit build, kit self-test and targeted suites, `-kitonly` within a campaign branch limits it to the kit self-test and resilience). Choose suites and platforms deliberately; macOS runners can queue for a long time. The repository is public, so standard hosted runners are free; if it becomes private, budget minutes before dispatching.
- Retry an infrastructure failure at most twice. Retry again only for a newly confirmed defect.
- Never call red CI green. Never skip a required check.

## Owner qualification results

Owner sessions from the qualification kit stay in the kit's `results/` folder and arrive as results ZIPs. Verify the ZIP against its `.sha256` and the `SHA256SUMS` inside, read `results.json`, then accept reviewed results onto an `evidence/sl-a01b*` branch with a short review note. Unreviewed owner results are never quoted as evidence. A consolidated ZIP from **Run all qualification tests** is verified the same way (`node qualify/engine.mjs verify --zip FILE`); its `stages/` hold the individual results. Figures the owner reports without their ZIP are recorded as owner-reported and unverified (D-L41). Never ask the owner for credentials, photographs or camera access to complete a test.

## Evidence

Measurements belong to the revision and environment that produced them. Record the platform, hardware, whether the Chromium OS sandbox was active, and every limitation. A container or hosted runner result never qualifies physical Windows 11, Intel integrated graphics, the Apple M3 8 GB, real H.265 hardware decoding, physical cameras or glass-to-glass latency.

## Live Project Tracker Standard (adopted from SentriFace Edge)

**Before work**, read the tracker, handoff, this procedure and the owner guides. Reconcile them with live branches, PRs, issues, implementation and evidence. Reopen a settled decision only with a recorded reason.

**At each meaningful milestone**, update the owning record: date, outcome, evidence, decision, rationale, remaining risk and next action. Preserve prior entries. Separate proposals from owner approvals, and planned, in progress, blocked and completed work. Track implementation, merge, release, installation and independent verification separately. Distinguish production from development and software checks from hardware or field acceptance.

**Before handoff**, record results, skipped checks, limitations, dependencies, the responsible person and the exact next action with its acceptance criterion.

## After a merge into main

The responsible person inspects the landed commit and diff, reviews engineering documents and owner guides against it, corrects outdated statements and records the review. This applies only after an owner-approved promotion; agents do not merge into `main`.
