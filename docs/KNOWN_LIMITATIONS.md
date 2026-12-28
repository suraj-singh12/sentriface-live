# Known limitations and risks

[Project state](PROJECT_STATE.md) · [Performance](PERFORMANCE.md) · [Experiments](EXPERIMENTS.md)

## Readiness audit before physical acceptance · 28 December 2026

| Item | Finding | Disposition |
|---|---|---|
| R1 · retried steps | A retry of one step replaced the whole stage's verdict | **Fixed** (D-L48), fixture test |
| R2 · H.265 variants, MJPEG | One decoded variant passed the H.265 check; an MJPEG scenario that never streamed was ignored | **Fixed** (D-L48), acceptance tests |
| R3 · run verdict | The unattended run's verdict could only be PARTIAL or FAIL | **Fixed** (D-L48). Stage and combined results were always in the ZIP, so a run made with the `daf4ed0` kit can be re-judged from its records |
| R1b, R2b, R3b (independent review) | The endurance gate and safety check read only the retry; a cancelled first attempt could be retried; a stage interrupted on resume judged superseded attempts; planned hardware-only runs without a record could pass | **Fixed** (D-L50), tests fail on the earlier code |
| Kit at `80b5372` | Delivered (D-L50): contains R1–R3 and R1b, R2b, R3b; verified in run 52237168123 | Current |
| Kit at `daf4ed0` | Superseded by `80b5372`; contains R1 to R3 | Kept as delivered: with R3 its headline verdict can never read PASS, so none of them can turn a failure into a headline PASS (R1 can show PARTIAL instead of FAIL; R2 can show the H.265 or MJPEG row as PASS). The reviewer applies D-L48 by hand to the returned ZIP: stage results, the combined checks and the per-variant codec records are all in it ([SOP](SOP.md#owner-qualification-results)) |
| Kit custody | The `daf4ed0` kit, all CI artifacts and job logs were held only by expiring GitHub storage; release-asset upload is refused from the Kiro sandbox | **Preserved** on the private branch `temp/sentriface-live/preservation-daf4ed0` `b734bcb` (D-L49), read back |
| Sleep detection | Based on wall-clock gaps between one-minute samples: a large forward clock correction would read as sleep | Conservative (a false BLOCKED, never a false pass); not changed |
| Step logs over 24 hours | Each step log keeps its current part and one earlier 20 MiB part | Measurements are in the records, not the logs; not changed |
| Windows Update restarts | A forced restart interrupts the run; the agent's one command resumes it | Owner may pause updates for the run; the kit never changes the setting |
| Machine-level PowerShell policy | `-ExecutionPolicy Bypass` cannot override a Group Policy setting | Not reproduced: hosted runners passed through Windows PowerShell 5.1; on the owner's PC the 9793bd8 Quick was set up through PowerShell 7 after a 5.1 attempt without `-ExecutionPolicy Bypass` was refused. If a machine policy refuses the launcher, PowerShell prints its own error and nothing runs |

## Unattended qualification and M3 follow-up · 27 December 2026

| Item | Finding | Disposition |
|---|---|---|
| Owner M3 Quick, Full and One-hour results (update, later on 27 Dec) | Records retrieved from the private repository and analysed ([analysis](https://github.com/suraj-singh12/sentriface-live/blob/evidence/sl-a01b-prep/evidence/sl-a01b-prep/m3-owner-2026-12-27/README.md)). In Quick and Full every measured target was met, including M3 memory at 362.8 MiB. One hour: 0 lost source frames, the 3 low-delivery minutes were late frames shown later, renderer memory rose during the first 12 minutes and then stayed flat | **Mixed-workload owner evidence** (D-L43). Hour verdict PARTIAL; H.265 stamp misses at 30–42% confirmed on the M3 (cause open) |
| Owner M3 Quick, Full and One-hour results | Reported by the owner (4 × 1080p25 delivered 100%, full-test latency p95 60 ms, footprint 362.8 MiB, Canvas 2D and WebGL at 25 fps; one hour: 25.01 fps mean, no crash or unrecovered stall, application footprint 350.7–457.2 MiB, renderer 72.4–146.4 MiB, worker private memory +17.78%, interval target exceeded in 22 minutes, three minutes below minimum per-camera delivery). The ZIPs were **not received**: checksums, revision and hardware could not be verified | **Mixed-workload, owner-reported, unverified** (D-L41). Not on an evidence branch. No cause is concluded. Preserve them with `node qualify/engine.mjs verify --zip FILE` when they arrive |
| Minute-level fps above 25 | Explained by a backlog shown faster than real time at a window boundary (and by the laboratory's catch-up after it falls behind); not extra frames | Diagnosed and instrumented (D-L37); acceptance unchanged |
| Renderer memory growth on the M3 (owner-reported 72 → 146 MiB) | Review found no retained frames, decoders, canvases or textures (every `VideoFrame` closed, decode queue bounded at 12, WebGL textures and contexts released on dispose, stats bounded). The stamp read allocated a new buffer for every measured frame (about 150 KB at 1080p, 100 a second at 4 × 1080p25), leaving memory readings to garbage-collection timing | **Fixed**: stamp buffers reused (bounded pool, regression test). Renderer script heap now recorded per minute to separate script retention from native and GPU memory. Cause on the M3 **open** |
| Worker private memory (+17.78% M3, +9.4% hosted Windows) | Each frame is a fresh allocation of varying size (Annex B conversion, framing); live heap was flat in every measured run. Allocator retention remains the leading, unconfirmed explanation | **Open**, no change (no speculative rewrite). Live heap per minute is in every record |
| Synthetic laboratory contention | The generator keeps an absolute schedule and sends late frames back to back when it falls behind | Its own rate and lag are now recorded per minute (`source-behind`) |
| Audit L1 · IPv6 in exports | IPv6 literals survived the sanitizer | **Fixed** (D-L45), tests on the final ZIP of a real `finalize` and of a consolidated campaign |
| Audit L2 · passes without coverage | "Uninterrupted" passed with no monitoring; the lock check passed without a surface count | **Fixed** (D-L46). The same review found and fixed: configurations that never streamed and cameras without a tile report were left out of capacity; planned configurations missing from the records; launches without a shutdown record; a minute without tile reports counted as video; a hardware run that failed for another reason read as "no hardware decoder" |
| Restart and orphan safety | Locks could be held by a reused process id after a restart; the telemetry sampler could outlive a crashed engine | **Fixed** (D-L47) |
| Windows launcher from PowerShell 7 | `Get-FileHash` not found (inherited module path); final-kit run 52143085481 | **Fixed** (D-L42) and verified on the hosted runner through Windows PowerShell 5.1, PowerShell 7 and CMD |
| Windows Complete integrity stage | Stopped every Windows run: the manifest's `.exe` names got a second `.exe` (found by final-kit run 52146806826) | **Fixed**, regression test |
| MJPEG memory on the M3 (R-19) | 570 MiB (1 × 720p25) and 731 MiB (4 × 720p15), against about 300–360 MiB for H.264 | Observation outside the M3 target (4 × 1080p H.264); MJPEG cameras are SL-A05 |
| Hosted macOS | Not acquired for most hosted runs | The M3 and the Mac Essential preset |
| 24-hour Windows run | Not executed (no cloud 24-hour run by design) | Codex handoff: [CODEX-WINDOWS](../user-docs/qualification/CODEX-WINDOWS.md) |
| Chrome Remote Desktop | A disconnection may lock the PC; a lock is recorded and makes that stage BLOCKED, it is never bypassed | Owner chooses lock settings for the run |

## Final engineering audit · SL-A01b preparation, final non-physical pass, 27 December 2026

Each area was reviewed in code and with targeted tests. Confirmed defects were fixed with regression tests; hardware questions stay open.

| Area | Finding | Disposition |
|---|---|---|
| M3 memory footprint | **Defect**: on macOS the tree total added the application's physical footprint to the workers' resident size (two bases) | **Fixed** (D-L34), unit test. The M3 figure itself stays physical-only |
| H.265 unreadable stamps | No accounting defect left. Missing: why a stamp is unreadable | **Diagnostics added**: per-reason miss counts (too small, low contrast, sync bits, check bits) and the decoded frame's format, coded, display and visible size, range, matrix and transfer are now in every record. Cause **open for the M3** |
| Frame pacing | Reviewed scheduling and the presentation option again; no new defect | No change (no speculative tuning). macOS 4 × 1080p interval **open for the M3** |
| Windows worker memory | Reviewed; nothing new without physical data | **Open**: allocator retention suspected, unconfirmed. No optimization |
| Substream switching and restoration | Reviewed the focus switch and the return to grid, including after lock and camera-list edits; covered by the substream and resilience suites | No defect found |
| Lock, sleep, cancellation, recovery | **Defect**: a sleep or screen lock during a measured run was not recorded, so a run spanning a sleep could still pass. **Defect**: closing the console window during a run left the engine running | **Fixed** (D-L33): power events reach the engine and set `uninterrupted` to BLOCKED; a closed console cancels the run with partial results. Unit tests |
| Camera permission and privacy | Reviewed after the activation-race fix (D-L31); regression tests kept | No new defect |
| Interrupted-test recovery | Reviewed: recovery after a crash or restart, second instance, clean-up | Covered by the defects above; existing tests kept |
| Results integrity and sanitization | **Defect**: a short user or computer name was replaced inside other words, corrupting field names. Reviewers had no integrity check | **Fixed** (D-L35): whole-word names, `verify --zip`. Unit tests including a tampered ZIP |
| macOS hardware-decoding evidence | No non-administrator, process-specific decoder telemetry exists. IOKit user clients opened by Live's own pids are the closest signal | **Observation added, not proof** (D-L32). Stays PARTIAL on macOS |

## Audit of open findings · SL-A01b preparation, 27 December 2026

Every open SL-A01a finding was classified as **software** (fixable in this assignment), **physical** (needs measurement on the owner's hardware) or **deferred** (a later approved stage).

| Finding | Class | What was done | Disposition |
|---|---|---|---|
| A · Windows worker memory +7.42% over 60 min (R-5) | software, then physical | Workers self-report memory and live heap (D-L25); the PowerShell sampling that disturbed Windows is gone; worker-only soak; Windows 60-minute verification | Live heap flat after warm-up (0%): no growth in the worker's own allocations. Private bytes +64% (+9.4% after warm-up, about 0.02 MiB per minute for four workers): allocator retention is the leading explanation, **not confirmed**. The acceptance basis (working set) fell 47% because Windows trims it, so the unchanged definition passes without meaning it; the kit reports that case as PARTIAL. **Open for the physical Windows PC**; no speculative optimization; acceptance definition unchanged |
| B · macOS 4 × 1080p frame interval 93 ms (R-12) | software, then physical | Reviewed scheduling, stale frames, queue pressure and frame disposal; built and measured per-refresh painting (D-L21) | Interval p95 now 58–85 ms (median 60.2) on the virtual M1 with the default painting; per-refresh painting was worse and stays an option. **Open for the M3**: target still missed in one run in three and in the quick test (66 ms) |
| C · Four 1080p cameras on small machines (R-11) | software, then physical | Pipeline review (copies, allocations, redraws, bounds), grid-substream strategy (D-L22), replay fixtures to remove lab load (D-L23) | Substreams meet the targets on the virtual M1 and in one of two Windows runs; replay shows the lab's own load explains a large part of the Windows drops. Four 1080p grid tiles remain **open for physical hardware** |
| D · HEVC stamps unreadable on ~30% of frames (R-13) | software (accounting), physical (root cause) | Misses no longer count as drops; read path and frame format recorded; adaptive threshold; offline stamp check 100% in software decoding | Accounting **fixed** (0.44% dropped instead of 23–28%). Unreadable stamps on 26–35% of hardware-decoded HEVC frames remain; latency is computed from the readable frames and the miss rate is reported. **Physical** (M3) for the cause |
| Camera experiment activation race (review) | software | Generation counter, one-shot host gate, lock handling (D-L31) | **Fixed**; reproduced on `3dacaa1`, regression tests added |
| E · Resilience | software | Resilience suite: repeated and concurrent outages, camera removal and return, minimise and restore, rapid switching, quit while reconnecting | **Defect found and fixed**: saving the camera list froze unchanged tiles. Renderer-crash notification delay was a container artefact (7–63 ms hosted). Minimise and restore: keeps playing on macOS and Windows (correction round) |
| F · MJPEG lab interoperability (R-7) | software | Small RFC 2435 RTSP fixture in the lab (D-L24) | **Fixed for the lab**: MJPEG plays at 25 fps (1 × 720p25) on macOS and Windows. Physical MJPEG cameras remain **deferred** to SL-A05 |
| Renderer memory against 600 MiB on the M3 (R-3) | physical | macOS physical footprint now measured (probe) | Virtual M1: 617–665 MiB with four 1080p cameras, 413–423 MiB with substreams. **Open for the M3** |
| H.265 on Windows (R-4) | physical | Hardware-only decoding test and GPU Video Decode counters in the full profile | **Open for the physical Windows PC** (hosted Windows has no GPU) |
| Hardware decoding shown by OS telemetry | physical | Windows counters sampled for the whole step and attributed to SentriFace Live's GPU process and each codec's measurement window (D-L29); macOS has no decoder telemetry without administrator rights | Decoding under the hardware-only preference alone is now reported as inconclusive, never PASS. **Open for both physical machines**; on the M3 it stays **unverified by the kit** (needs an administrator-run check later) |
| 24-hour endurance | physical | Extended test in the kit (idle override up to 48 h, test harness only) | **Open**: owner runs it |
| B-frame latency (R-8) | deferred | — | Camera configuration guidance; SL-A05 |
| retina maintenance (R-9) | deferred | — | Watch releases; SL-A05 physical cameras |
| Physical cameras, ONVIF, USB capture, glass-to-glass latency | deferred | — | SL-A05 |
| Packaging, signing, firewall rules | deferred | — | SL-A06 |

## Open risks

| ID | Risk | Evidence | Next step |
|---|---|---|---|
| R-2 | Physical Windows 11 and M3 untested | Hosted runners only | Owner runs the kit (SL-A01b, [#4](https://github.com/suraj-singh12/sentriface-live/issues/4)) |
| R-3 | Memory against the 600 MiB M3 target | Virtual M1 footprint 617–665 MiB at 4 × 1080p | Kit's full test on the M3 reports it on the footprint basis |
| R-4 | H.265 needs a platform decoder; none on hosted Windows | Hosted codec runs | Full test on the Windows PC (HEVC Video Extensions state matters) |
| R-5 | Worker memory growth on Windows | Hosted 60 min: private bytes +9.4% after warm-up with a flat live heap (allocator retention suspected, unconfirmed); working-set basis unreliable on Windows | One-hour and 24-hour tests on the Windows PC |
| R-8 | B-frame streams add about 160 ms | SL-A01a engine runs | Camera profile guidance |
| R-9 | retina has a small maintainer base, pinned to 0.4.21 | D-L05, D-L06 | Watch releases |
| R-11 | Four 1080p grid tiles exceed small virtual machines | Hosted records | Physical runs; substreams as the fallback configuration |
| R-12 | macOS frame interval at 4 × 1080p at or slightly above 60 ms on the virtual M1 | Campaign pacing runs | M3 run |
| R-13 | HEVC stamps unreadable on 26–35% of frames hosted and 30–42% on the M3 | Campaign codec runs; M3 Full: every miss is a check-bit failure after a correct sync, on both read paths and both preferences, with H.264 at 0% | Read path ruled out. Next, check how H.265 encodes or decodes the stamp cells (synthetic, offline) |
| R-14 | Hosted macOS capacity is scarce | Repeated "not acquired" jobs | Use the M3 for macOS evidence |
| R-15 | Replay fixtures arrive in bursts on macOS (interval p50 5–7 ms, p95 ~170 ms) | Campaign replay runs | Use replay for delivery and resources only; live mode for smoothness and latency |
| R-16 | Unsigned kit: macOS needs right-click → Open the first time; Windows SmartScreen may warn | By design (no signing before SL-A06) | Guides explain both |
| R-18 | The macOS decoder observation runs `ioreg -l -w0` every 5 s during the hardware-only step, which adds a little CPU there | Design (D-L32); only on macOS and only with the hardware-only preference | Hardware-only records are not used for the playback targets |
| R-17 | Setup downloads about 650 MB on first start and needs nodejs.org, npm, GitHub and the electron mirror reachable | Kit design (D-L20) | Run setup once on a good connection |

Resolved during SL-A01a and since: R-1 (repository), R-6 (renderer-crash delay, container artefact), R-7 (MJPEG in the lab), R-10 (Linux sandbox in hosted runs).

## Functional limits of the prototype

- Synthetic loopback cameras only. No LAN cameras, ONVIF discovery or USB capture devices.
- No authentication; the demonstration session is not access control and is labelled as such.
- Camera credentials only from the test environment; OS-vault storage is SL-A04.
- Grid substreams are an experimental option set per camera (`subUrl`) and per workspace; there is no interface to enter a substream address yet.
- A tile that returns from full screen, unlock or a substream switch waits for the next key frame (up to one GOP).
- The interface has not had a full accessibility audit (keyboard focus, labels and reduced motion are handled; screen-reader testing was not done).
- Not packaged, signed or installed. No firewall rules installed.
- The built-in camera experiment is development-only and single-source.

## Measurement limits

- One Linux container and hosted virtual machines. None has an Intel iGPU or a physical M3; Windows and Linux runners have no GPU. Runner CPU types vary between jobs.
- Memory bases differ by platform: container PSS, Windows private bytes, macOS physical footprint (from SL-A01b preparation; SL-A01a used working set). Each record carries its `memoryBasis`.
- Latency is source-to-render, not glass-to-glass. Replay mode measures no latency.
- Lab and Live share the computer; lab cost is reported separately. Replay mode reduces it to a few percent.
- macOS has no decoder telemetry without administrator rights; hardware-only decoding plus the IOKit observation (D-L32) is the macOS evidence, and neither is proof.
