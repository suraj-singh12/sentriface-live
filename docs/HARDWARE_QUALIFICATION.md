# SL-A01b · physical Windows 11 and Apple M3 qualification

[Roadmap](ROADMAP.md) · [Testing](TESTING.md) · [Performance](PERFORMANCE.md) · [Owner guides](../user-docs/qualification/README.md)

Physical qualification is run by the owner with the **qualification kit** (SL-A01b preparation, [#12](https://github.com/suraj-singh12/sentriface-live/issues/12)). Synthetic streams only. No cameras, camera network or Edge data. Standard (non-administrator) accounts.

## What the owner does

| Machine | Guide | Steps |
|---|---|---|
| Apple M3 MacBook, 8 GB (available now) | [MAC.md](../user-docs/qualification/MAC.md) | Check → Quick → Full → One hour → (24 hours overnight) |
| Windows 11 x64 PC with Intel integrated graphics (when available) | [WINDOWS.md](../user-docs/qualification/WINDOWS.md) | Same |

Each test writes a report and a results ZIP into the kit's `results/` folder. The owner sends the ZIPs to the engineering agent.

## What the kit measures per profile

| Profile | Suites (bench) | Key outputs |
|---|---|---|
| Quick (about 6 min) | `quick` | 1/2/4 × 720p and 1080p grid, full screen, lock, recovery, worker kill, shutdown, CPU, memory |
| Full (about 35 min) | `matrix` (3 reps), `codecs`, `mjpeg`, `hardware` with `prefer-hardware`, `faults`, `resilience`, `pacing`, `substream`, `capacity` in replay mode; optional `compare` (WebGL) | Complete target table, capacity table, hardware-decoding evidence (Windows GPU Video Decode counters sampled during the matrix and hardware steps), experiments |
| One hour | `stability` 60 min | Worker growth (target basis), warm-up-adjusted and live-heap growth (diagnostics), stalls over 2 s, restarts, shutdown |
| 24 hours | `stability` 1440 min | Same, long-duration criterion |

## Acceptance for SL-A01b

Unchanged from SL-A01a. The overall verdict is PASS only when every mandatory target is met conclusively; missing or inconclusive mandatory evidence gives PARTIAL (D-L30). Evaluated automatically by [qualify/acceptance.mjs](../qualify/acceptance.mjs) with states PASS, FAIL, PARTIAL, UNSUPPORTED, NOT TESTED and BLOCKED.

| Target | Pass condition |
|---|---|
| Delivered frames | ≥ 95% of the source rate, every configuration |
| Frame interval p95 | ≤ 1.5 × the frame period |
| Latency p95 | ≤ 500 ms source to render (not glass to glass) |
| Reconnection | ≤ 10 s after the source recovers |
| Lock | ≤ 100 ms, zero video surfaces while locked |
| Crashes and orphans | none; zero processes left after quitting |
| Worker memory growth | ≤ 5% over 60 minutes, first three against last three minutes |
| M3 memory | ≤ 600 MiB for every SentriFace Live process at 4 × 1080p, **physical footprint** (Activity Monitor's Memory column; the kit's probe reads the same value) |
| Endurance stalls | no unrecovered stall longer than 2 s |
| 24-hour run | worker growth ≤ 5%, no unrecovered stall |
| Hardware decoding | Per codec: frames decode under the hardware-only preference **and** the GPU Video Decode counters of SentriFace Live's own GPU process are active during that codec's measurement (Windows). Decoding under the preference alone is inconclusive (PARTIAL). macOS has no decoder telemetry without administrator rights, so the kit reports it as unverified and adds the IOKit observation of D-L32 (not proof); H.264 without any hardware decoder is FAIL, H.265 UNSUPPORTED |
| H.265 | decodes, or the H.264 guidance is shown (UNSUPPORTED is an accepted outcome, not a pass) |

## How each result state is decided (D-L46)

| State | Meaning | Examples |
|---|---|---|
| PASS | Measured, and within the target | Lock timing and surface count both measured, ≤ 100 ms and 0 surfaces |
| FAIL | Measured, and outside the target | A configuration that never streamed; a camera without a tile report; a minute without video |
| PARTIAL | Measured in part, or inconclusive | A planned configuration missing; an endurance run without its final record; hardware decoding without telemetry |
| NOT TESTED | No measurement | No sleep or lock monitoring; a lock timing without its surface count |
| BLOCKED | Could not run, or an observed interruption invalidates it | Sleep or a screen lock during the test |
| UNSUPPORTED | The computer cannot do it, as shown by its own decoder probe | H.265 without a hardware decoder |

## Apple M3 status (owner runs, 27 December 2026)

Quick and Full: every measured target met, including memory (362.8 MiB) and 4 × 1080p smoothness. One hour: no lost frames, stall or crash; mixed workload, PARTIAL. Hardware decoding: PARTIAL by design. Open: the cause of the H.265 stamp misses. Details: [M3 analysis](https://github.com/suraj-singh12/sentriface-live/blob/evidence/sl-a01b-prep/evidence/sl-a01b-prep/m3-owner-2026-12-27/README.md).

## Windows status (28 December 2026)

Physical Quick at `9793bd8` on an AMD Ryzen 5 5600H (Windows qualification agent): every tested target PASS; Full interrupted, so no Full result. Windows Complete kit at `80b5372` (corrected acceptance, D-L48 and D-L50) verified on hosted Windows and macOS (run 52237168123), preserved durably (private branch `temp/sentriface-live/preservation-80b5372`) and named in the READY handoff record `records/live-windows-ready.json` (private). Physical Windows Complete: NOT EXECUTED. Review: [SOP](SOP.md#reviewing-a-returned-windows-complete-or-mac-essential-zip-d-l48).

## Unattended run

`Run-Full-Qualification.cmd` (Windows Complete) or `.command` (Mac Essential) runs the stages in order and ends with one consolidated ZIP (D-L36); for Codex on the Windows PC see [CODEX-WINDOWS](../user-docs/qualification/CODEX-WINDOWS.md). Targets and verdict rules are unchanged.

## What remains physical-only after the preparation

1. Four 1080p cameras in the grid with hardware decoding (delivery, smoothness, latency) on the M3 and the Windows PC.
2. The M3 footprint at 4 × 1080p (virtual M1: 617–665 MiB).
3. macOS frame interval at 4 × 1080p on real hardware (virtual M1: median 60.2 ms, limit 60).
4. Windows worker memory over one hour and 24 hours on the physical PC.
5. Hardware decoding evidence on both machines; H.265 on Windows.
6. The cause of unreadable HEVC stamps on macOS hardware decoding (records now carry miss reasons and the decoded frame format).
7. Manual checks below.

Physical acceptance still required, without a schedule (the owner decides when):

| Requirement | Machine | Evidence that closes it |
|---|---|---|
| Windows Complete, all 8 stages | Owner's Windows PC | One verified ZIP, reviewed with D-L48 |
| 4 × 1080p25 with hardware decoding shown by GPU Video Decode counters | Windows PC | `hw-h264` PASS in the Full stage |
| H.265 decision on Windows (D7) | Windows PC | `hw-h265` PASS or UNSUPPORTED, H.265 rows per variant |
| Windows worker memory over one hour and 24 hours | Windows PC | `worker-growth` and `long-growth` PASS or FAIL |
| Intel integrated graphics reference (D17) | Not available (the owner's PC is AMD) | Owner decision |
| M3 one hour without other load, and 24 hours | M3 | Owner-run, optional; the existing hour is mixed workload |
| Cause of the H.265 stamp misses on Apple hardware decoding | M3 | Engineering diagnosis; does not block Windows |
| Manual checks (Win+L, sleep and resume, DPI, Snap, keyboard) | Windows PC, M3 | Owner checklist below |

## Manual checks (2 minutes, after the quick test)

Use **Open Live demonstration** in the kit:

- Windows: Win+L hides video; sleep and resume; DPI scaling at 125% and 150%; Snap layouts; keyboard only (Tab, Alt+1/2/4, F, Esc, Ctrl+L).
- macOS: Control-Command-Q hides video; sleep and wake; Stage Manager and full-screen spaces; keyboard only.

Record anything unexpected in a sentence when sending the results ZIP.

## For the engineering agent receiving results

1. Check the ZIP against its `.sha256` and `SHA256SUMS` inside.
2. Read `results.json` (`evaluation.checks`, `evaluation.capacity`, `computer.facts`, `revision`).
3. Accept reviewed results onto a new `evidence/sl-a01b` branch (append-only) and update [PROJECT_STATE](PROJECT_STATE.md) and #4. Owner results that were not reviewed are not evidence.

Developers can run the same profiles without the console: `node qualify/engine.mjs run --profile quick|full|hour|day`.
