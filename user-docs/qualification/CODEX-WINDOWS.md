# Windows qualification with an automation agent (Codex) · one command

For the dedicated Windows x64 PC reached through Chrome Remote Desktop, with Codex running on it. The agent starts the run and can leave: the run does not depend on the agent, the terminal or the remote-desktop window staying open. About 26 hours. One results ZIP at the end.

## Before (the owner, once)

1. Copy `SentriFace-Live-Qualification-Kit-Windows-x64.zip` **and** its `.sha256` file to `C:\SentriFace-Kit\` on the PC (Chrome Remote Desktop file transfer works).
2. Optional, your choice: if the PC locks the screen after a few minutes, set the screen lock and screen saver to a longer time for the whole run (about 26 hours) (Settings → Personalisation → Lock screen → Screen saver). The kit never changes these settings. A lock is recorded and marks the stage BLOCKED; it is not bypassed.
3. Keep the PC plugged in. You may leave the remote-desktop session connected or disconnect it; a disconnection that locks the PC is recorded the same way.

## The one command for the agent (PowerShell)

```powershell
$k='C:\SentriFace-Kit'; $z="$k\SentriFace-Live-Qualification-Kit-Windows-x64.zip"; if ((Get-FileHash $z -Algorithm SHA256).Hash.ToLower() -ne (Get-Content "$z.sha256" -Raw).Split()[0].ToLower()) { throw 'Kit checksum mismatch: copy the kit again' }; if (-not (Test-Path "$k\SentriFace-Live-Qualification-Kit-Windows-x64\kit\manifest.json")) { Expand-Archive $z $k }; cmd /c "$k\SentriFace-Live-Qualification-Kit-Windows-x64\Run-Full-Qualification.cmd --yes --detach"
```

What it does: checks the kit against its checksum, extracts it (only the first time), and starts **Windows Complete** in its own window on the desktop, exactly as if the file had been double-clicked. The first start downloads about 650 MB of pinned, checksum-verified components into the kit folder. No administrator rights are used.

## Instructions for the agent

- Run the command once, then report that it started. Do not wait for it to finish.
- Do not change power, lock, screen-saver, firewall, update or security settings. Do not restart, sign out, close the qualification window, end processes or disconnect Chrome Remote Desktop. Do not run other heavy work on the PC until the run ends.
- Progress, at any time (read-only): `cmd /c "C:\SentriFace-Kit\SentriFace-Live-Qualification-Kit-Windows-x64\Run-Full-Qualification.cmd --status"`
- If the PC restarted or the run was interrupted, run the one command again: it continues where it stopped (finished stages are not repeated; a stage cut short is repeated once if it is two hours or shorter, and the 24-hour stage is reported as interrupted, never as a pass).
- Only if the owner asks to stop: `... Run-Full-Qualification.cmd --stop`. The run stops safely and still makes its ZIP.
- At the end, the file to send back is `C:\SentriFace-Kit\SentriFace-Live-Qualification-Kit-Windows-x64\results\SentriFace-Live-Windows-Complete-*.zip` (with its `.sha256`). `--status` shows its name and whether it was verified. Do not send anything else; the ZIP holds the dashboard, every stage's report, the measurements and sanitized logs, and no user name, computer name or personal path.

## What runs

Compatibility check, integrity and dependency verification, quick qualification, the full performance matrix (Canvas 2D and WebGL, H.264, H.265 and MJPEG, hardware-only decoding with Windows' GPU Video Decode counters, grid and full screen, substreams and main streams, worker failure and reconnection, SentriFace Live's own lock and recovery), one-hour stability, a safety review, 24-hour endurance (only if the review allows it), clean-up, the consolidated report and verification of the ZIP. Synthetic test cameras only; the PC's own camera is never used.
