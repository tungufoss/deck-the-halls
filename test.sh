#!/usr/bin/env bash
# Run from any directory (including Git Bash on Windows).
set -euo pipefail
cd "$(dirname "$0")"
export PYTHONPATH="$PWD/src${PYTHONPATH:+:$PYTHONPATH}"
exec "${PYTHON:-python}" -m deck_the_halls.batch "$@"
