# SentriFace Live security model (prototype)

[Architecture](ARCHITECTURE.md) · [Security policy](../SECURITY.md) · [Privacy](../PRIVACY.md) · [SL-F01 threat model](research/SL-F01/SentriFace-Live-SL-F01-Feasibility-Report.md#9-security)

Status labels: **Implemented** (in code), **Measured** (verified by a test or bench run in this assignment), **Installed-build** (needs packaging and Windows qualification, SL-A06).

## Trust boundaries

```mermaid
flowchart TB
  subgraph User[One OS user session]
    subgraph Host[Electron main · trusted]
      P[Policy and validation]
      S[Camera sessions]
    end
    R[Renderer · sandboxed, no Node\nuntrusted for authorization]
    W[Camera workers · restricted\nhandle untrusted bytes]
  end
  C[Cameras · untrusted] --> W
  W -->|framed, size-checked| S
  R <-->|10 named operations\nvalidated again in main| P
  S -->|MessagePort| R
```

## Controls

| Area | Control | Status |
|---|---|---|
| Renderer | `sandbox`, `contextIsolation`, `webSecurity` on; Node integration, webviews, DevTools (unless `SFL_ALLOW_DEVTOOLS=1` in development) and spellcheck off | Implemented |
| Whole-computer load (qualification only) | Totals only: processor, available memory, pressure, swap or paging, GPU utilisation, free storage; on Windows a remote-session flag, display sizes and a yes/no for the Chrome Remote Desktop host process. No program names, window titles, browsing, screen contents or paths (D-L38) | Implemented, unit-tested |
| Power during long runs | Temporary no-sleep request only; the screen lock is never bypassed and no setting is changed (D-L39) | Implemented |
| macOS decoder observation | Hardware-only runs only: reads the IOKit registry with `ioreg` (no administrator rights, read-only) and keeps class names of user clients opened by Live's own pids, plus process names holding decoder clients. No pids of other processes, no registry values | Implemented, unit-tested |
| Content | CSP `default-src 'none'`, scripts and styles from `app://live` only, `connect-src 'none'`, no frames, objects or workers; `nosniff`, `no-store`, COOP same-origin | Implemented, unit-tested |
| Origin | Only `app://live/index.html` and its assets load. Encoded dots, separators and NUL in asset paths are refused | Implemented, unit-tested (regression for encoded traversal) |
| Navigation | `will-navigate`, `will-redirect`, frame navigation, popups and webviews refused | Implemented |
| Permissions | Everything denied except element full screen from the app origin. Camera and microphone permissions are denied (USB capture is SL-A04) | Implemented, unit-tested |
| Network from Chromium | No listening sockets. `host-resolver-rules MAP * ~NOTFOUND`, no proxy, background networking off, all requests other than `app://` cancelled | Implemented (mitigation). OS firewall rule: installed-build |
| Bridge | 11 named operations (`setFocus` added for the grid-substream strategy; validated against known camera ids). Sender must be the app's main frame on `app://live`. Every argument schema-checked; unknown keys refused; sizes capped | Implemented, unit-tested |
| Camera input | Parsed only in the worker. Worker frames are size-checked (8 MiB) and protocol violations kill the worker | Implemented, unit-tested |
| Worker destinations | IP literals only. Loopback by default, private ranges only with `--scope=private`. Host names refused, so no DNS | Implemented, unit-tested in Rust and Node |
| Worker restrictions | Linux: zero-byte file-size limit, no core dumps, fd limit, exit with host, no new privileges, not dumpable, 2 GiB address space. macOS: file-size, core and fd limits. Windows: job object with 512 MiB, two processes, kill on close, UI restrictions | Implemented. Linux restrictions measured (reported by every worker). Windows and macOS not executed |
| Secrets | Camera credentials travel only on the worker's stdin. Never in argv, environment, URLs or logs. URLs with embedded credentials are refused. The FFmpeg engine refuses credentials | Measured (smoke test inspects `/proc/<pid>/cmdline` and `environ` and host output) |
| Recording | No recording, snapshots, audio or history exist in the code. Only `cameras.json` and `workspace.json` are written | Measured (file inventory after every run) |
| Chromium residue | In-memory partition, HTTP cache off, shader disk cache off, scratch profile swept at every launch, crash reporter not started | Implemented. Small bookkeeping files remain until the next launch |
| Lock | Video hidden in the same task as the request; canvases removed; host stops forwarding before notifying the renderer; workers stop after 2 minutes | Measured (≤ 32.6 ms, zero canvases) |
| Inactivity | Only operator input resets the timer. Frames, status updates and timers never do | Measured (auto-locked at 6 s and at the default 5 minutes with four streams playing) |
| Renderer failure | Forwarding stops, session locks, page reloads behind the lock | Measured |
| Packaged launch | Refused. Inspection switches refused | Implemented |
| Chromium OS sandbox | Active on normal desktops. Disabled only in a root-only engineering container through an explicit flag that every result records | Implemented. Linux results in this assignment ran without it |

### Qualification kit (SL-A01b preparation)

| Area | Control | Status |
|---|---|---|
| Setup | No administrator rights; downloads only Node.js 24.24.0 (SHA-256 pinned), npm packages (package-lock integrity), Electron (installer checksums) and the lab's FFmpeg and MediaMTX (SHA-256 pinned); caches and Chromium profile data inside the kit folder. Quarantine and mark-of-the-web removed for the kit's own files only | Implemented; exercised on hosted macOS and Windows from a fresh extracted kit |
| Prebuilt worker | Verified against `kit/bin/<platform>/SHA256SUMS` before use and in the compatibility check; macOS binaries ad-hoc signed | Implemented |
| Console | Sandboxed page, context isolation, CSP, named operations only, sender checked, navigation and new windows refused, every non-file request cancelled, files opened only from `results/` | Implemented; console end-to-end test |
| Clean-up | Stops only processes whose command line is inside the kit folder and that are not the console, its children or its ancestors | Implemented; unit-tested recovery |
| Camera experiment | Separate non-persistent session; camera operations accepted only from the camera window; one video-only permission request per Start press within 15 s ([camera-gate.cjs](../qualify/console/camera-gate.cjs)); disarmed by Stop, Escape, lock, sleep, closing and quitting; arming refused while locked and never restored by unlocking; a start interrupted by any of these is invalidated and a stream that arrives late is stopped at once ([camera-controller.js](../qualify/console/camera-controller.js)); one start at a time; no microphone; no recorder, no pixel export, nothing logged | Implemented; 12 unit tests with mocked devices and host; end-to-end with Chromium's fake camera (lock and Escape during activation, slow camera stopped while opening, Start refused while locked, no restart on unlock, one camera on a double click). The race reproduced on `3dacaa1` |
| Results | Personal paths, user and host names, non-loopback addresses, MAC addresses, UUIDs and credentials removed before export; screenshots are synthetic test patterns; nothing uploaded | Implemented; unit-tested |
| Endurance override | `--idle-seconds` (up to 48 h) is passed only by the bench harness to unpackaged launches; the demonstration and normal launches keep the ordinary inactivity lock | Implemented |

## Defensible statements for this prototype

1. The renderer cannot reach the network, the filesystem, a shell or any channel other than the 10 named operations.
2. No camera byte is parsed in the host or the renderer process outside Chromium's media decoder; RTSP and RTP parsing happen only in a per-camera worker.
3. A worker failure affects only its own tile.
4. Credentials never appear in a command line, environment, URL or the host's output.
5. Locking removes every video canvas within the measured 33 ms and stops frame delivery to the renderer.
6. The application writes only its two configuration files, plus Chromium bookkeeping that holds no media.

## Limits

- Same-user malware, an administrator or a compromised OS can read the screen, process memory and configuration.
- The prototype has no authentication. The demonstration session is not access control.
- Loopback cameras only. LAN camera traffic and its firewall design (SL-F01 §8.3) are untested.
- Plain RTSP on a shared network can be observed by anyone on that network.
- Chromium's own decoder and GPU process remain exposed to malicious bitstreams; patch cadence matters.
- Renderer-crash detection took 25 to 41 s in the container. On a desktop this is expected to be much faster but is unverified.
