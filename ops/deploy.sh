#!/usr/bin/env bash
# Deploys one image and proves it live; on any failure the previous image comes back.
# Run on the server in /srv/tarifkern (or in the repository for a local run):
#   ops/deploy.sh ghcr.io/zauberstern/tarifkern@sha256:<digest>
#
# .deployed holds IMAGE=<ref> of the image that is serving; compose reads it after
# .env.prod. Steps: remember the serving ref, write the new one, start the stack and
# wait until every container is healthy (180 s), seed if the seed files changed, run the
# smoke test over HTTPS. If any step fails (a pull that fails, containers that never
# become healthy, a seed error, a red smoke test), the previous ref is written back,
# the stack is started on it again, and the script exits 1.
set -euo pipefail
cd "$(dirname "$0")/.."

new=${1:?usage: ops/deploy.sh <image-ref>}

compose() { docker compose -f compose.prod.yaml --env-file .env.prod --env-file .deployed "$@"; }

public_host=${PUBLIC_HOST:-$(sed -n 's/^PUBLIC_HOST=//p' .env.prod)}
[ -n "$public_host" ] || { echo "deploy: PUBLIC_HOST is not set in .env.prod" >&2; exit 1; }

# The serving image: from the last deploy, else from the running app container (a stack
# started by hand), else none (the first deploy has nothing to fall back to).
previous=$(sed -n 's/^IMAGE=//p' .deployed 2>/dev/null || true)
if [ -z "$previous" ]; then
  running=$(docker compose -f compose.prod.yaml --env-file .env.prod ps -q app 2>/dev/null | head -n 1)
  [ -z "$running" ] || previous=$(docker inspect --format '{{.Config.Image}}' "$running")
fi
echo "deploy: serving ${previous:-nothing}; deploying $new"

echo "IMAGE=$new" > .deployed
if compose up -d --wait --wait-timeout 180 && ops/seed.sh && ops/smoke.sh "https://$public_host"; then
  echo "deploy: $new is live"
  exit 0
fi

echo "deploy: $new failed; rolling back to ${previous:-nothing}" >&2
if [ -z "$previous" ]; then
  echo "deploy: no previous image to return to" >&2
  exit 1
fi
echo "IMAGE=$previous" > .deployed
if compose up -d --wait --wait-timeout 180 && ops/smoke.sh "https://$public_host"; then
  echo "deploy: rolled back; $previous serves again" >&2
else
  echo "deploy: rolled back to $previous, but it does not pass the smoke test either" >&2
fi
exit 1
