# Testing SentriFace Live on your Mac (Apple Silicon)

This guide is for the Apple M3 MacBook with 8 GB of memory. It also works on other Apple Silicon Macs. You do not need to be a developer, an administrator password, Homebrew or any other software.

What the kit does: it plays made-up (synthetic) test cameras in SentriFace Live and measures how smoothly and quickly the pictures appear, and how much processor and memory it uses. Nothing is recorded and nothing is uploaded.

## The simplest way: Mac Essential (about 20 minutes, no endurance test)

Your Quick, Full and One-hour results are already taken. To check this revision on the Mac, right-click **Run-Full-Qualification.command** → **Open** → **Open**, read the plan and press **Return**. It runs a quick regression check, hardware-only decoding with the macOS decoder observation and an eight-minute controlled check with the Mac otherwise idle (to compare with the one-hour run, which was taken while other applications were in use). Earlier verified results ZIPs in the kit's `results` folder are included unchanged. It ends with one ZIP: `results/SentriFace-Live-Mac-Essential-….zip`. Do not use the Mac for those 20 minutes.

## With an automation agent on the Mac (Mac Essential, about 20 minutes)

The handoff record `records/live-windows-ready.json` (private `sentriface-research-assets`, branch `handoff/agent-transfers`) also names the verified Mac kit under `mac`. In Terminal, with an authenticated GitHub CLI (`REF` and `DIR` from `mac.durable.branch` and `mac.durable.directory`; the record's `mac.acquire.download` has them filled in):

```sh
mkdir -p ~/SentriFace-Kit && cd ~/SentriFace-Kit && for f in SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip.sha256; do gh api "repos/suraj-singh12/sentriface-research-assets/contents/DIR/$f?ref=REF" -H "Accept: application/vnd.github.raw" > "$f"; done
shasum -a 256 -c SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip.sha256 && ditto -x -k SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip . && cd SentriFace-Live-Qualification-Kit-macOS-AppleSilicon && nohup ./Run-Full-Qualification.command --yes > ~/SentriFace-Kit/mac-essential.log 2>&1 &
```

Progress: `./Run-Full-Qualification.command --status`. Stop safely: `--stop`. After an interruption, run `./Run-Full-Qualification.command --yes` again; it continues. The ZIP to return is `results/SentriFace-Live-Mac-Essential-*.zip`; its verdict is PARTIAL by design (no one-hour run and no decoder telemetry on macOS). Keep the Mac awake, unlocked and otherwise unused for those 20 minutes. This background start, stop, crash and resume were run through the launcher on a hosted Mac by the `final-kit` job (fixture bench).

## 1 · Download

1. Download **SentriFace-Live-Qualification-Kit-macOS-AppleSilicon.zip** and, if offered, its `.sha256` file.
2. Double-click the ZIP in **Downloads**. A folder with the same name appears.
3. Optional: move that folder somewhere permanent, for example your home folder. Avoid iCloud Drive and network folders; the kit stores about 1 GB in its own folder.

Optional checksum check: open **Terminal**, type `shasum -a 256 ` (with the space), drag the ZIP onto the window, press Return, and compare the result with the `.sha256` file.

## 2 · First start (setup, about 5–10 minutes once)

1. Open the kit folder.
2. **Right-click** (or Control-click) **Test-SentriFace-Live.command** and choose **Open**. macOS warns that it is from an unidentified developer: choose **Open** again. This is needed only the first time; afterwards a double-click works.
3. A Terminal window shows four setup steps. The kit downloads its own pinned copies of Node.js, Electron and the test-only camera laboratory (about 650 MB) into its folder and checks each download against its published checksum. Nothing is installed anywhere else.
4. The **SentriFace Live Qualification** window opens. You can minimise the Terminal window; do not close it while testing.

If macOS still refuses to open the file, open **System Settings → Privacy & Security**, scroll to the message about *Test-SentriFace-Live.command* and choose **Open Anyway**.

## 3 · The testing menu

| Step | What it does | Time |
|---|---|---|
| 1 Check computer compatibility | Confirms macOS, memory, free storage, power, graphics, decoders and the kit's components | 1 min |
| 2 Open Live demonstration | SentriFace Live with four moving test cameras, to try layouts, full screen and lock. Nothing is measured | as long as you like |
| 3 Quick qualification | 1, 2 and 4 cameras at 720p and 1080p, full screen, lock, recovery and shutdown | about 6 min |
| 4 Full performance qualification | The complete matrix with repetitions, H.265, MJPEG, hardware-only decoding, faults, resilience, frame pacing and the camera-substream option | about 35 min |
| 5 One-hour stability test | Four 1080p cameras for 60 minutes | about 1 hour |
| 6 Extended 24-hour stability test | Four 1080p cameras for 24 hours | overnight |
| 7 Optional built-in camera test | Your Mac's own camera in 1, 2 or 4 tiles (see below) | a few minutes |
| 8 View and export results | Reports and results ZIPs of every test | |
| 9 Stop and clean up | Stops anything the kit left running and clears its temporary files; keeps results | |

Recommended order: **1 → 3 → 4 → 5**, then **6** overnight if you can.

What to expect: the quick test reports **PARTIAL** even when everything it tested passed, because it does not cover everything. On a Mac, hardware decoding is always reported as inconclusive (macOS shows no decoder activity without an administrator password), so a Mac cannot reach an overall PASS; the report says exactly what is still open.

## 4 · Running a test

1. Connect the charger and close other applications. Keep the Mac awake and unlocked until the test ends: if it sleeps or the screen locks, the report marks the test as interrupted (BLOCKED) and it must be repeated.
2. Choose the test and press **Start**. The menu shows the estimated time.
3. SentriFace Live windows open and close by themselves. **Leave them in front and do not use the Mac** until the console says the test has finished. Covering or minimising the SentriFace Live window changes the measurements.
4. To stop early, press **Stop the test**. Everything measured so far is kept and reported. Closing the console window also stops the test.

For the 24-hour test: keep the lid open, connect the charger, and in **System Settings → Displays → Advanced** (or **Battery → Options**) prevent automatic sleep when the display is off. The kit asks macOS not to sleep while a test runs (it ends with the test and changes no setting); the display may still turn off and the screen may still lock as your settings say, and closing the lid still sleeps the Mac. A lock or sleep is recorded and makes the test BLOCKED.

## 5 · Results

When a test finishes, choose **Open the report**. The report opens in your web browser and starts with a verdict (PASS, FAIL or PARTIAL) and a plain summary. See [RESULTS.md](RESULTS.md) for what each section means.

To share: choose **Show the results ZIP** and send that ZIP to the engineer (for example by e-mail or a file-sharing link). It contains the report, the measurements and the logs. Your name, the computer's name and folder paths are removed. Nothing is uploaded by the kit.

## 6 · Optional built-in camera test

This is a separate experiment. The main qualification uses synthetic cameras only.

- Choose **7 Optional built-in camera test**, then **Open the camera experiment window**, then **Start camera**.
- macOS asks whether the kit may use the camera (it may name *Terminal* or *Electron*). You can refuse; nothing else needs the camera.
- The red **● Camera on** label and the green dot next to your Mac's camera show that it is on. Press **Stop** or **Esc** to turn it off, even while it is still starting. It also turns off when you lock the Mac, when it sleeps, on an error and when you close the window. After unlocking, it stays off until you press **Start camera** again.
- The microphone is never used. Nothing is recorded, saved or sent; the window shows only frame-rate numbers.
- One camera shown in several tiles is a **single-source** experiment. It says nothing about security cameras, RTSP, ONVIF or USB capture devices.

To withdraw the permission later: **System Settings → Privacy & Security → Camera**.

## 7 · Open the demonstration without testing

Double-click **Start-SentriFace-Live.command** (right-click → Open the first time). SentriFace Live opens with four synthetic cameras. Choose **Start demonstration session**; it is a labelled demonstration, not a SentriFace Edge sign-in. Close the window to finish.

## 8 · Troubleshooting

| Problem | What to do |
|---|---|
| "cannot be opened because it is from an unidentified developer" | Right-click the `.command` file → **Open** → **Open**, or **System Settings → Privacy & Security → Open Anyway** |
| A download failed or "did not match its published checksum" | Check the internet connection and start the kit again. Damaged downloads are deleted and fetched again |
| "The kit is already being set up in another window" | Use the other Terminal window, or close it and start again |
| "Another qualification test is already running" | Wait for it, or choose **9 Stop and clean up** |
| The Mac went to sleep or was restarted during a test | Start the kit again and choose **9 Stop and clean up**. The interrupted test's partial results are kept and reported |
| The compatibility check shows a red item | Follow the advice shown under it |
| The camera test says access was not allowed | **System Settings → Privacy & Security → Camera**, allow Terminal (or Electron), then try again |

## 9 · Clean up or remove the kit

- **9 Stop and clean up** stops leftover processes and clears temporary test data. Results stay.
- To remove everything, quit the console and drag the kit folder to the Bin. The kit wrote nothing outside its folder apart from macOS's own camera permission entry (only if you ran the camera test) and normal temporary files.
