# Developing SentriFace Live

[Testing](TESTING.md) · [Architecture](ARCHITECTURE.md) · [Operating procedure](SOP.md)

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22.12 or later (24 used) | npm comes with it |
| Rust | 1.88 or later | `rustup` from rustup.rs. Builds the camera worker |
| Git | any recent | |
| Windows | Windows 10 or 11 x64, PowerShell 5.1 or 7 | |
| macOS | 13 or later, Apple Silicon | `unzip` and `tar` are built in |
| Linux | x86-64 desktop with X11 or Wayland | `unzip`, `tar` |

Nothing is installed globally. JavaScript packages go to `node_modules/`, the worker to `worker/target/`, and the test-only FFmpeg and MediaMTX to `.lab-runtime/` after SHA-256 verification against [lab/runtime.json](../lab/runtime.json).

## Commands

| Task | macOS and Linux | Windows PowerShell |
|---|---|---|
| Install and build | `./run.sh setup` | `.\run.ps1 setup` |
| Run with four synthetic cameras | `./run.sh dev` | `.\run.ps1 dev` |
| Tests | `./run.sh test` | `.\run.ps1 test` |
| Measurements | `./run.sh benchmark --suite smoke` | `.\run.ps1 benchmark --suite smoke` |
| Lab only | `./run.sh lab --cams 2 --preset 1080p25` | `.\run.ps1 lab --cams 2 --preset 1080p25` |
| Rebuild after edits | `./run.sh build` | `.\run.ps1 build` |

`dev` starts the lab on `127.0.0.1:8554` (set `SFL_LAB_PORT` to change it) and opens the window. Choose **Start demonstration session**. Close the window or press Ctrl-C to stop; the lab stops with it.

Useful launch options (after `npx electron .`): `--data-dir=PATH`, `--lab-port=N`, `--idle-seconds=N` (testing only, 1 s to 48 h), `--decoder-preference=prefer-hardware|no-preference|prefer-software`, `--scope=private` (allows private-range camera addresses for hardware trials), `--window=WxH`.

## Where to change what

| Change | Start here | Keep |
|---|---|---|
| Interface | `app/renderer/src/` | Edge r4 tokens in `design/` unchanged; video area dominant |
| Bridge operation | `app/preload/preload.cjs` and `registerBridge` in `app/main/main.cjs` | Validate in `validate.cjs`; add a unit test |
| Camera handling | `app/main/camera-session.cjs` | Bounded queues, drop to key frame, no secrets in argv |
| Ingest | `worker/src/` | Never decode or write files in the worker |
| Measurements | `bench/` | Lab costs separate from Live costs |

Generated output (`dist/`, `worker/target/`) is never committed.

## Engineering environment used for SL-A01a

| Item | Value |
|---|---|
| OS | Amazon Linux 2023 container, kernel 6.1, x86-64 |
| CPU and memory | Intel Xeon Platinum 8488C, 8 vCPU, 30 GiB |
| GPU | None. Chromium: `video_decode: disabled_software`, `webgl: disabled_off` |
| Display | Private Xvfb from a workspace sysroot ([tools/linux-container](../tools/linux-container/README.md)) |
| Chromium OS sandbox | Disabled (container runs as root only; explicit `SFL_CONTAINER_NO_OS_SANDBOX=1`) |
| Toolchain | Node 24.24.0, npm 11.4.2, Rust 1.92.0 |
| Network | Package registries and GitHub release downloads only |
| GitHub | Read access to Edge. Repository creation for `sentriface-live` refused (HTTP 403); the owner then created it (public). Branch pushes, issues, PRs and Actions work through the REST API |
| Hosted runners | `windows-latest` (Windows Server 2025 build 26100, AMD EPYC 7763, 4 vCPU, 16 GiB, Hyper-V video adapter, no GPU), `macos-15` (Apple M1 virtual, 3 vCPU, 7 GiB, Metal), `ubuntu-24.04` (AMD EPYC 7763, 4 vCPU, 16 GiB, no GPU). Free for public repositories |
| Limits | One command may run at most 30 minutes; background processes do not survive between commands |

## Qualification kit (SL-A01b preparation)

- Headless: `node qualify/engine.mjs check | run --profile quick|full|hour|day | list | cleanup | demo` (add `--json` for machine-readable events). Results go to `results/` (git-ignored); set `SFL_RESULTS_DIR` to use another folder.
- Console: `npx electron qualify/console/main.cjs` (set `SFL_NODE` to the Node binary the engine should use).
- Build a kit ZIP: `node scripts/kit/build-kit.mjs --platform darwin-arm64|win32-x64 --bin DIR_WITH_WORKER_AND_PROBE --out downloads`. CI builds the binaries in the `campaign` job.
- Tests: `node --test tests/unit/qualify.test.mjs`; console end to end: `npx electron tests/e2e/console-harness.cjs OUT tour` (or `cancel`).
