#!/usr/bin/env bash
# Stop: before Claude hands back, the fast gates must pass. Exit 2 sends the
# failure output back to Claude to fix.
set -uo pipefail

input=$(cat)
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0

root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
cd "$root" || exit 0

fail() { echo "$1" >&2; exit 2; }

changed=$( { git diff --name-only HEAD 2>/dev/null; git ls-files --others --exclude-standard; } | sort -u)
code_changed=$(printf '%s\n' "$changed" | grep -E '^(backend|frontend|rust-kernel|infra)/' || true)

# 1. Gate files may only change when a human opted in.
if [ "${ALLOW_GATE_EDIT:-0}" != "1" ]; then
  gates=$(printf '%s\n' "$changed" | grep -E '^(backend/(deptrac\.yaml|phpstan\.neon|infection\.json5|phpunit\.dist\.xml|\.php-cs-fixer\.dist\.php)|frontend/(biome\.json|\.dependency-cruiser\.cjs|tsconfig\.json)|\.claude/settings\.json|scripts/hooks/|tests/gates/)' || true)
  [ -n "$gates" ] && fail "Quality-gate files were modified without ALLOW_GATE_EDIT=1. Revert them:
$gates"
fi

[ -z "$code_changed" ] && exit 0

# 2. No new suppressions.
added=$( { git diff HEAD -U0 -- backend/src backend/tests frontend/src frontend/tests rust-kernel/src 2>/dev/null | grep '^+' | grep -v '^+++'
           git ls-files --others --exclude-standard -- backend/src backend/tests frontend/src frontend/tests rust-kernel/src | xargs -I{} cat {} 2>/dev/null; } || true)
if printf '%s\n' "$added" | grep -Eq '@phpstan-ignore|@ts-ignore|@ts-expect-error|biome-ignore|#\[allow\('; then
  fail "A suppression comment was added (@phpstan-ignore, @ts-ignore, biome-ignore or #[allow]). Remove it and fix the cause."
fi

# 3. Fast gates. Without Docker the PHP gates cannot run; say so rather than pass silently.
if ! docker info >/dev/null 2>&1; then
  echo "stop-verify: Docker is not running, gates were NOT checked. Run 'make verify' before trusting this change." >&2
  exit 0
fi
out=$(make --no-print-directory arch static test-fast 2>&1) || fail "Gates failed (make arch static test-fast):
$(printf '%s\n' "$out" | tail -60)"
exit 0
