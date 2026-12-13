#!/usr/bin/env bash
# PreToolUse(Edit|Write): refuse edits to quality gates unless a human opted in
# by launching Claude with ALLOW_GATE_EDIT=1. Exit 2 blocks the tool call.
set -euo pipefail

file=$(jq -r '.tool_input.file_path // empty')
[ -z "$file" ] && exit 0
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
rel="${file#"$root"/}"

case "$rel" in
  backend/deptrac.yaml|backend/phpstan.neon|backend/infection.json5|backend/phpunit.dist.xml|backend/.php-cs-fixer.dist.php|\
  frontend/biome.json|frontend/.dependency-cruiser.cjs|frontend/tsconfig.json|\
  .claude/settings.json|scripts/hooks/*|tests/gates/*)
    if [ "${ALLOW_GATE_EDIT:-0}" = "1" ]; then exit 0; fi
    echo "Blocked: $rel is a quality gate. Fix the code instead. If the gate itself is wrong, stop and tell the user (they can relaunch with ALLOW_GATE_EDIT=1)." >&2
    exit 2 ;;
esac
exit 0
