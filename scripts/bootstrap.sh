#!/usr/bin/env bash
# One-time setup on a fresh clone. Safe to re-run.
set -euo pipefail
cd "$(dirname "$0")/.."

need() { command -v "$1" >/dev/null || { echo "Missing: $1 ($2)"; exit 1; }; }
need docker "Docker Desktop"; need pnpm "npm i -g pnpm"; need cargo "rustup.rs"; need uv "brew install uv"; need jq "brew install jq"
command -v wasm-pack >/dev/null || cargo install wasm-pack --version 0.15.1 --locked
rustup target add wasm32-unknown-unknown >/dev/null

echo "== dependencies"
(cd frontend && pnpm install --frozen-lockfile && pnpm exec playwright install chromium)
(cd rust-kernel && wasm-pack build --release --target web --out-dir pkg --no-pack)
(cd frontend && pnpm exec vite build)
docker compose build
# The workers run bin/console from the mounted backend/, so vendor/ must exist before they start.
docker compose run --rm --no-deps -T app composer install --no-interaction
docker compose up -d --wait || { docker compose ps -a; docker compose logs --tail 60 worker outbox app; exit 1; }

echo "== Claude Code plugins (project scope; declared in .claude/settings.json)"
if command -v claude >/dev/null; then
  claude plugin marketplace add DietrichGebert/ponytail || true
  claude plugin marketplace add Leonxlnx/taste-skill || true
  for p in php-lsp typescript-lsp rust-analyzer-lsp context7 playwright mattpocock-skills; do
    claude plugin install "$p@claude-plugins-official" --scope project || echo "  could not install $p"
  done
  claude plugin install ponytail@ponytail --scope project || echo "  could not install ponytail"
  claude plugin install taste-skill@taste-skill --scope project || echo "  could not install taste-skill"
  echo "Language servers needed on PATH: intelephense, typescript-language-server, rust-analyzer."
  echo "Then, once, inside claude: /setup-matt-pocock-skills  (choose local markdown tickets in docs/tickets/)"
fi
echo "bootstrap done. Next: make verify"
