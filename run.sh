#!/usr/bin/env bash
# SentriFace Live prototype launcher for macOS and Linux.
#   ./run.sh setup       install pinned JS dependencies and build the worker
#   ./run.sh dev         start the synthetic lab and the application
#   ./run.sh test        unit tests (Node and Rust) and the end-to-end smoke test
#   ./run.sh benchmark   the measured qualification matrix (see docs/TESTING.md)
#   ./run.sh lab         only the synthetic camera lab
# Everything stays inside this checkout. Nothing is installed globally.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$PWD"
cmd="${1:-dev}"; shift || true

export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$ROOT/worker/target}"
export SFL_WORKER="${SFL_WORKER:-$CARGO_TARGET_DIR/release/sentriface-live-camera}"

# Engineering containers without a display or unprivileged sandbox opt in explicitly.
if [[ -f "$ROOT/.container-env" ]]; then
  # shellcheck disable=SC1091
  source "$ROOT/.container-env"
fi

need() { command -v "$1" >/dev/null 2>&1 || { echo "SentriFace Live needs $1 ($2)." >&2; exit 2; }; }

setup() {
  need node "Node.js 22.12 or later"
  need cargo "Rust 1.88 or later (https://rustup.rs)"
  [[ -d node_modules/electron ]] || npm ci --no-audit --no-fund
  # Electron 45 fetches its runtime lazily; fetch it now (checksum-verified, skipped if present).
  node node_modules/electron/install.js
  build
  node lab/lab.mjs fetch >/dev/null
}

build() {
  (cd worker && cargo build --release --locked)
  npx vite build --config vite.config.mjs --logLevel warn
}

ffmpeg_path() { node -e 'import("./lab/labctl.mjs").then(m=>m.resolveRuntime()).then(r=>process.stdout.write(r.ffmpeg))'; }

case "$cmd" in
  setup) setup ;;
  build) build ;;
  lab) exec node lab/lab.mjs start "$@" ;;
  dev)
    [[ -x "$SFL_WORKER" && -d dist/renderer ]] || setup
    port="${SFL_LAB_PORT:-8554}"
    node lab/lab.mjs start --cams 4 --port "$port" "$@" &
    lab=$!
    trap 'kill $lab 2>/dev/null; wait $lab 2>/dev/null || true' EXIT
    export SFL_FFMPEG_ENGINE="$(ffmpeg_path)"
    sleep 4
    npx electron ${SFL_ELECTRON_FLAGS:-} . --lab-port="$port"
    ;;
  test)
    [[ -x "$SFL_WORKER" && -d dist/renderer ]] || setup
    (cd worker && cargo test --release --locked)
    node --test tests/unit/*.test.cjs tests/unit/*.test.mjs
    node tests/e2e/smoke.mjs
    ;;
  benchmark) exec node bench/run.mjs "$@" ;;
  *) echo "Usage: ./run.sh setup|build|dev|test|benchmark|lab" >&2; exit 2 ;;
esac
