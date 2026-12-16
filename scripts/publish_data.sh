#!/usr/bin/env bash
# Publishes what `make data` derived (seed/out/*.sql and frontend/public/plz.bin) to the
# private data repository and pins its commit in scripts/data_bundle.ref. CI checks out
# exactly that commit instead of downloading from the public sources: some refuse cloud
# runners, and some replace their files in place.
#   make data && scripts/publish_data.sh
set -euo pipefail
cd "$(dirname "$0")/.."

repo=${DATA_REPO:-zauberstern/tarifkern-data}
files=(seed/out/*.sql frontend/public/plz.bin)
for f in "${files[@]}"; do [ -f "$f" ] || { echo "publish_data: $f missing; run make data first" >&2; exit 1; }; done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gh repo clone "$repo" "$work" -- --quiet
rm -rf "$work/seed" "$work/frontend"
for f in "${files[@]}"; do mkdir -p "$work/$(dirname "$f")"; cp "$f" "$work/$f"; done
{
  echo "# Sources"
  echo
  echo "Derived by \`make data\` in the TarifKern repository from these public sources:"
  echo
  sed -n 's/^attribution = "\(.*\)"$/- \1/p' scripts/data_manifest.toml
} > "$work/SOURCES.md"

cd "$work"
git add -A
if git diff --cached --quiet; then
  echo "publish_data: bundle unchanged"
else
  git commit -q -m "Data bundle from tarifkern $(git -C "$OLDPWD" rev-parse --short HEAD)"
  git push -q origin HEAD:main
fi
git rev-parse HEAD > "$OLDPWD/scripts/data_bundle.ref"
echo "publish_data: pinned $(cat "$OLDPWD/scripts/data_bundle.ref") in scripts/data_bundle.ref"
