#!/usr/bin/env bash
# SentriFace Live qualification kit setup and launch for macOS (and Linux).
#   scripts/kit/bootstrap.sh test     set up if needed, then open the qualification console
#   scripts/kit/bootstrap.sh start    set up if needed, then open the Live demonstration
#   scripts/kit/bootstrap.sh setup    set up only
#   scripts/kit/bootstrap.sh full [--yes|--status|--stop]   set up if needed, then run all qualification tests
# No administrator rights, no Homebrew, nothing installed outside this folder.
# Every download is pinned and checked against its published SHA-256.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
ACTION="${1:-test}"
shift || true
KIT="$ROOT/.kit"
mkdir -p "$KIT/dl" "$KIT/cache"
# Caches stay in this folder too.
export npm_config_cache="$KIT/cache/npm" ELECTRON_CACHE="$KIT/cache/electron" electron_config_cache="$KIT/cache/electron"
export npm_config_update_notifier=false npm_config_fund=false npm_config_audit=false

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
fail() {
  printf '\n\033[31m%s\033[0m\n' "$*" >&2
  if [[ -t 0 ]]; then printf 'Press Return to close this window.'; read -r _ || true; fi
  exit 1
}

# Only one setup at a time. A lock left by a closed window is taken over.
# The lock names the process and its start time, so a process that got the same id after a
# restart is not mistaken for a setup still running.
LOCKF="$KIT/setup.lock"
started() { ps -o lstart= -p "$1" 2>/dev/null | tr -s ' '; }
if [[ -f "$LOCKF" ]]; then
  read -r lpid lstart < "$LOCKF" || true
  if [[ -n "${lpid:-}" ]] && kill -0 "$lpid" 2>/dev/null && { [[ -z "${lstart:-}" ]] || [[ "$(started "$lpid")" == "$lstart" ]]; }; then fail "The kit is already being set up in another window."; fi
fi
rm -rf "$LOCKF"
echo "$$ $(started $$)" > "$LOCKF"
trap 'rm -f "$LOCKF"' EXIT

# macOS marks downloaded files as quarantined. Clear the mark for this folder only.
if [[ "$(uname)" == Darwin ]]; then xattr -dr com.apple.quarantine "$ROOT" 2>/dev/null || true; fi

NODE_VERSION=24.24.0
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) PLAT=darwin-arm64; NODE_SUM=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14 ;;
  Darwin-x86_64) PLAT=darwin-x64; NODE_SUM=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272 ;;
  Linux-x86_64) PLAT=linux-x64; NODE_SUM=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937 ;;
  *) fail "This computer ($(uname -s) $(uname -m)) is not supported by the kit." ;;
esac

