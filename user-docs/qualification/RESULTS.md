# Reading and sharing qualification results

Every test creates, inside the kit's `results` folder:

- a folder named after the start time and the test, with `export/report.html` (the report) and the measurements;
- **SentriFace-Live-results-….zip**: the file to share, and a `.sha256` file to check it.

## The report

| Section | What it tells you |
|---|---|
| Verdict | **PASS**: every required target met, with conclusive evidence. **FAIL**: at least one target missed (the report says which and by how much). **PARTIAL**: not a pass yet: some targets were met only in part, could not be measured conclusively, or were not part of this test. A quick test is always PARTIAL for that reason; the report lists what is still needed. **BLOCKED**: the test could not run (the compatibility check found a missing requirement), or the computer went to sleep or locked during the test, so it must be repeated |
| This computer | System, processor, memory, storage, power and graphics, as reported by the computer |
| Results against the targets | Each documented target with the measured value. **NOT TESTED** for "stayed awake and unlocked" means nothing was watching for sleep or a screen lock (for example on Linux, which does not report screen locks); it is never shown as a pass. **UNSUPPORTED** means this computer cannot do it (for example H.265 without a hardware decoder); **NOT TESTED** means this test did not cover it |
| Camera capacity | For 1, 2 and 4 cameras at 720p and 1080p: frames delivered, smoothness (time between pictures), delay from frame creation to the screen, CPU and memory |
| Hardware decoding evidence | Whether video was decoded by the graphics hardware, for H.264 and H.265 separately. Only operating-system telemetry counts as proof (Windows). Decoding with the hardware-only setting is shown but reported as inconclusive. On a Mac this stays inconclusive, because macOS gives no decoder telemetry without an administrator password; that is expected and not a fault of your Mac. The report adds an observation of which decoder connections SentriFace Live held open, which is not proof |
| Experiments | Measurements without targets that help choose settings: frame pacing, camera substreams, pre-encoded fixtures, MJPEG, WebGL |
| Stability timeline | Memory, frame rate and delay minute by minute during the one-hour or 24-hour test |
| What did not pass, and why | The failed checks and the most likely cause found in the measurements |
| Recommended operating configuration | The heaviest camera configuration that met every target on this computer |

The targets are those approved for SentriFace Live: at least 95% of frames delivered, time between pictures at most 1.5 times the frame period, delay at most 500 ms, lock within 100 ms, recovery within 10 s, worker memory growth at most 5% over one hour, and on the Apple M3 at most 600 MiB for four 1080p cameras.

The delay is measured from the moment each synthetic frame was made to the moment it was painted. It is not the delay of a real camera lens to the screen.

## The consolidated ZIP (Run all qualification tests)

`SentriFace-Live-Windows-Complete-….zip` or `SentriFace-Live-Mac-Essential-….zip` holds `dashboard.html` (open this first: verdict, stages, what was covered, all targets together and stage by stage, the computer, capacity and recommendation, renderer comparison, hardware decoding evidence, stability and memory charts with other load on the computer, failure diagnostics, what was not verified, revision), `stages/` with every stage's own report and measurements, `acceptance-matrix.csv`, `environment.json`, `campaign.log` and `SHA256SUMS`. The kit verifies the ZIP before it says the run is finished.

"Other load" in the charts is the computer's total processor use minus SentriFace Live and the test laboratory. It includes the system's own display work, so it is never zero; a rise means something else was using the computer. Only totals are recorded: never program names, window titles, browsing or files.

## Sharing

Send the results ZIP to the engineer. It contains `report.html`, `results.json` (machine-readable), CSV files, every measurement record, the logs and `SHA256SUMS`. User names, the computer's name, folder paths, network addresses and credentials are removed. Screenshots in it show synthetic test patterns only; the optional camera experiment never saves pictures.

Engineers can check a received ZIP with `node qualify/engine.mjs verify --zip FILE` from a kit or checkout; it reports any file that changed after the test.

These are **owner results**: an engineer reviews them before they are accepted as engineering evidence.

## Keeping or deleting results

Results stay until you delete them. Deleting a result folder or ZIP has no other effect.
