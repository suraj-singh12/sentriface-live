# <img src="app/renderer/public/sentriface-icon-64.png" width="32" height="32" align="absmiddle" alt=""> SentriFace Live

Live camera viewing on the same computer as SentriFace Edge. Fully local. Nothing is recorded.

> **Engineering prototype (SL-A01a).** Synthetic test cameras only. Not packaged, not signed, not released, not qualified on physical hardware. Accounts will come from SentriFace Edge in a later milestone; this build uses a clearly labelled demonstration session.

[Project state](docs/PROJECT_STATE.md) · [Handoff](docs/HANDOFF.md) · [Architecture](docs/ARCHITECTURE.md) · [Performance](docs/PERFORMANCE.md) · [Operator guide](user-docs/README.md) · [Contributor rules](AGENTS.md)

## What works today

- One, two or four camera layouts, and any camera full screen.
- Moving synthetic 720p and 1080p H.264 feeds over real RTSP (TCP), decoded with WebCodecs.
- Connecting, live, reconnecting, offline and unsupported-stream states, with automatic recovery.
- Manual lock, inactivity lock and OS lock or sleep hide the video at once.
- Administrators manage the camera list. The layout and cameras restore when the session starts.
- Light and dark appearance using SentriFace Edge's design system.

Measured on a Linux engineering container (no GPU): 4 × 1080p at 25 fps with no dropped frames, 80 ms source-to-render latency at p95, lock in under 33 ms, recovery within 2 s after a camera returns. Windows, macOS and hardware decoding are still to be measured. Details: [PERFORMANCE](docs/PERFORMANCE.md).

## Try it

```bash
./run.sh setup     # Node 22.12+ and Rust 1.88+ required; everything stays in this folder
./run.sh dev       # four synthetic cameras and the application
./run.sh test
```

Windows: `.\run.ps1 setup`, `.\run.ps1 dev`, `.\run.ps1 test`. More in [DEVELOPMENT](docs/DEVELOPMENT.md).

## How it is built

```mermaid
flowchart LR
  Cam[RTSP camera] -->|TCP| W[Camera worker\nRust · one per camera]
  W -->|encoded frames| H[Electron main]
  H -->|MessagePort| R[Sandboxed renderer\nReact · Mantine]
  R --> D[WebCodecs] --> C[Canvas tile]
```

Camera bytes are handled only by a restricted worker process for each camera. The window is sandboxed, has no Node.js access and talks to the host through ten named, validated operations.

## Approved requirements

Separate application and repository · same computer as SentriFace Edge · Windows 11 x64 production, macOS Apple Silicon development and secondary validation, Linux for engineering · fully local, no cloud, telemetry, subscriptions or paid infrastructure · 1, 2 and 4 simultaneous feeds · flexible grid and individual full screen · smooth video over maximum resolution · local IP cameras, RTSP, ONVIF, USB and capture devices as eventual inputs · configured cameras restore after authorized sign-in · administrators alone configure cameras · viewing only, no recording, audio, viewing history or camera control · automatic and manual locking hide video immediately · future authentication reuses Edge account authority · future profile interaction is read-only summaries and opening the full profile in Edge · viewing continues temporarily if Edge becomes unavailable, subject to valid authorization · licensing deferred.

Facial identification, biometric processing and recognition overlays are out of scope.

## Status and next step

See [PROJECT_STATE](docs/PROJECT_STATE.md). Next: create the private GitHub repository from the delivered bundle, run the hosted Windows and macOS qualification once, then SL-A01b on a physical Windows 11 PC and the Apple M3 ([procedure](docs/HARDWARE_QUALIFICATION.md)).

## Licence

Licensing is deferred. All rights reserved by the owner. Third-party components: [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md).
