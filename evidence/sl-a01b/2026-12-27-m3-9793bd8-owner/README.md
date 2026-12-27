# SL-A01b · Apple M3 owner runs · 27 December 2026

**Historical review only. Live remains paused.** No repeat, automatic retry or 24-hour test. No Windows or physical-camera acceptance. Owner-produced synthetic camera runs, inspected by the Mac Codex agent.

Apple M3, 8 GiB, ARM64 macOS 27.3 (26C62), standard account, Node 24.24.0. Kit [9793bd812844b718a4589f3cbc4f7e7f35a7ef77](https://github.com/suraj-singh12/sentriface-live/commit/9793bd812844b718a4589f3cbc4f7e7f35a7ef77), hosted build 52084130821. [PR #11](https://github.com/suraj-singh12/sentriface-live/pull/11) was at fa07f3aa697dd558907947b4b6103b513fae3f07 when reviewed. Only the CI workflow changed between these revisions.

| Profile and UTC start | Outcome | Source ZIP bytes | Reviewed members |
|---|---|---:|---:|
| [Quick](quick.json) · 12:29:47 | PARTIAL · 9 pass, 7 untested | 1810869 | 14 |
| [Full with WebGL](full.json) · 12:53:55 | PARTIAL · 11 pass, 2 partial, 3 untested | 10770612 | 68 |
| [One hour](hour.json) · 13:31:10 | PARTIAL · 4 pass, worker growth partial, 11 untested | 22311 | 8 |

The three original ZIP names and SHA-256 values are in the profile JSON files. Each ZIP passed CRC, external digest and complete internal manifest verification. Counts exclude the manifest. All three completed. No interrupted M3 session appeared in this kit. The separate Windows interruption is outside this review.

The four-stream 1080p25 matrix medians were 100% delivery, 47.8 ms frame interval p95, 60 ms source-to-render latency p95 and 362.8 MiB footprint. H.264 and H.265 decoder attribution remains inconclusive. Canvas 2D remains the default. The hour was mixed use with unmeasured concurrent browser load. No causal attribution. All 60 minute windows matched the progress log. No gaps, stalls over two seconds, restarts or survivors. Shutdown took 273 ms. Worker measure −34.64%, private bytes +17.78% (+6% after warm-up) and live heap +30%. The heap stayed at 1.3 MiB from minute 29. This does not establish a leak. Worst-stream interval p95 exceeded 60 ms in 22 windows.

## Reproduction and custody

The owner used the kit console with Quick, Full including WebGL, and One hour. See the [pinned procedure](https://github.com/suraj-singh12/sentriface-live/blob/9793bd812844b718a4589f3cbc4f7e7f35a7ef77/docs/HARDWARE_QUALIFICATION.md). No benchmark commands were run during preservation. To review the existing archives only, copy verify.py to a new empty folder, then run the following there with the original ZIPs and sidecars available.

```sh
python3 -I verify.py "$RESULTS_FOLDER"
```

Verify the files of this snapshot with `shasum -a 256 -c SHA256SUMS`. [SIZES](SIZES) lists bytes. [Handoff](HANDOFF.md) records the remaining gates. Keep the original owner ZIPs private. Append corrections in new directories and never merge this branch.
