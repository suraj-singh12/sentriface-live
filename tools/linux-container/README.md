# Linux engineering-container helper

Only for root-only, display-less containers such as the one SL-A01a ran in. Normal Linux desktops, CI runners, Windows and macOS do not need it.

The container had a read-only `/usr`, no display server and no GTK. The helper:

1. uses a workspace sysroot of Amazon Linux RPMs (GTK 3, Xvfb, xkeyboard-config, xkbcomp and their libraries) extracted with `rpm2archive`;
2. starts a private Xvfb with `xshim.c` preloaded, which redirects Xvfb's hard-coded `/usr/bin/xkbcomp` and `/var/lib/xkb/` to the sysroot and a writable folder;
3. runs the command with `SFL_ELECTRON_FLAGS=--no-sandbox` and `SFL_CONTAINER_NO_OS_SANDBOX=1`, because Chromium refuses to run as root with its OS sandbox. The application then skips `app.enableSandbox()` and every bench record shows that the OS sandbox was off.

```bash
clang -shared -fPIC -O2 -o .container/xshim.so tools/linux-container/xshim.c -ldl
export SFL_SYSROOT=/path/to/sysroot SFL_XSHIM=$PWD/.container/xshim.so
tools/linux-container/with-display.sh node tests/e2e/smoke.mjs
```

Results gathered this way are engineering evidence only.
