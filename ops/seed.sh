#!/usr/bin/env bash
# Loads the catalogue (seed/static) and the public data (seed/out) into the production
# database, but only when they changed: the sha256 of all seed files, in load order, is
# kept in deploy_meta and compared first. Every seed file replaces its tables whole, so
# loading again is safe. Runs from the directory holding compose.prod.yaml and .env.prod
# (the repository, or /srv/tarifkern on the server).
#   ops/seed.sh
set -euo pipefail
cd "$(dirname "$0")/.."

compose() {
  local files=(--env-file .env.prod)
  [ -f .deployed ] && files+=(--env-file .deployed)
  docker compose -f compose.prod.yaml "${files[@]}" "$@"
}
psql() { compose exec -T -e PGOPTIONS=--client-min-messages=warning db psql -X -q -v ON_ERROR_STOP=1 -U tarifkern -d tarifkern "$@"; }

shopt -s nullglob
seeds=(seed/static/*.sql seed/out/*.sql)
[ "${#seeds[@]}" -gt 0 ] || { echo "seed: no seed files under seed/" >&2; exit 1; }
if command -v sha256sum >/dev/null; then
  digest=$(cat "${seeds[@]}" | sha256sum | cut -d' ' -f1)
else
  digest=$(cat "${seeds[@]}" | shasum -a 256 | cut -d' ' -f1)
fi

psql -c "CREATE TABLE IF NOT EXISTS deploy_meta (key text PRIMARY KEY, value text NOT NULL)"
loaded=$(psql -At -c "SELECT value FROM deploy_meta WHERE key = 'seed_digest'")
if [ "$loaded" = "$digest" ]; then
  echo "seed: unchanged (${digest:0:12}), nothing loaded"
  exit 0
fi

for f in "${seeds[@]}"; do
  echo "seed: loading $f"
  psql < "$f"
done
psql -c "REFRESH MATERIALIZED VIEW clause_lexicon"
psql -c "INSERT INTO deploy_meta (key, value) VALUES ('seed_digest', '$digest')
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
echo "seed: loaded ${#seeds[@]} files (${digest:0:12})"
