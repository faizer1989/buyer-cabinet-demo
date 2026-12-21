#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ -z "$(git rev-parse --show-prefix)" ] || { echo "Run at the repository root." >&2; exit 1; }
[ -x .githooks/pre-push ] || { echo "Review the pre-push hook and its executable bit." >&2; exit 1; }
current=$(git config --get core.hooksPath || true)
if [ -n "$current" ] && [ "$current" != .githooks ]; then
  echo "Preserve the existing hooks path. Integrate the guard manually." >&2
  exit 1
fi
if [ -z "$current" ]; then
  for hook in "$(git rev-parse --git-path hooks)"/*; do
    case "$hook" in *.sample) continue ;; esac
    if [ -f "$hook" ] && [ -x "$hook" ]; then echo "Preserve existing Git hooks." >&2; exit 1; fi
  done
  git config --local core.hooksPath .githooks
fi
[ "$(git config --get core.hooksPath)" = .githooks ]
echo "Pre-push guard active for the remote default branch."
