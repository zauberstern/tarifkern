"""Checks on staged data. Run after fetch_data.py and seed_pipeline.py."""

import json
import re
import tomllib

import polars as pl
import pytest

from fetch_data import sha256_of
from paths import CHECKSUMS, MANIFEST, RAW, SEED_OUT, STAGED

MANIFEST_DATA = tomllib.loads(MANIFEST.read_text())
REQUIRED = {key: value for key, value in MANIFEST_DATA.items() if not value.get("optional")}


def staged(name: str) -> pl.DataFrame:
    return pl.read_parquet(STAGED / f"{name}.parquet")


@pytest.mark.parametrize("source_id", sorted(REQUIRED))
def test_raw_file_matches_its_recorded_checksum(source_id):
    recorded = json.loads(CHECKSUMS.read_text())
    assert sha256_of(RAW / source_id / REQUIRED[source_id]["file"]) == recorded[source_id]


@pytest.mark.parametrize("source_id", sorted(MANIFEST_DATA))
def test_every_source_states_licence_attribution_and_commit_policy(source_id):
    source = MANIFEST_DATA[source_id]
    assert source["licence"] and source["attribution"]
    assert source["commit"] in {"never", "derived"}


def test_bafin_complaints_cover_the_three_lines():
    frame = staged("bafin_complaints")
    assert set(frame["line"]) == {"hausrat", "wohngebaeude", "privathaftpflicht"}
    assert frame.group_by("line").len()["len"].min() >= 30
    assert frame.select(pl.struct("year", "line", "insurer_no").is_duplicated().any()).item() is False
    assert frame["complaints"].min() >= 0
    # "k.A." must survive as NULL, never as zero contracts.
    assert frame["contracts"].null_count() > 0
    assert frame.filter(pl.col("contracts") == 0).height == 0


def test_burglary_table_has_every_district_once():
    frame = staged("bka_burglary")
    assert 395 <= frame.height <= 405  # Germany has 400 Kreise and kreisfreie Städte
    assert frame["district_key"].n_unique() == frame.height
    assert frame["district_key"].str.contains(r"^\d{5}$").all()
    berlin = frame.filter(pl.col("district_key") == "11000")
    assert berlin["district_name"].item() == "Berlin"
    assert berlin["cases"].item() > 1_000


def test_kostra_grid_has_the_published_cell_count():
    assert staged("kostra_cells").height == 15_989  # DWD: 15,989 cells over Germany


def test_every_plz_gets_a_rain_value_and_class():
    centroids, rain = staged("plz_centroids"), staged("plz_rain")
    assert 8_100 <= centroids.height <= 8_300
    assert rain.height == centroids.height
    assert rain["plz"].str.contains(r"^\d{5}$").all()
    assert rain["mm_60min_100y"].is_between(25, 90).all()
    assert set(rain["rain_class"]) == {1, 2, 3, 4}


def test_plz_centroids_fall_inside_germany_and_frankfurt_is_where_it_should_be():
    centroids = staged("plz_centroids")
    assert centroids["lon"].is_between(5.5, 15.5).all()
    assert centroids["lat"].is_between(47.0, 55.5).all()
    frankfurt = centroids.filter(pl.col("plz") == "60311")
    assert frankfurt["lon"].item() == pytest.approx(8.68, abs=0.05)
    assert frankfurt["lat"].item() == pytest.approx(50.11, abs=0.05)


def test_gdv_wordings_are_split_into_sections_with_known_content():
    clauses = staged("gdv_clauses")
    assert set(clauses["product_line"]) == {"hausrat", "wohngebaeude", "privathaftpflicht"}
    assert clauses["clause_id"].n_unique() == clauses.height
    assert clauses.group_by("document").len()["len"].min() >= 20
    underinsurance = clauses.filter(pl.col("clause_id") == "gdv_vhb_2022:A17")["verbatim_text"].item()
    assert "Unterversicherung" in underinsurance
    assert not re.search(r"[a-zäöüß]- (?!und|oder|bzw)[a-zäöüß]", underinsurance)


@pytest.mark.parametrize(
    ("name", "column"),
    [
        ("zensus_building_age_1km", "Vor1919"),
        ("zensus_heating_1km", "Zentralheizung"),
        ("zensus_rent_1km", "durchschnMieteQM"),
    ],
)
def test_zensus_grids_are_staged_with_their_key_columns(name, column):
    frame = staged(name)
    assert frame.height > 100_000
    assert {"GITTER_ID_1km", column} <= set(frame.columns)


def test_seed_files_replace_their_tables_atomically():
    seeds = sorted(SEED_OUT.glob("*.sql"))
    assert [seed.name for seed in seeds] == [
        "10_bafin_complaints.sql",
        "11_burglary.sql",
        "12_plz_rain.sql",
        "13_gdv_clauses.sql",
        "14_building_index.sql",
    ]
    for seed in seeds:
        text = seed.read_text()
        assert text.startswith("-- Source: ")
        assert "BEGIN;" in text and "TRUNCATE public_reference_" in text and text.rstrip().endswith("COMMIT;")


def test_unverified_building_index_is_labelled_secondary():
    assert "'secondary'" in (SEED_OUT / "14_building_index.sql").read_text()
    assert "'primary'" not in (SEED_OUT / "14_building_index.sql").read_text()


CASELAW = RAW / "caselaw_openlegaldata" / MANIFEST_DATA["caselaw_openlegaldata"]["file"]


@pytest.mark.skipif(not CASELAW.exists(), reason="opt-in: uv run fetch_data.py --with-caselaw")
def test_court_decision_dump_has_the_segmented_fields():
    import gzip
    import itertools

    recorded = json.loads(CHECKSUMS.read_text())
    assert "caselaw_openlegaldata" in recorded
    with gzip.open(CASELAW, "rt", encoding="utf-8") as handle:
        sample = [json.loads(line) for line in itertools.islice(handle, 200)]
    assert len(sample) == 200
    keys = set().union(*sample)
    assert {"tenor", "tatbestand"} <= keys
    assert any(key.startswith("entscheidungsgr") for key in keys)
