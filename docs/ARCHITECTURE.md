# SentriFace Live architecture (prototype SL-A01a)

[Decisions](DECISIONS.md) · [Security model](SECURITY_MODEL.md) · [Edge integration (proposed)](EDGE_INTEGRATION.md) · [Mind map](MIND_MAP.md)

## System

```mermaid
flowchart LR
  subgraph Live[SentriFace Live · separate executables]
    direction LR
    W1[Camera worker\nRust · retina\none per camera] -->|framed access units\nstdout pipe| H[Electron main\nsupervisor · policy · bridge]
    W2[Camera worker N] --> H
    H -->|MessagePort per tile\ncredit-based| R[Sandboxed renderer\nReact · Mantine · r4 tokens]
    R -->|EncodedVideoChunk| D[WebCodecs VideoDecoder\nChromium media stack]
    D -->|VideoFrame, closed after paint| C[Canvas 2D tile]
    H --> S[(cameras.json\nworkspace.json)]
  end
  Cam[RTSP cameras\nuntrusted] -->|RTSP over TCP\nloopback only in this prototype| W1
  Cam --> W2
  Edge[SentriFace Edge] -. no connection in SL-A01a\nLive Link is proposed only .- H
```

| Part | Files | Responsibility |
|---|---|---|
| Camera worker | [worker/src/](../worker/src/) | Connect to one RTSP source, depacketise, frame access units onto stdout, report status. Never decodes, never writes files. Two engines: `retina` (in-process Rust RTSP) and `ffmpeg` (test-only FFmpeg CLI remuxing to MPEG-TS, demuxed by [ts.rs](../worker/src/ts.rs)) |
| Host | [app/main/main.cjs](../app/main/main.cjs) | Window, `app://live` protocol, session policy, bridge handlers, lock, shutdown |
| Camera session | [app/main/camera-session.cjs](../app/main/camera-session.cjs) | Spawn and supervise one worker, parse framing, forward with at most 24 frames in flight, drop to the next key frame beyond that, restart with 0.5 to 5 s backoff |
| Policy and validation | [policy.cjs](../app/main/policy.cjs), [validate.cjs](../app/main/validate.cjs) | Request, navigation, permission and asset rules; schema checks for every renderer input |
| Store | [store.cjs](../app/main/store.cjs) | Camera list and workspace only, atomic writes, mode 0600 |
| Preload | [app/preload/preload.cjs](../app/preload/preload.cjs) | Named operations only, ports handed to the page by same-window message |
| Renderer | [app/renderer/src/](../app/renderer/src/) | Interface, tiles, decode and paint, idle lock |
| Tile decoder | [tile-decoder.js](../app/renderer/src/media/tile-decoder.js) | Configure WebCodecs from the stream, bound the decode backlog to 12 frames, close every frame, measure in bench mode |
| Lab | [lab/](../lab/) | Test-only MediaMTX and generators on loopback |
| Bench | [bench/](../bench/) | Drives real windows over a private named pipe or Unix socket and records measurements |

## Data path for one frame

1. retina receives RTP over the RTSP TCP connection and assembles an access unit in Annex B form. The worker makes sure every key frame carries its parameter sets (retina re-inserts them only on frames it flags as random access points).
2. The worker frames it (`SL` · type · flags · length · timestamp · receive time · data). If its 4 MiB output queue would overflow, it drops frames until the next key frame.
3. The host parses the frame. If the camera is paused (locked), has no tile, or 24 frames are already in flight, the frame is dropped and the next forwarded frame must be a key frame.
4. The frame crosses the MessagePort to the renderer as a copied `Uint8Array`. The renderer acknowledges it.
5. If the decoder backlog exceeds 12 chunks (480 ms at 25 fps), the tile drops until the next key frame. Otherwise it decodes.
6. On output the frame is painted letterboxed into a canvas no larger than the tile (and never larger than the video), then closed.

## Lifecycle

| Event | Behaviour |
|---|---|
| Launch | Single instance. Chromium scratch profile swept. Start screen with the demonstration session |
| Session start | Workers start only for cameras in visible tiles. Saved layout and camera assignment restore |
| Layout change or full screen | Tiles that leave the screen close their decoder and port. Their worker keeps the connection but forwards nothing |
| Manual, idle, OS lock or suspend | Renderer hides video in the same task, unmounts tiles and clears canvases. Host stops forwarding first. Workers stop after 2 minutes locked |
| Unlock | Tiles remount and wait for the next key frame |
| Source failure | Tile shows reconnecting, then offline after three attempts. Backoff 0.5, 1, 2, 4, 5 s. A successful connection resets it |
| Unsupported codec | Tile shows guidance. Worker stopped. Try again restarts |
| Worker crash | Host restarts it with backoff |
| Renderer crash | Host stops forwarding, locks the session, reloads the page behind the lock screen |
| Shutdown | Workers get end of stdin and stop; anything left after 750 ms is killed. Host exits after at most 3 s |

## Runtime and dependency map

| Component | Version | Why this version |
|---|---|---|
| Electron | 45.8.2 (Chromium 156.0.8078.159, Node 24.24) | Latest stable on 26 Dec 2026; same line Edge's #240 pinned |
| React / React DOM | 19.3.1 | Current 19.x |
| Mantine core and hooks | 9.3.0 | Matches Edge exactly so the r4 design renders identically. 9.9.2 exists; upgrade together with Edge |
| Tabler icons | 3.44.0 | Matches Edge |
| Vite / plugin-react | 8.4.6 / 6.4.0 | Current |
| pidusage (dev only) | 4.1.1 | Bench process sampling |
| Rust | 1.88 or later (built here with 1.92) | retina 0.4.22 needs 1.96, so 0.4.21 is pinned |
| retina | 0.4.21 | Latest release that builds on stable runners. H.264, H.265, JPEG |
| tokio, serde, url, futures, bytes, anyhow, libc, windows-sys | see [Cargo.lock](../worker/Cargo.lock) | |
| FFmpeg (test only) | 8.1.4 BtbN GPL builds (Linux, Windows); imageio-ffmpeg 0.8.2 wheel (macOS) | Generator and FFmpeg-engine comparison only, never shipped |
| MediaMTX (test only) | 1.23.0 | Synthetic RTSP server only, never shipped |

## Repository structure

```
app/main        Electron main process (host, policy, sessions, bench control)
app/preload     Typed bridge
app/renderer    React interface, media pipeline, Edge design tokens (copied)
worker          Rust camera worker
lab             Synthetic camera lab (test only)
shared          Measurement stamp shared by lab and renderer
bench           Qualification harness, statistics, showcase capture
tests           Unit and end-to-end smoke tests
scripts         Helpers, GitHub bootstrap, Windows GPU telemetry
tools           Linux engineering-container helper (not for normal use)
docs            Engineering records; research/SL-F01 preserved
user-docs       Operator guide
```
