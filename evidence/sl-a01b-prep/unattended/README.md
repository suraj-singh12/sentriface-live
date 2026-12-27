# SL-A01b unattended qualification · head d232bce · 27 December 2026

Branch `feature/sl-a01b-unattended-qualification`, PR #14 (follow-up to #11, not merged). The previous pass's uncommitted work was preserved unchanged as `18fff42`; this pass's changes are `e4909d9` and `d232bce`.

## Runs

| Run | Where | Result |
|---|---|---|
| PR CI 52143093687 | ubuntu-24.04, windows-latest | **PASS**: unit (84 Node, including the compressed-duration orchestration tests), smoke, console e2e |
| PR CI 52143093687 | macos-15 | Queued for a hosted runner; superseded by the fix revision |
| final-kit 52143085481 | windows-latest | **FAIL** at the step *Unattended run through the owner launcher*. These steps from a fresh kit passed: setup, check, console tour and cancel, quick, sanitized export. Detail below |
| final-kit 52143085481 | macos-15 | **PASS** (job success, 17:16–17:30 UTC). From a fresh kit: setup, check, console tour and cancel, quick, decoder observation, then **Mac Essential through `Run-Full-Qualification.command --yes --rehearsal`**: 6 stages, consolidated ZIP verified (47 files), sanitization clean ([macos/](hosted-d232bce/macos/)). Measured on the virtual M1, not evidence: quick FAIL (interval 66.5 ms at 4 × 1080p25), hardware FAIL (`hw-h264`: the VM has no hardware H.264 decoder), soak PARTIAL. The decoder observation ran this time: the H.265 hardware-only run held `AppleVideoToolboxParavirtualizationUserClient`, a paravirtual class that D-L32's decoder pattern does not match, so no decoder class was reported (observation, not proof). The earlier quick result in the results folder was reused, as designed |
| Container (Linux) | local, real bench | Mac Essential **rehearsal** with shortened stages: consolidated ZIP made and verified ([ZIP](local-d232bce/container-mac-essential-rehearsal.zip)). Smoke and console tour and cancel passed ([logs](local-d232bce/)) |

## Windows launcher failure (open defect, not fixed in this record)

`Run-Full-Qualification.cmd --yes --rehearsal`, started from a **PowerShell 7** step, called Windows PowerShell 5.1 (`bootstrap.ps1`). Windows PowerShell 5.1 then reported `Get-FileHash ... is not recognized`, so setup stopped and no campaign ran ([output](hosted-d232bce/windows/rehearsal.txt), [step log](hosted-d232bce/windows/rehearsal-step-log.txt)). The likely cause is that PowerShell 7's `PSModulePath` is passed on to Windows PowerShell 5.1, which then cannot load its own `Microsoft.PowerShell.Utility` module. This affects the Codex handoff whenever the agent's shell is PowerShell 7. A double-click from Explorer is not affected. The likely fix, not yet made or verified, is for `Run-Full-Qualification.cmd` to clear `PSModulePath` before it calls `powershell.exe`. **The candidate kits at d232bce are not deliverable.** The delivered kits remain those at `9793bd8` ([final-kit-r2](../final-kit-r2/README.md)). Those kits do not contain the unattended launcher.

## Limitation found while recording

When the results folder is outside the kit (`SFL_RESULTS_DIR`, used only by tests), the bench's output path appears unsanitized in step logs. This happens 3 times in the container rehearsal ZIP: a container path, not personal. Owner runs keep results inside the kit, where the path is replaced with `<kit>`.

## Large payloads

The kits, the CI artifact copies, the walkthrough videos and the source bundles are listed with sizes and SHA-256 in the private manifest `evidence/sentriface-live/sl-a01b/MANIFEST.md` (in `suraj-singh12/sentriface-research-assets`). Their upload as private release assets was **blocked**: this sandbox's GitHub gateway does not support release asset uploads. They remain only in the agent workspace.
