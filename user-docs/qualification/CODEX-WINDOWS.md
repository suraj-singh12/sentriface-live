# Windows qualification with an automation agent (Codex) · one command

For the dedicated Windows x64 PC reached through Chrome Remote Desktop, with Codex running on it. The agent starts the run and can leave: the run does not depend on the agent, the terminal or the remote-desktop window staying open. About 26 hours. One results ZIP at the end.

## Before

1. **The handoff record.** The current, verified kit is named in `records/live-windows-ready.json` on branch `handoff/agent-transfers` of the private `suraj-singh12/sentriface-research-assets` repository. Use it only when its `status` is `READY`; if it says `BLOCKED` or `PREPARING`, do not start and do not use an older kit. Read it with an authenticated GitHub CLI:

   ```
   gh api "repos/suraj-singh12/sentriface-research-assets/contents/records/live-windows-ready.json?ref=handoff/agent-transfers" -H "Accept: application/vnd.github.raw"
   ```

2. **The kit (the agent gets it itself).** Put the record's `kit.durable.branch` into `$ref` and its `kit.durable.directory` into `$dir` (the record's `acquire.download` is this line with both filled in), then run it in Windows PowerShell 5.1 or PowerShell 7. It downloads the kit ZIP and its `.sha256` byte for byte into `C:\SentriFace-Kit` from the private preservation branch, which does not expire. Then compare the ZIP's SHA-256 with `kit.sha256` in the record; the one command below checks it again against the `.sha256` file. The owner does not need to copy anything.

   ```ps1
   $repo='suraj-singh12/sentriface-research-assets'; $ref='REF'; $dir='DIR'; $files=@('SentriFace-Live-Qualification-Kit-Windows-x64.zip','SentriFace-Live-Qualification-Kit-Windows-x64.zip.sha256'); $k='C:\SentriFace-Kit'; $ErrorActionPreference = 'Stop'; New-Item -ItemType Directory -Force $k | Out-Null; [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $ProgressPreference = 'SilentlyContinue'; $h = @{ Authorization = "Bearer $(gh auth token)"; Accept = 'application/vnd.github.raw' }; foreach ($f in $files) { Invoke-WebRequest -UseBasicParsing -Headers $h -OutFile "$k\$f" -Uri "https://api.github.com/repos/$repo/contents/$dir/${f}?ref=$ref" }; Get-ChildItem $k
   ```

   While the record's `kit.artifactExpires` has not passed, the same files are also in the CI artifact: `gh run download <kit.workflowRunId> -R suraj-singh12/sentriface-live -n <kit.artifactName> -D C:\SentriFace-Kit`.
3. **Screen lock (optional, the owner's choice).** If the PC locks the screen after a few minutes, set the screen lock and screen saver to a longer time for the whole run, about 26 hours (Settings → Personalisation → Lock screen → Screen saver). The kit never changes these settings. A lock is recorded and marks the stage BLOCKED; it is not bypassed.
4. **Power, updates and the remote session.** Keep the PC plugged in. Windows Update may restart the PC during a 26-hour run; the owner may pause updates for the run (the kit never changes that setting), and after a restart the one command below continues the run. The remote-desktop session may stay connected or be disconnected; a disconnection that locks the PC is recorded the same way.
5. **Storage.** At least 3 GB free on drive C: (first setup about 1.5 GB, the run's results and logs about 0.5 GB more). Below 500 MB a running stage stops safely and still makes its ZIP.

## The one command for the agent (PowerShell)

```powershell
$k='C:\SentriFace-Kit'; $z="$k\SentriFace-Live-Qualification-Kit-Windows-x64.zip"; $s=[IO.File]::OpenRead($z); $h=([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($s)) -replace '-','').ToLower(); $s.Close(); if ($h -ne (Get-Content "$z.sha256" -Raw).Split()[0].ToLower()) { throw 'Kit checksum mismatch: copy the kit again' }; if (-not (Test-Path "$k\SentriFace-Live-Qualification-Kit-Windows-x64\kit\manifest.json")) { Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($z, $k) }; cmd /c "$k\SentriFace-Live-Qualification-Kit-Windows-x64\Run-Full-Qualification.cmd --yes --detach"
```

Works in Windows PowerShell 5.1 and PowerShell 7 (it uses .NET directly for the checksum and the extraction), and the same way from CMD with `powershell -NoProfile -Command "…"`. What it does: checks the kit against its checksum, extracts it (only the first time), and starts **Windows Complete** in its own window on the desktop, exactly as if the file had been double-clicked. The first start downloads about 650 MB of pinned, checksum-verified components into the kit folder. No administrator rights are used.

Expected kit: the revision in `kit.revision` of the handoff record (also in `kit\manifest.json`). The download line (with a public test file in place of the kit), the one command and these steps were run unmodified on a hosted Windows runner by the `final-kit` job that built the kit (run ID in the record).

## Instructions for the agent

- Run the command once, then report that it started. Do not wait for it to finish.
- Do not change power, lock, screen-saver, firewall, update or security settings. Do not restart, sign out, close the qualification window, end processes or disconnect Chrome Remote Desktop. Do not run other heavy work on the PC until the run ends.
- Progress, at any time (read-only): `cmd /c "C:\SentriFace-Kit\SentriFace-Live-Qualification-Kit-Windows-x64\Run-Full-Qualification.cmd --status"`
- If the PC restarted or the run was interrupted, run the one command again: it continues where it stopped (finished stages are not repeated; a stage cut short is repeated once if it is two hours or shorter, and the 24-hour stage is reported as interrupted, never as a pass).
- Only if the owner asks to stop: `... Run-Full-Qualification.cmd --stop`. The run stops safely and still makes its ZIP.
- At the end, the file to return is `C:\SentriFace-Kit\SentriFace-Live-Qualification-Kit-Windows-x64\results\SentriFace-Live-Windows-Complete-*.zip` (with its `.sha256`). `--status` shows its name and whether it was verified. Verify it yourself: `C:\SentriFace-Kit\SentriFace-Live-Qualification-Kit-Windows-x64\.kit\node\node.exe C:\SentriFace-Kit\SentriFace-Live-Qualification-Kit-Windows-x64\qualify\engine.mjs verify --zip <the ZIP>`. Return it as the record's `results.transfer` says (a private unpublished draft asset with a readback and a record); do not send anything else. The ZIP holds the dashboard, every stage's report, the measurements and sanitized logs, and no user name, computer name, personal path or address.

## What runs

Compatibility check, integrity and dependency verification, quick qualification, the full performance matrix (Canvas 2D and WebGL, H.264, H.265 and MJPEG, hardware-only decoding with Windows' GPU Video Decode counters, grid and full screen, substreams and main streams, worker failure and reconnection, SentriFace Live's own lock and recovery), one-hour stability, a safety review, 24-hour endurance (only if the review allows it), clean-up, the consolidated report and verification of the ZIP. Synthetic test cameras only; the PC's own camera is never used.
