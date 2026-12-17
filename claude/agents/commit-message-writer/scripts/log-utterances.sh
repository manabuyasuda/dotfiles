#!/usr/bin/env bash
# Preserve the existing CLI for Claude Code, Codex and Cursor callers.
set -euo pipefail
exec python3 "$(dirname "$0")/log-utterances.py" "$@"
