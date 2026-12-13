"""Checks on staged data. Run after fetch_data.py and seed_pipeline.py."""

import itertools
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


def test_chunks_are_verbatim_pieces_of_their_section_with_search_help():
    sections = {row["clause_id"]: row["verbatim_text"] for row in staged("gdv_clauses").iter_rows(named=True)}
    chunks = staged("gdv_chunks")
    assert chunks["clause_id"].n_unique() == chunks.height
    assert chunks.height > 4 * len(sections)
    for chunk in chunks.iter_rows(named=True):
        source, ref = chunk["clause_id"].split(":")
        top = re.match(r"[AB]\d+(?:-\d+)?", ref)[0]
        assert chunk["verbatim_text"] in sections[f"{source}:{top}"], chunk["clause_id"]
        assert chunk["embedding"].count(",") == 383

    by_id = {row["clause_id"]: row for row in chunks.iter_rows(named=True)}
    underinsurance = by_id["gdv_vhb_2022:A17.4"]
    assert underinsurance["verbatim_text"].startswith("A 17.4 Feststellung und Berechnung einer Unterversicherung")
    assert "versicherung" in underinsurance["lexemes_extra"].split()  # part of "Unterversicherung"
    assert "Wie wird die Entschädigung ermittelt?" in underinsurance["lexemes_extra"]  # the section's question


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
        "15_plz_profile.sql",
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


def test_almost_every_plz_gets_its_district_directly_and_all_get_one():
    profile = staged("plz_profile")
    assert profile.height == staged("plz_centroids").height
    assert profile["district_key"].null_count() == 0
    assert set(profile["district_key"]) <= set(staged("bka_burglary")["district_key"])
    assert (profile["district_method"] == "geonames").mean() >= 0.99


def test_known_plz_land_in_their_districts():
    profile = {row["plz"]: row for row in staged("plz_profile").iter_rows(named=True)}
    assert profile["60311"]["district_key"] == "06412"  # Frankfurt am Main
    assert profile["80331"]["district_key"] == "09162"  # München
    assert profile["10115"]["district_key"] == "11000"  # Berlin
    assert profile["01067"]["district_key"] == "14612"  # Dresden


def test_zensus_aggregates_are_plausible_and_rarely_missing():
    profile = staged("plz_profile")
    assert profile["share_pre1949"].null_count() / profile.height < 0.01
    assert profile["share_pre1949"].drop_nulls().is_between(0, 1).all()
    assert profile["mean_rent_sqm"].drop_nulls().is_between(2, 40).all()
    assert set(profile["burglary_quintile"]) == {1, 2, 3, 4, 5}


def test_browser_plz_table_decodes_to_the_rain_classes():
    from paths import PLZ_BIN

    data = PLZ_BIN.read_bytes()
    decoded, plz, value, shift = {}, 0, 0, 0
    for byte in data:
        value |= (byte & 0x7F) << shift
        shift += 7
        if byte < 0x80:
            plz += value >> 2
            decoded[f"{plz:05d}"] = (value & 3) + 1
            value = shift = 0
    assert decoded == dict(staged("plz_rain").select("plz", "rain_class").iter_rows())
    assert len(data) < 14_000


def test_fictional_carriers_do_not_share_a_name_with_a_supervised_insurer():
    from build_catalogue import CARRIERS, tariffs

    real = " ".join(staged("bafin_complaints")["insurer_name"].str.to_lowercase().to_list())
    for code, name, *_ in CARRIERS:
        assert code not in real, code
        assert name.split()[0].lower() not in real, name
    assert len(tariffs()) == 72


def test_no_tariff_charges_more_for_a_higher_deductible():
    from build_catalogue import tariffs

    for row in tariffs():
        menu, factors = row[7], row[8]
        assert menu == sorted(set(menu)) and menu[0] == 0
        assert factors[0] == 10_000
        assert all(later <= earlier for earlier, later in itertools.pairwise(factors))


def test_no_tariff_excludes_what_it_lists_as_included():
    from build_catalogue import EXCLUDES, LINES, tariffs

    # Every "not covered" sentence names the feature it denies, so the check cannot be skipped silently.
    for spec in LINES.values():
        for sentences in spec["exclusions"].values():
            for sentence in sentences:
                assert sentence in EXCLUDES, sentence
    for row in tariffs():
        features, exclusions = row[10]["features"], row[11]
        for sentence in exclusions:
            assert EXCLUDES[sentence] not in features, (row[0], sentence)
