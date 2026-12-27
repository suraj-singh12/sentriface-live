#!/usr/bin/env bash
# Engineering-container helper only. Not used on Windows, macOS or normal Linux
# desktops, and never by an installed build.
#
# Some CI or agent containers have no display server, a read-only /usr and
# can only run as root. This script starts a private Xvfb from a workspace
# sysroot (see README.md) and runs the given command with:
#   DISPLAY, LD_LIBRARY_PATH for the extracted GTK libraries, a writable HOME,
#   and SFL_ELECTRON_FLAGS=--no-sandbox because Chromium refuses to run as root
#   with its OS sandbox. Results gathered this way record that the Chromium OS
#   sandbox was disabled.
set -euo pipefail
SYSROOT="${SFL_SYSROOT:?set SFL_SYSROOT to the extracted sysroot}"
STATE="${SFL_CONTAINER_STATE:-$PWD/.container}"
mkdir -p "$STATE/home/run" "$STATE/xkb"
chmod 700 "$STATE/home/run"
export LD_LIBRARY_PATH="$SYSROOT/usr/lib64${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export HOME="$STATE/home" XDG_CONFIG_HOME="$STATE/home/.config" XDG_RUNTIME_DIR="$STATE/home/run" XDG_CACHE_HOME="$STATE/home/.cache"
export SFL_ELECTRON_FLAGS="${SFL_ELECTRON_FLAGS:---no-sandbox}"
export SFL_CONTAINER_NO_OS_SANDBOX=1
if [[ -z "${DISPLAY:-}" ]]; then
  display=":$(( 90 + RANDOM % 9 ))"
  SFL_SYSROOT="$SYSROOT" SFL_XKB_OUT="$STATE/xkb/" LD_PRELOAD="${SFL_XSHIM:?build xshim.so first}" \
    "$SYSROOT/usr/bin/Xvfb" "$display" -screen 0 "${SFL_SCREEN:-1920x1200x24}" -nolisten tcp -xkbdir "$SYSROOT/usr/share/X11/xkb" >"$STATE/xvfb.log" 2>&1 &
  xvfb=$!
  trap 'kill $xvfb 2>/dev/null || true' EXIT
  export DISPLAY="$display"
  for _ in $(seq 1 50); do [[ -e "/tmp/.X11-unix/X${display#:}" ]] || [[ -S "/tmp/.X11-unix/X${display#:}" ]] && break; sleep 0.1; done
  sleep 0.5
fi
"$@"
