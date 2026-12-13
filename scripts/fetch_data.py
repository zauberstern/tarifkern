"""Download the sources in data_manifest.toml into data/raw/<id>/.

Existing files are kept. A checksum is recorded the first time a file is seen
and verified on every later run, so a silently changed upstream file is noticed.

    uv run fetch_data.py                  # everything not marked optional
    uv run fetch_data.py --with-caselaw   # also the 2.9 GB court-decision dump
    uv run fetch_data.py --accept-changes # record new checksums after reviewing a change
"""

import argparse
import hashlib
import json
import sys
import tomllib

import httpx

from paths import CHECKSUMS, MANIFEST, RAW

USER_AGENT = "Mozilla/5.0 (compatible; open-data-pipeline)"


def sha256_of(path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def download(url: str, target) -> None:
    partial = target.with_suffix(target.suffix + ".part")
    with httpx.stream("GET", url, follow_redirects=True, timeout=600, headers={"User-Agent": USER_AGENT}) as response:
        response.raise_for_status()
        with partial.open("wb") as handle:
            for chunk in response.iter_bytes(1 << 20):
                handle.write(chunk)
    partial.rename(target)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--with-caselaw", action="store_true")
    parser.add_argument("--accept-changes", action="store_true")
    args = parser.parse_args()

    manifest = tomllib.loads(MANIFEST.read_text())
    known = json.loads(CHECKSUMS.read_text()) if CHECKSUMS.exists() else {}
    failed = []

    for source_id, source in manifest.items():
        if source.get("optional") and not args.with_caselaw:
            print(f"skip   {source_id} (optional)")
            continue
        target = RAW / source_id / source["file"]
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            if not target.exists():
                download(source["url"], target)
                print(f"fetch  {source_id}  {target.stat().st_size:,} bytes")
            else:
                print(f"keep   {source_id}")
        except httpx.HTTPError as error:
            print(f"FAIL   {source_id}: {error}", file=sys.stderr)
            failed.append(source_id)
            continue

        actual = sha256_of(target)
        if source_id not in known or args.accept_changes:
            known[source_id] = actual
        elif known[source_id] != actual:
            print(
                f"FAIL   {source_id}: checksum changed (was {known[source_id][:12]}, is {actual[:12]})", file=sys.stderr
            )
            failed.append(source_id)

    CHECKSUMS.write_text(json.dumps(known, indent=2, sort_keys=True) + "\n")
    if failed:
        print(f"{len(failed)} source(s) failed: {', '.join(failed)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
