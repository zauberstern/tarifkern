#!/usr/bin/env bash
# Deploys one image and proves it live; on any failure the previous image comes back.
# Run on the server in /srv/tarifkern (or in the repository for a local run):
#   ops/deploy.sh ghcr.io/zauberstern/tarifkern@sha256:<digest>
#
# .deployed holds IMAGE=<ref> of the image that is serving; compose reads it after
# .env.prod. It is written only once a deploy has passed its smoke test: until then the
# new ref reaches compose through the environment. Steps: start the stack on the new
# image and wait until every container is healthy (180 s), load a changed edge
# configuration (infra/caddy/edge/Caddyfile), seed if the seed files changed, run the
# smoke test over HTTPS. If any step fails (a pull that fails, containers that never
# become healthy, an edge configuration Caddy refuses, a seed error, a red smoke test),
# the previous image is started again and the script exits 1. A first deploy that fails
# has nothing to return to: its containers are stopped (volumes kept) and no .deployed
# is written. After a deploy by digest passes, images of the same repository other than
# the serving and the previous one are removed.
set -euo pipefail
cd "$(dirname "$0")/.."

new=${1:?usage: ops/deploy.sh <image-ref>}

# One deploy at a time: a manual run never interleaves with CI's. (macOS has no flock;
# local runs go without the lock.)
if command -v flock >/dev/null; then
  exec 9>.deploy.lock
  flock -n 9 || { echo "deploy: another deploy is running here" >&2; exit 1; }
fi

# The image comes from IMAGE in the environment, which wins over .deployed.
compose() {
  local files=(--env-file .env.prod)
  [ -f .deployed ] && files+=(--env-file .deployed)
  docker compose -f compose.prod.yaml "${files[@]}" "$@"
}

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

serving() { (umask 022 && printf 'IMAGE=%s\n' "$1" > .deployed.tmp && mv .deployed.tmp .deployed); }

# The edge reads its configuration from a mounted directory, so a new file is visible at
# once; Caddy applies it only when told, and keeps the old one if it refuses the new.
reload_edge() {
  compose exec -T edge caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
}

# Images of this repository would fill the 40 GB disk within a year of weekly updates.
# Keep the serving one and the one a rollback would return to. Only for deploys by digest
# (CI's): a local tag such as tarifkern-backend:prod shares its repository with the dev image.
prune_images() {
  local repo keep id
  repo=${new%@*}
  case ${repo##*/} in *:*) repo=${repo%:*} ;; esac
  keep=$(for ref in "$new" "$previous"; do
    [ -z "$ref" ] || docker image inspect --format '{{.Id}}' "$ref" 2>/dev/null || true
  done)
  docker image ls --no-trunc --format '{{.ID}}' "$repo" | sort -u | while read -r id; do
    grep -qxF "$id" <<<"$keep" || docker image rm "$id" >/dev/null 2>&1 || true
  done
}

export IMAGE=$new
if compose up -d --wait --wait-timeout 180 && reload_edge && ops/seed.sh && ops/smoke.sh "https://$public_host"; then
  serving "$new"
  case $new in *@sha256:*) prune_images ;; esac
  echo "deploy: $new is live"
  exit 0
fi

echo "deploy: $new failed; rolling back to ${previous:-nothing}" >&2
if [ -z "$previous" ]; then
  echo "deploy: no previous image to return to; stopping the failed stack (data kept)" >&2
  compose down || true
  exit 1
fi
export IMAGE=$previous
serving "$previous"
if compose up -d --wait --wait-timeout 180 && ops/smoke.sh "https://$public_host"; then
  echo "deploy: rolled back; $previous serves again" >&2
else
  echo "deploy: rolled back to $previous, but it does not pass the smoke test either" >&2
fi
exit 1
