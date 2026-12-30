#!/usr/bin/env bash
# Build ships-of-the-line-game.zip for itch.io, with index.html at the top level. Only committed files go in.
set -euo pipefail
cd "$(dirname "$0")"
# "--porcelain" prints one line per changed or new file, and nothing when everything is committed.
if [ -n "$(git status --porcelain -- game LICENSE)" ]; then
  echo "Commit or remove these first:" >&2
  git status --short -- game LICENSE >&2
  exit 1
fi
git archive --format=zip --output=ships-of-the-line-game.zip --add-file=LICENSE HEAD:game
echo "Built ships-of-the-line-game.zip"
