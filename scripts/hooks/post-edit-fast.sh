#!/usr/bin/env bash
# PostToolUse(Edit|Write): fast per-file hygiene only. Full analysis runs at Stop.
set -uo pipefail

file=$(jq -r '.tool_input.file_path // empty')
[ -f "$file" ] || exit 0
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"

case "$file" in
  *.php)
    out=$(php -l "$file" 2>&1) || { echo "$out" >&2; exit 2; } ;;
  "$root"/frontend/*.ts|"$root"/frontend/*.tsx|"$root"/frontend/*.css|"$root"/frontend/*.json)
    [ -x "$root/frontend/node_modules/.bin/biome" ] || exit 0
    out=$(cd "$root/frontend" && node_modules/.bin/biome check --write "$file" 2>&1) || { echo "$out" >&2; exit 2; } ;;
  *.rs)
    out=$(rustfmt --edition 2024 "$file" 2>&1) || { echo "$out" >&2; exit 2; } ;;
esac
exit 0
