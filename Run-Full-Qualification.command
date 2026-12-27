#!/bin/bash
# SentriFace Live: run all qualification tests for this Mac (Mac Essential, about
# 20 minutes) and make one results ZIP. Double-click in Finder, read the plan,
# press Return. The first time, right-click this file, choose Open, then Open again.
#   ./Run-Full-Qualification.command --yes      start without the prompt
#   ./Run-Full-Qualification.command --status   show progress    --stop   stop safely
cd "$(dirname "$0")" && exec /bin/bash ./scripts/kit/bootstrap.sh full "$@"
