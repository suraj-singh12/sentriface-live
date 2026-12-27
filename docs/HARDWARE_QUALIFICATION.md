# SL-A01b · physical Windows 11 and Apple M3 qualification procedure

[Roadmap](ROADMAP.md) · [Testing](TESTING.md) · [Performance](PERFORMANCE.md)

Synthetic streams only. No cameras, no camera network, no Edge data. Use a standard (non-administrator) account. Close other applications. Keep the machine on mains power. Record exact hardware, OS build, GPU driver, power mode and display resolution.

## What the hosted runs already established

Hosted Windows Server 2025, a virtual M1 and Ubuntu runners ([results](PERFORMANCE.md#hosted-runners--windows-macos-and-linux)) showed the software path. SL-A01b must answer what they could not:

- **4 × 1080p.** Windows passed in four of five runs at 300 to 450 ms latency p95 with software decoding; the virtual M1 missed smoothness (interval p95 93 ms). Physical hardware with hardware decoding should do much better. If it does not, the lab's encoders (up to 1.8 cores on the same machine) are the first thing to move to a second computer.
- **Hardware decoding.** Hosted Windows had no decode engine (telemetry counters returned 0 samples). On the virtual M1, H.264 `prefer-hardware` was reported unsupported while H.265 decoded through the platform decoder. Record both on the physical machines.
- **Memory.** The virtual M1 reported 679 MiB working set at 4 × 1080p. Working set includes shared and compressed pages; read the footprint (Activity Monitor "Memory" column) for the 600 MiB figure.

## Windows 11 x64 (Intel integrated graphics)

```powershell
git clone https://github.com/suraj-singh12/sentriface-live.git
cd sentriface-live
git checkout integration/standalone-live
.\run.ps1 setup
.\run.ps1 test
# Default decoder selection, full matrix and faults
.\run.ps1 benchmark --suite matrix,enginecore,codecs,faults,compare --out .bench\win-default
# Hardware-only decoding: frames decode only if a hardware decoder is used
$env:SFL_DECODER_PREFERENCE = "prefer-hardware"
.\run.ps1 benchmark --suite enginecore,codecs --out .bench\win-prefer-hardware
Remove-Item Env:SFL_DECODER_PREFERENCE
# GPU Video Decode engine telemetry while a 4 x 1080p run plays (second terminal)
pwsh -File scripts\windows-gpu-telemetry.ps1 -Seconds 60 -Out .bench\win-gpu-telemetry.json
# Endurance: 60 minutes, then optionally 24 hours overnight
.\run.ps1 benchmark --suite stability --stability-minutes 60 --out .bench\win-stability-60
.\run.ps1 benchmark --suite stability --stability-minutes 1440 --out .bench\win-stability-24h
node bench\aggregate.mjs .bench\win-summary.json .bench\win-default .bench\win-prefer-hardware .bench\win-stability-60
```

Also check by hand: no console window flashes, DPI scaling at 125% and 150%, Snap layouts, OS lock (Win+L) hides video, sleep and resume, keyboard-only use (Tab, Alt+1/2/4, F, Esc, Ctrl+L).

## macOS on the Apple M3 8 GB

```bash
git clone https://github.com/suraj-singh12/sentriface-live.git
cd sentriface-live && git checkout integration/standalone-live
./run.sh setup
./run.sh test
./run.sh benchmark --suite matrix,enginecore,codecs,faults,compare --out .bench/m3-default
SFL_DECODER_PREFERENCE=prefer-hardware ./run.sh benchmark --suite enginecore,codecs --out .bench/m3-prefer-hardware
./run.sh benchmark --suite stability --stability-minutes 60 --out .bench/m3-stability-60
node bench/aggregate.mjs .bench/m3-summary.json .bench/m3-default .bench/m3-prefer-hardware .bench/m3-stability-60
```

During a 4 × 1080p run, open Activity Monitor → GPU History, and record memory pressure. VideoToolbox use can be confirmed with `sudo powermetrics --samplers gpu_power -n 5` if the owner allows elevation; it is optional.

Check by hand: Ctrl-Cmd-Q (lock screen) hides video, sleep and wake, Stage Manager and full-screen spaces, keyboard-only use.

## Acceptance for SL-A01b

| Target | Pass condition |
|---|---|
| Delivered frames | ≥ 95% at 1, 2 and 4 × 720p and 1080p, H.264 |
| Frame interval p95 | ≤ 1.5 × nominal |
| Latency p95 | ≤ 500 ms source to render |
| Reconnection | ≤ 10 s after source recovery |
| Lock | ≤ 100 ms, zero canvases |
| Shutdown | zero surviving processes |
| Worker memory growth | ≤ 5% over 60 minutes |
| M3 memory | ≤ 600 MiB process tree at 4 × 1080p (private bytes or footprint) |
| Hardware decoding | Frames decode under `prefer-hardware`, and GPU Video Decode telemetry is non-zero (Windows) |
| H.265 | Decoded with hardware, or the fallback guidance shown |

Store the output directories on a new `evidence/sl-a01b` branch with `SHA256SUMS`, and update [PROJECT_STATE](PROJECT_STATE.md).
