# Third-party notices

Engineering record, not legal clearance. Nothing is redistributed from this repository: dependencies are fetched by npm, Cargo or the lab fetcher on the developer's machine. Licensing decisions are deferred (SL-F01 R17).

## Application dependencies

| Component | Version | Licence (as published) | Notes |
|---|---|---|---|
| Electron | 45.8.2 | MIT | Bundles Chromium (BSD-style and many third-party licences in `LICENSES.chromium.html`), Node.js (MIT and bundled notices) and Chromium's FFmpeg (`libffmpeg`, LGPL-2.1+) |
| React, React DOM | 19.3.1 | MIT | |
| Mantine core, hooks | 9.3.0 | MIT | |
| Tabler icons for React | 3.44.0 | MIT | |
| retina | 0.4.21 | MIT or Apache-2.0 | RTSP client |
| tokio, futures, serde, serde_json, url, bytes, anyhow, libc, windows-sys | see `worker/Cargo.lock` | MIT and/or Apache-2.0 | |

## Development and test only (never shipped)

| Component | Version | Licence | Use |
|---|---|---|---|
| Vite, @vitejs/plugin-react | 8.4.6, 6.4.0 | MIT | Interface build |
| pidusage | 4.1.1 | MIT | Bench process sampling |
| FFmpeg (BtbN GPL builds; imageio-ffmpeg wheel on macOS) | 8.1.4 | GPL-3.0 (x264, x265 enabled) | Synthetic generator and FFmpeg-engine comparison only |
| MediaMTX | 1.23.0 | MIT | Synthetic RTSP server only |

## Owner assets

The SentriFace icon and the r4 design tokens are copied from SentriFace Edge (same owner) with provenance recorded in `app/renderer/src/design/`.

## Before any distribution (SL-A06)

Ship Electron's licence and `LICENSES.chromium.html` unchanged; provide LGPL corresponding source for Chromium's FFmpeg at the exact revision; review H.264 and H.265 patent obligations; generate Rust crate notices (for example with `cargo about`); never ship the test-only FFmpeg or MediaMTX.