sha256() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}'; else sha256sum "$1" | awk '{print $1}'; fi; }
node_ok() { "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)' >/dev/null 2>&1; }

# 1. Node.js: the kit's own pinned copy (a suitable system copy only if SFL_USE_SYSTEM_NODE=1).
NODE_BIN=""
if [[ -x "$KIT/node/bin/node" ]] && node_ok "$KIT/node/bin/node"; then
  NODE_BIN="$KIT/node/bin/node"
elif [[ "${SFL_USE_SYSTEM_NODE:-0}" == 1 ]] && command -v node >/dev/null 2>&1 && node_ok "$(command -v node)"; then
  NODE_BIN="$(command -v node)"
else
  say "Step 1 of 4 · Downloading Node.js $NODE_VERSION for this kit (about 50 MB, once)"
  tgz="$KIT/dl/node-v$NODE_VERSION-$PLAT.tar.gz"
  if [[ ! -f "$tgz" ]] || [[ "$(sha256 "$tgz")" != "$NODE_SUM" ]]; then
    curl -fL --retry 3 --progress-bar -o "$tgz.part" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-$PLAT.tar.gz" \
      || fail "The Node.js download failed. Check the internet connection and start the kit again."
    [[ "$(sha256 "$tgz.part")" == "$NODE_SUM" ]] || { rm -f "$tgz.part"; fail "The Node.js download did not match its published checksum, so it was deleted. Start the kit again."; }
    mv "$tgz.part" "$tgz"
  fi
  rm -rf "$KIT/node" "$KIT/node.tmp"
  mkdir -p "$KIT/node.tmp"
  tar -xzf "$tgz" -C "$KIT/node.tmp" --strip-components 1
  mv "$KIT/node.tmp" "$KIT/node"
  NODE_BIN="$KIT/node/bin/node"
fi
export PATH="$(dirname "$NODE_BIN"):$PATH"
export SFL_NODE="$NODE_BIN"

# 2. JavaScript components (pinned by package-lock.json) and the Electron runtime.
LOCK_HASH="$(sha256 package-lock.json)"
if [[ ! -d node_modules/electron || "$(cat "$KIT/npm.lock" 2>/dev/null)" != "$LOCK_HASH" ]]; then
  say "Step 2 of 4 · Installing SentriFace Live's pinned components into this folder (about 450 MB, once)"
  npm ci --no-audit --no-fund --loglevel=error || fail "Installing the components failed. Check the internet connection and start the kit again."
  echo "$LOCK_HASH" > "$KIT/npm.lock"
fi
"$NODE_BIN" node_modules/electron/install.js || fail "The Electron runtime could not be downloaded or verified. Start the kit again."

# 3. Camera worker: the kit's prebuilt copy (checksum-verified), or one built from source.
KIT_BIN="$ROOT/kit/bin/$PLAT"
if [[ -x "$KIT_BIN/sentriface-live-camera" ]]; then
  ( cd "$KIT_BIN" && while read -r sum file; do [[ "$(sha256 "$file")" == "$sum" ]] || exit 1; done < SHA256SUMS ) \
    || fail "The camera worker in this kit is damaged (checksum mismatch). Download the kit again."
  export SFL_WORKER="$KIT_BIN/sentriface-live-camera"
elif [[ -x worker/target/release/sentriface-live-camera && -x worker/target/release/sentriface-live-probe ]]; then
  export SFL_WORKER="$ROOT/worker/target/release/sentriface-live-camera"
elif command -v cargo >/dev/null 2>&1; then
  say "Building the camera worker from source with Rust"
  (cd worker && cargo build --release --locked) || fail "Building the camera worker failed."
  export SFL_WORKER="$ROOT/worker/target/release/sentriface-live-camera"
else
  fail "This kit has no camera worker for $PLAT and Rust is not installed. Download the kit made for this computer."
fi

# 4. Interface build and the test-only synthetic camera laboratory (FFmpeg, MediaMTX).
if [[ ! -f dist/renderer/index.html ]]; then
  say "Step 3 of 4 · Preparing the interface"
  "$NODE_BIN" node_modules/vite/bin/vite.js build --config vite.config.mjs --logLevel warn || fail "Preparing the interface failed."
fi
if [[ ! -d .lab-runtime/ffmpeg || ! -d .lab-runtime/mediamtx ]]; then say "Step 4 of 4 · Downloading the test-only camera laboratory (about 120 MB, once)"; fi
"$NODE_BIN" lab/lab.mjs fetch >/dev/null || fail "The camera laboratory could not be downloaded or verified. Check the internet connection and start the kit again."

ELECTRON="$("$NODE_BIN" -e 'process.stdout.write(require("electron"))')"
rm -f "$LOCKF"
trap - EXIT
case "$ACTION" in
  setup) say "Setup complete." ;;
  test) say "Opening the SentriFace Live qualification console. You can minimise this window."; exec "$ELECTRON" ${SFL_ELECTRON_FLAGS:-} qualify/console/main.cjs ;;
  start) say "Opening SentriFace Live with four synthetic cameras. Close its window to finish."; exec "$NODE_BIN" qualify/engine.mjs demo ;;
  full) exec "$NODE_BIN" qualify/engine.mjs campaign --preset auto "$@" ;;
  *) fail "Unknown action $ACTION" ;;
esac
