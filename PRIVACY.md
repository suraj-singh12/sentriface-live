# Privacy

SentriFace Live shows live video. It does not record video or audio, keep viewing history, take snapshots, identify people or send anything off the computer. It has no telemetry, analytics, crash upload or update check.

## What is stored

| File | Contents |
|---|---|
| `cameras.json` | Camera names, stream addresses (no passwords) and the chosen ingest engine |
| `workspace.json` | Layout, which camera is in which position, appearance, inactivity limit and painter |
| `chromium/` | Chromium's own scratch files. Holds no video. Deleted at every launch |

The data folder is `%LOCALAPPDATA%\SentriFace Live Prototype` on Windows, `~/Library/Application Support/SentriFace Live Prototype` on macOS and `~/.local/share/sentriface-live-prototype` on Linux. Delete it to remove everything.

## What is not stored

Video frames, audio, thumbnails, camera passwords, Edge data and logs of what was viewed. Decoded frames are released as soon as they are drawn, and the screen is cleared when SentriFace Live locks.

## Limits

Your operating system may still write memory to its page file or hibernation file, and other programs can capture the screen while SentriFace Live is unlocked. Lock the workstation when you leave it.
