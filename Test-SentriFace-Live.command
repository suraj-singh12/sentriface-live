#!/bin/bash
# SentriFace Live qualification kit for macOS. Double-click in Finder.
# The first time, macOS may refuse to open a downloaded script: right-click
# (or Control-click) this file, choose Open, then Open again.
cd "$(dirname "$0")" && exec /bin/bash ./scripts/kit/bootstrap.sh test
