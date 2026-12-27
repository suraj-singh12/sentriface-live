# SL-A01b · Windows x64 · 27 December 2026

**Owner pause in effect.** [#4](https://github.com/suraj-singh12/sentriface-live/issues/4) · [#12](https://github.com/suraj-singh12/sentriface-live/issues/12) · [PR #11](https://github.com/suraj-singh12/sentriface-live/pull/11) head fa07f3aa697dd558907947b4b6103b513fae3f07. [Run 52084130821](https://github.com/suraj-singh12/sentriface-live/actions/runs/52084130821), artifact 17964679889, kit revision **9793bd812844b718a4589f3cbc4f7e7f35a7ef77**. Later PR change was workflow only. Windows ZIP 1,351,825 bytes, SHA-256 ff003c5d08640edad8c1abf6dffc6cc0aef5c97a8465e0cabc5a0e09e3a9ec80. [Host](environment.json), UTC+05:30.

| Stage | Outcome |
|---|---|
| Setup | Windows PowerShell 5.1 policy blocked the first attempt. PowerShell 7.6.9 setup completed. Node 24.24.0, Electron 45.8.2. |
| [Compatibility](session/compatibility.json) | 13/13 OK. WebGL enabled. H.264, H.265 and Main 10 advertised. Hardware operation remains unproven. |
| [Quick](quick/results.json) | 15:44:33 UTC. PARTIAL. 8 checks passed, 0 failed, 8 not tested. Six saved scenarios. [ZIP verification](session/verify-quick.log) matched all 14 members plus the outer digest. |
| [Full with WebGL requested](interrupted-full/logs/matrix.log) | 15:47:28 UTC. INTERRUPTED during the first of ten steps. Five persisted H.264 matrix records, three single-stream and two four-stream 720p25 runs. Four-stream repetition 3 started without a saved result. No completed Full report, codec or WebGL test. |
| Stability | One hour never started. No evidence to resolve worker memory growth. No 24-hour run. |

The original Full session JSON retained its running marker when the owner stopped the controller at 15:52:17 UTC. [Stop check](session/live-stop.txt) confirmed zero remaining kit processes. Its marker is historical. Do not resume or repeat on the basis of this archive.

Quick minimum delivery 99%. Four 1080p25 cameras delivered 25 fps with 58.8 ms p95 frame interval against 60 ms, 88 ms p95 latency and 348.3 MiB mean app-tree private memory. Worst lock 22 ms, reconnection 2.32 s, shutdown 514 ms. No orphans. Chrome Remote Desktop shared GPU time at about 4% 3D in two baseline samples. Process-filtered counter peaks use recorded rows only. Zero values on one decode engine are inconclusive. No local-console comparison. AMD and NVIDIA, 16 GiB, cannot establish Intel or 8 GiB results.

## Historical commands

The kit used its own Node runtime and verified prebuilt camera worker. The controller set SFL_NODE and SFL_WORKER, used synthetic sources only and ran the following commands in order. The Quick verification was read-only. No testing was performed for preservation.

```powershell
powershell.exe -NoProfile -NonInteractive -File scripts/kit/bootstrap.ps1 -Action setup
& ./scripts/kit/bootstrap.ps1 -Action setup
node qualify/engine.mjs check --json
node qualify/engine.mjs run --profile quick
node qualify/engine.mjs run --profile full --webgl
node qualify/engine.mjs verify --zip <quick.zip> --json
```

Only reviewed measurements, session records and metadata are included. The source ZIP and raw screenshots are tracked by hash. No camera, customer or operator data was used.
