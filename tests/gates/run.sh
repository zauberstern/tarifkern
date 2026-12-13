#!/usr/bin/env bash
# Proves each gate fails when it should. A gate that cannot fail is not a gate.
set -uo pipefail
cd "$(dirname "$0")/../.."
root=$(pwd)
failures=0
pass() { echo "  ok    $1"; }
bad()  { echo "  FAIL  $1"; failures=$((failures + 1)); }
# expect <description> <expected exit: zero|nonzero> <command...>
expect() {
  local what=$1 want=$2; shift 2
  "$@" >/dev/null 2>&1; local rc=$?
  if { [ "$want" = zero ] && [ $rc -eq 0 ]; } || { [ "$want" = nonzero ] && [ $rc -ne 0 ]; }; then pass "$what"; else bad "$what (exit $rc)"; fi
}

planted=()
cleanup() { for f in "${planted[@]:-}"; do [ -n "$f" ] && rm -f "$f"; done; }
trap cleanup EXIT
plant() { planted+=("$1"); mkdir -p "$(dirname "$1")"; cat > "$1"; }

DEPTRAC="docker compose exec -T app vendor/bin/deptrac analyse --fail-on-uncovered --no-progress --no-cache"

echo "Deptrac"
expect "clean tree passes" zero $DEPTRAC
plant backend/src/Domain/Shared/GatePlantPdo.php <<'PHP'
<?php
declare(strict_types=1);
namespace App\Domain\Shared;
final class GatePlantPdo { public function __construct(public \PDO $pdo) {} }
PHP
expect "Domain importing PDO is rejected" nonzero $DEPTRAC
rm -f backend/src/Domain/Shared/GatePlantPdo.php
plant backend/src/Domain/Shared/GatePlantSymfony.php <<'PHP'
<?php
declare(strict_types=1);
namespace App\Domain\Shared;
final class GatePlantSymfony { public function __construct(public \Symfony\Component\HttpFoundation\Request $r) {} }
PHP
expect "Domain importing Symfony is rejected" nonzero $DEPTRAC
rm -f backend/src/Domain/Shared/GatePlantSymfony.php
plant backend/src/Application/Health/GatePlantInfra.php <<'PHP'
<?php
declare(strict_types=1);
namespace App\Application\Health;
final class GatePlantInfra { public function __construct(public \App\Infrastructure\Clock\SystemClock $c) {} }
PHP
expect "Application importing Infrastructure is rejected" nonzero $DEPTRAC
rm -f backend/src/Application/Health/GatePlantInfra.php
plant backend/src/Domain/Shared/GatePlantUnknownVendor.php <<'PHP'
<?php
declare(strict_types=1);
namespace App\Domain\Shared;
final class GatePlantUnknownVendor { public function __construct(public \Composer\Autoload\ClassLoader $l) {} }
PHP
expect "a vendor class outside every layer is rejected (uncovered)" nonzero $DEPTRAC
rm -f backend/src/Domain/Shared/GatePlantUnknownVendor.php

echo "dependency-cruiser"
expect "clean tree passes" zero sh -c 'cd frontend && pnpm run -s arch'
plant frontend/src/ui/GatePlant.ts <<'TS'
import { fetchHealth } from "../transport/health";
export const leak = fetchHealth;
TS
expect "ui importing transport is rejected" nonzero sh -c 'cd frontend && pnpm run -s arch'
rm -f frontend/src/ui/GatePlant.ts

echo "Biome"
plant frontend/src/ui/GatePlantHtml.tsx <<'TSX'
export function GatePlantHtml({ html }: { html: string }) {
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
TSX
expect "dangerouslySetInnerHTML is rejected" nonzero sh -c 'cd frontend && pnpm exec biome check src/ui/GatePlantHtml.tsx'
rm -f frontend/src/ui/GatePlantHtml.tsx

echo "Edit lock hook"
hook() { printf '{"tool_input":{"file_path":"%s"}}' "$root/$1" | CLAUDE_PROJECT_DIR="$root" ALLOW_GATE_EDIT="${2:-0}" scripts/hooks/pre-edit-gatelock.sh; }
expect "ordinary source file is allowed" zero hook backend/src/Domain/Shared/Cents.php
for f in backend/deptrac.yaml backend/phpstan.neon frontend/biome.json .claude/settings.json scripts/hooks/stop-verify.sh tests/gates/run.sh; do
  expect "$f is locked" nonzero hook "$f"
done
expect "human override unlocks" zero hook backend/deptrac.yaml 1

echo "Stop hook"
stop() { printf '%s' "$1" | CLAUDE_PROJECT_DIR="$root" scripts/hooks/stop-verify.sh; }
expect "re-entry (stop_hook_active) exits at once" zero stop '{"stop_hook_active":true}'
plant backend/src/Domain/Shared/GatePlantIgnore.php <<'PHP'
<?php
declare(strict_types=1);
namespace App\Domain\Shared;
final class GatePlantIgnore { public function f(): int { /** @phpstan-ignore return.type */ return 1; } }
PHP
expect "a new @phpstan-ignore is rejected" nonzero stop '{"stop_hook_active":false}'
rm -f backend/src/Domain/Shared/GatePlantIgnore.php

echo
if [ $failures -eq 0 ]; then echo "gates: all self-tests passed"; else echo "gates: $failures self-test(s) FAILED"; exit 1; fi
