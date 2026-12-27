# Testing SentriFace Live on a Windows 11 PC

For a Windows 11 x64 PC, ideally the one SentriFace Live will run on (Intel integrated graphics or better). A standard account is enough: no administrator rights, no installer and no other software are needed.

What the kit does: it plays made-up (synthetic) test cameras in SentriFace Live and measures how smoothly and quickly the pictures appear, and how much processor and memory it uses. Nothing is recorded and nothing is uploaded.

## The simplest way: run everything unattended

After the download and extraction below, double-click **Run-Full-Qualification.cmd**, read the plan and press **Enter**. It runs every test in order, about **26 hours** (plus about 10 minutes of setup the first time) in total: compatibility and integrity checks, quick, full (with the WebGL comparison, H.265, MJPEG and hardware-decoding counters), one hour, a safety review, then 24 hours, and ends with **one results ZIP** (`results\SentriFace-Live-Windows-Complete-….zip`). Nothing else is needed: keep the PC plugged in and do not use it. If it restarts or is interrupted, double-click the file again: it continues where it stopped. Progress at any time: `Run-Full-Qualification.cmd --status`; to stop safely: `Run-Full-Qualification.cmd --stop` (the ZIP is still made). The menu has the same as **Run all qualification tests**. For an automation agent such as Codex, see [CODEX-WINDOWS.md](CODEX-WINDOWS.md).

The 24-hour stage starts only if the earlier stages show it is reasonable (no crash, no unrecovered stall, no sleep or lock in the one-hour test, enough storage and memory). If the screen locks during a stage, that stage is marked BLOCKED and the others continue; it is never reported as a pass.

## 1 · Download

1. Download **SentriFace-Live-Qualification-Kit-Windows-x64.zip** and, if offered, its `.sha256` file.
2. In **Downloads**, right-click the ZIP and choose **Extract All…**, then **Extract**. Use a folder on the computer's own drive with a short path (for example `C:\Users\you\SentriFace-Kit`); avoid OneDrive and network folders.

Optional checksum check: open **PowerShell**, type `Get-FileHash ` (with the space), drag the ZIP onto the window, press Enter, and compare the hash with the `.sha256` file (letter case does not matter).

## 2 · First start (setup, about 5–10 minutes once)

1. Open the extracted folder and double-click **Test-SentriFace-Live.cmd**.
2. If Windows shows **Windows protected your PC**, choose **More info**, then **Run anyway**. If it shows **Open File – Security Warning**, choose **Run**.
3. A window shows four setup steps. The kit downloads its own pinned copies of Node.js, Electron and the test-only camera laboratory (about 650 MB) into its folder and checks each download against its published checksum. It also removes Windows' "downloaded from the internet" mark from the kit's own files only.
4. The **SentriFace Live Qualification** window opens. You can minimise the black window; do not close it while testing.

If an organisation policy blocks PowerShell scripts, the setup window says so; ask the administrator of that PC, or use another PC.

## 3 · The testing menu

| Step | What it does | Time |
|---|---|---|
| 1 Check computer compatibility | Confirms Windows, memory, free storage, graphics, decoders and the kit's components | 1 min |
| 2 Open Live demonstration | SentriFace Live with four moving test cameras. Nothing is measured | as long as you like |
| 3 Quick qualification | 1, 2 and 4 cameras at 720p and 1080p, full screen, lock, recovery and shutdown | about 6 min |
| 4 Full performance qualification | Complete matrix, H.265, MJPEG, hardware-only decoding with Windows' GPU Video Decode counters, faults, resilience, frame pacing, camera substreams | about 35 min |
| 5 One-hour stability test | Four 1080p cameras for 60 minutes | about 1 hour |
| 6 Extended 24-hour stability test | Four 1080p cameras for 24 hours | overnight |
| 7 Optional built-in camera test | The PC's own camera, if it has one | a few minutes |
| 8 View and export results | Reports and results ZIPs | |
| 9 Stop and clean up | Stops anything the kit left running, clears temporary files, keeps results | |

Recommended order: **1 → 3 → 4 → 5**, then **6** overnight.

What to expect: the quick test reports **PARTIAL** even when everything it tested passed, because it does not cover everything. Hardware decoding counts as proven only when Windows' GPU Video Decode counters show SentriFace Live using the decoder during the full test.

## 4 · Running a test

1. Plug in the power, choose the **Best performance** power mode (Settings → System → Power), and close other applications.
2. Choose the test and press **Start**.
3. SentriFace Live windows open and close by themselves. **Leave them in front and do not use the PC** until the console says the test has finished.
4. To stop early, press **Stop the test**. Everything measured so far is kept and reported.

Keep the PC awake and unlocked until a test ends: if it sleeps or the screen locks, the report marks the test as interrupted (BLOCKED) and it must be repeated. Closing the console window stops the test and keeps what was measured.

For the 24-hour test: Settings → System → Power → set **When plugged in, turn my device off / put my device to sleep after** to **Never** for the night. The kit asks Windows not to sleep while a test runs (a temporary request that ends with the test; no setting is changed). It does not stop the screen from locking: if your PC locks after some minutes, set the screen lock and screen saver to a longer time for the night, or the affected stage is marked BLOCKED.

## 5 · Results and sharing

When the test finishes, choose **Open the report** (it opens in your web browser), then **Show the results ZIP** and send that ZIP to the engineer. Personal names and folder paths are removed; nothing is uploaded by the kit. [RESULTS.md](RESULTS.md) explains the report.

## 6 · Optional built-in camera test

Same as on the Mac: separate window, **Start camera** turns it on, **Stop** or **Esc** turns it off (even while starting), and it also turns off on lock, sleep, error and when the window closes. After unlocking it stays off until you press **Start camera** again. No microphone, no recording, nothing saved or sent. Windows may ask for camera permission (Settings → Privacy & security → Camera → *Let desktop apps access your camera*). One camera in several tiles is a single-source experiment, not a security-camera test.

## 7 · Open the demonstration without testing

Double-click **Start-SentriFace-Live.cmd**, then choose **Start demonstration session** (a labelled demonstration, not a SentriFace Edge sign-in). Close the window to finish.

## 8 · Troubleshooting

| Problem | What to do |
|---|---|
| "Windows protected your PC" | **More info → Run anyway** |
| A download failed or did not match its checksum | Check the internet connection and start again; damaged downloads are deleted and fetched again |
| "The kit is already being set up in another window" | Use that window, or close it and start again |
| "Another qualification test is already running" | Wait, or choose **9 Stop and clean up** |
| The PC slept or restarted during a test | Start the kit, choose **9 Stop and clean up**; partial results are kept and reported |
| Antivirus quarantined `sentriface-live-camera.exe` | Restore it, or download the kit again. The compatibility check verifies its checksum |
| Very long folder path errors | Extract the kit to a short path such as `C:\SentriFace-Kit` |

## 9 · Clean up or remove the kit

**9 Stop and clean up** stops leftover processes and clears temporary data; results stay. To remove everything, close the console and delete the kit folder. The kit writes nothing outside its folder apart from Windows' normal temporary files.
