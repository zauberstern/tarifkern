"""Shared locations for the data pipeline."""

from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
RAW = REPO / "data" / "raw"
STAGED = REPO / "data" / "staged"
LOCAL = REPO / "data" / "local"
SEED_OUT = REPO / "seed" / "out"
MANIFEST = Path(__file__).resolve().parent / "data_manifest.toml"
CHECKSUMS = Path(__file__).resolve().parent / "data_checksums.json"
PLZ_BIN = REPO / "frontend" / "public" / "plz.bin"
SEED_STATIC = REPO / "seed" / "static"
