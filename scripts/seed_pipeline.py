"""Stage raw public data to Parquet and write seed SQL.

Reads data/raw (see fetch_data.py), writes data/staged/*.parquet and
seed/out/*.sql. Each SQL file replaces its table, so loading is repeatable.
"""

import io
import itertools
import json
import re
import sys
import tomllib
import zipfile

import brotli
import duckdb
import numpy as np
import polars as pl
import shapely
from pypdf import PdfReader
from pyproj import Transformer

from clauses import CompoundSplitter, chunk_section
from paths import MANIFEST, PLZ_BIN, RAW, SEED_OUT, STAGED

MANIFEST_DATA = tomllib.loads(MANIFEST.read_text())


def raw(source_id: str):
    return RAW / source_id / MANIFEST_DATA[source_id]["file"]


# --------------------------------------------------------------------------- SQL output


def sql_literal(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(value)
    return "'" + str(value).replace("'", "''") + "'"


def write_seed(name: str, table: str, frame: pl.DataFrame, attribution: str) -> None:
    columns = ", ".join(frame.columns)
    lines = [f"-- Source: {attribution}", "BEGIN;", f"TRUNCATE {table};"]
    rows = frame.rows()
    for start in range(0, len(rows), 500):
        values = ",\n".join("(" + ", ".join(sql_literal(v) for v in row) + ")" for row in rows[start : start + 500])
        lines.append(f"INSERT INTO {table} ({columns}) VALUES\n{values};")
    lines.append("COMMIT;")
    SEED_OUT.mkdir(parents=True, exist_ok=True)
    (SEED_OUT / name).write_text("\n".join(lines) + "\n")


def stage(name: str, frame: pl.DataFrame) -> pl.DataFrame:
    STAGED.mkdir(parents=True, exist_ok=True)
    frame.write_parquet(STAGED / f"{name}.parquet")
    print(f"staged {name:<28} {frame.height:>8,} rows")
    return frame


# --------------------------------------------------------------------------- BaFin

BAFIN_SHEETS = {"Hausrat": "hausrat", "Gebäude": "wohngebaeude", "Haftpflicht": "privathaftpflicht"}


def bafin_complaints() -> pl.DataFrame:
    frames = []
    for sheet, line in BAFIN_SHEETS.items():
        sheet_frame = pl.read_excel(raw("bafin_complaints_2025"), sheet_name=sheet, infer_schema_length=0)
        number, name, contracts, complaints = sheet_frame.columns[:4]
        frames.append(
            sheet_frame.filter(pl.col(number).is_not_null() & pl.col(complaints).is_not_null()).select(
                pl.lit(2025).alias("year"),
                pl.lit(line).alias("line"),
                pl.col(number).str.strip_chars().alias("insurer_no"),
                pl.col(name).str.strip_chars().alias("insurer_name"),
                # "k.A." (not stated) becomes NULL rather than zero.
                pl.col(contracts).cast(pl.Int64, strict=False).alias("contracts"),
                pl.col(complaints).cast(pl.Int32).alias("complaints"),
            )
        )
    return pl.concat(frames).unique(subset=["year", "line", "insurer_no"], keep="first").sort("line", "insurer_no")


# --------------------------------------------------------------------------- BKA

BURGLARY_KEY = "435*00"  # Wohnungseinbruchdiebstahl


def bka_burglary() -> pl.DataFrame:
    table = pl.read_excel(raw("bka_pks_2025_districts"), has_header=False, infer_schema_length=0)
    key, _offence, district_key, district_name, district_type, cases, rate = table.columns[:7]
    return (
        table.filter(pl.col(key) == BURGLARY_KEY)
        .select(
            pl.lit(2025).alias("year"),
            pl.col(district_key).str.zfill(5).alias("district_key"),
            pl.col(district_name).str.strip_chars().alias("district_name"),
            pl.col(district_type).alias("district_type"),
            pl.col(cases).cast(pl.Float64).cast(pl.Int32).alias("cases"),
            pl.col(rate).cast(pl.Float64).round(2).alias("cases_per_100k"),
        )
        .sort("district_key")
    )


# --------------------------------------------------------------------------- PLZ centroids


def ring_centroid(ring: list) -> tuple[float, float, float]:
    """Area-weighted centroid of one polygon ring (shoelace). Returns (lon, lat, |area|)."""
    area = cx = cy = 0.0
    for (x0, y0), (x1, y1) in itertools.pairwise(ring):
        cross = x0 * y1 - x1 * y0
        area += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    if area == 0:
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        return sum(xs) / len(xs), sum(ys) / len(ys), 0.0
    return cx / (3 * area), cy / (3 * area), abs(area / 2)


def geometry_centroid(geometry: dict) -> tuple[float, float]:
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    # Outer ring of the largest part: good enough to pick a 5 km rain cell.
    lon, lat, _ = max((ring_centroid(polygon[0]) for polygon in polygons), key=lambda c: c[2])
    return lon, lat


def plz_centroids() -> pl.DataFrame:
    collection = json.loads(brotli.decompress(raw("plz_geometry").read_bytes()))
    rows = []
    for feature in collection["features"]:
        plz = next((str(v) for v in feature["properties"].values() if re.fullmatch(r"\d{5}", str(v))), None)
        if plz is None:
            continue
        lon, lat = geometry_centroid(feature["geometry"])
        rows.append((plz, lon, lat))
    return pl.DataFrame(rows, schema=["plz", "lon", "lat"], orient="row").unique(subset="plz", keep="first").sort("plz")


# --------------------------------------------------------------------------- KOSTRA

KOSTRA_MISSING = -99.0


def kostra_cells() -> pl.DataFrame:
    """Occupied 5 km cells with centre coordinates and the 60-minute, 100-year rainfall depth."""
    grid = pl.read_excel(raw("kostra_grid"), sheet_name="Raster_geog_Bezug")
    lon_columns = [c for c in grid.columns if c.startswith("X")]
    lat_columns = [c for c in grid.columns if c.startswith("Y")]
    centres = grid.select(
        pl.col("index_rc").cast(pl.Int32).alias("kostra_index"),
        pl.mean_horizontal(lon_columns).alias("cell_lon"),
        pl.mean_horizontal(lat_columns).alias("cell_lat"),
    )
    with zipfile.ZipFile(raw("kostra_60min")) as archive:
        member = next(n for n in archive.namelist() if n.endswith(".csv"))
        rain = pl.read_csv(io.BytesIO(archive.read(member)), separator=";", decimal_comma=True)
    rain = rain.select(
        pl.col("INDEX_RC").cast(pl.Int32).alias("kostra_index"),
        pl.col("HN_100A").cast(pl.Float64).alias("mm_60min_100y"),
    ).filter(pl.col("mm_60min_100y") > KOSTRA_MISSING)
    return centres.join(rain, on="kostra_index", how="inner")


def plz_rain(centroids: pl.DataFrame, cells: pl.DataFrame) -> pl.DataFrame:
    """Nearest occupied cell per PLZ centroid, then a relative class by national quartile."""
    nearest = duckdb.sql(
        """
        SELECT p.plz,
               arg_min(c.kostra_index, power((c.cell_lon - p.lon) * cos(radians(p.lat)), 2) + power(c.cell_lat - p.lat, 2)) AS kostra_index,
               arg_min(c.mm_60min_100y, power((c.cell_lon - p.lon) * cos(radians(p.lat)), 2) + power(c.cell_lat - p.lat, 2)) AS mm_60min_100y
        FROM centroids p, cells c
        WHERE abs(c.cell_lat - p.lat) < 0.2 AND abs(c.cell_lon - p.lon) < 0.3
        GROUP BY p.plz
        """
    ).pl()
    return nearest.with_columns(
        (pl.col("mm_60min_100y").rank("ordinal") * 4 / (pl.len() + 1)).floor().cast(pl.Int16).add(1).alias("rain_class")
    ).sort("plz")


# --------------------------------------------------------------------------- GDV wordings

GDV_DOCUMENTS = {"gdv_vhb_2022": "VHB 2022", "gdv_vgb_2022": "VGB 2022", "gdv_avb_phv": "AVB PHV"}
HEADING = re.compile(r"^(?P<ref>[AB] ?\d{1,2}(?:-\d{1,2})?)(?:\s+(?P<title>[A-ZÄÖÜ].*))?$")
BOILERPLATE = re.compile(r"^(\d{1,3}|Unverbindliche Bekanntgabe.*|zur fakultativen Verwendung.*)$")
# A hyphen at a line break inside a word ("Unterversiche- rung"), but not a
# suspended compound ("Wohnungs- und Teileigentum").
LINE_BREAK_HYPHEN = re.compile(r"(?<=[a-zäöüß])- (?!(?:und|oder|bzw)\b)(?=[a-zäöüß])")


def gdv_sections(source_id: str) -> list[tuple[str, str]]:
    """Split a model wording into top-level sections. Headings occur in the table of
    contents and in the body; the longer text per reference is the body."""
    reader = PdfReader(raw(source_id))
    lines = [line.strip() for page in reader.pages for line in (page.extract_text() or "").splitlines()]
    sections: dict[str, str] = {}
    current, buffer = None, []

    def flush() -> None:
        if current is not None:
            text = LINE_BREAK_HYPHEN.sub("", " ".join(buffer).strip())
            if len(text) > len(sections.get(current, "")):
                sections[current] = text

    for line in lines:
        if not line or BOILERPLATE.match(line):
            continue
        heading = HEADING.match(line)
        if heading:
            flush()
            current, buffer = heading["ref"].replace(" ", ""), [heading["title"] or ""]
        elif current is not None:
            buffer.append(line)
    flush()
    return sorted(sections.items())


def gdv_clauses() -> pl.DataFrame:
    rows = []
    for source_id, document in GDV_DOCUMENTS.items():
        line = MANIFEST_DATA[source_id]["product_line"]
        for ref, text in gdv_sections(source_id):
            if len(text) >= 80:  # drop table-of-contents stubs
                rows.append((f"{source_id}:{ref}", document, line, ref, text))
    return pl.DataFrame(
        rows, schema=["clause_id", "document", "product_line", "section_ref", "verbatim_text"], orient="row"
    )


def section_question(text: str) -> str:
    """The questions a section opens with ("Was ist unter … zu verstehen?")."""
    end = text.rfind("?", 0, 400)
    return text[: end + 1] if end > 0 else ""


EMBEDDING_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"  # 384 dimensions, Apache 2.0


def embed(texts: list[str]) -> list[str]:
    """Vectors as halfvec literals. Runs offline here; nothing embeds at request time (ADR 0008)."""
    from fastembed import TextEmbedding

    model = TextEmbedding(EMBEDDING_MODEL, cache_dir=str(RAW.parent / "models"))
    return ["[" + ",".join(f"{value:.5f}" for value in vector) + "]" for vector in model.embed(texts, batch_size=32)]


def gdv_chunks(sections: pl.DataFrame) -> pl.DataFrame:
    """Sub-section chunks with compound parts and an embedding each."""
    splitter = CompoundSplitter(sections["verbatim_text"].to_list())
    rows, contexts = [], []
    for section in sections.iter_rows(named=True):
        source_id = section["clause_id"].split(":")[0]
        question = section_question(section["verbatim_text"])
        for chunk in chunk_section(section["section_ref"], section["verbatim_text"]):
            context = "" if chunk.text.startswith(question) else question
            extra = " ".join([*splitter.parts_of(f"{context} {chunk.text}"), context]).strip()
            clause_id = f"{source_id}:{chunk.ref.replace(' ', '')}"
            rows.append((clause_id, section["document"], section["product_line"], chunk.ref, chunk.text, extra))
            contexts.append(f"{context} {chunk.text}".strip())
    frame = pl.DataFrame(
        rows,
        schema=["clause_id", "document", "product_line", "section_ref", "verbatim_text", "lexemes_extra"],
        orient="row",
    )
    return frame.with_columns(pl.Series("embedding", embed(contexts)))


# --------------------------------------------------------------------------- Zensus


def zensus_1km(source_id: str) -> pl.DataFrame:
    with zipfile.ZipFile(raw(source_id)) as archive:
        member = next(n for n in archive.namelist() if "1km" in n.lower() and n.lower().endswith(".csv"))
        return pl.read_csv(
            io.BytesIO(archive.read(member)),
            separator=";",
            decimal_comma=True,
            null_values=["–", "-", "/", "."],
            infer_schema_length=10_000,
            encoding="utf8-lossy",
        )


# --------------------------------------------------------------------------- PLZ profile


def plz_district(centroids: pl.DataFrame, district_keys: set[str]) -> pl.DataFrame:
    """District (Kreis) per PLZ.

    GeoNames lists each PLZ with the district of every place it serves; the
    most frequent one wins. A PLZ that GeoNames does not know, or whose code
    is not a BKA district, takes the district of the nearest PLZ that has one.
    """
    with zipfile.ZipFile(raw("geonames_postal_de")) as archive:
        lines = archive.read("DE.txt").decode("utf-8").splitlines()
    votes: dict[str, dict[str, int]] = {}
    for line in lines:
        fields = line.split("\t")
        plz, district = fields[1], fields[8]
        if district in district_keys:
            votes.setdefault(plz, {})
            votes[plz][district] = votes[plz].get(district, 0) + 1
    direct = {plz: max(sorted(counts), key=counts.__getitem__) for plz, counts in votes.items()}

    known = centroids.filter(pl.col("plz").is_in(list(direct)))
    known_xy = np.column_stack([known["lon"].to_numpy(), known["lat"].to_numpy()])
    known_plz = known["plz"].to_list()
    rows = []
    for plz, lon, lat in centroids.iter_rows():
        if plz in direct:
            rows.append((plz, direct[plz], "geonames"))
            continue
        scale = np.cos(np.radians(lat))
        distance = ((known_xy[:, 0] - lon) * scale) ** 2 + (known_xy[:, 1] - lat) ** 2
        rows.append((plz, direct[known_plz[int(distance.argmin())]], "nearest"))
    return pl.DataFrame(rows, schema=["plz", "district_key", "district_method"], orient="row")


def plz_polygons() -> tuple[list[str], np.ndarray]:
    collection = json.loads(brotli.decompress(raw("plz_geometry").read_bytes()))
    codes, shapes = [], []
    for feature in collection["features"]:
        plz = next((str(v) for v in feature["properties"].values() if re.fullmatch(r"\d{5}", str(v))), None)
        if plz is not None:
            codes.append(plz)
            shapes.append(shapely.make_valid(shapely.geometry.shape(feature["geometry"])))
    return codes, np.array(shapes, dtype=object)


def cells_to_plz(grid: pl.DataFrame, codes: list[str], tree: shapely.STRtree) -> pl.DataFrame:
    """PLZ for each 1 km cell: the PLZ polygon containing the cell centre (EPSG:3035 → WGS84)."""
    to_wgs84 = Transformer.from_crs("EPSG:3035", "EPSG:4326", always_xy=True)
    lon, lat = to_wgs84.transform(grid["x_mp_1km"].to_numpy(), grid["y_mp_1km"].to_numpy())
    cell_index, polygon_index = tree.query(shapely.points(lon, lat), predicate="within")
    matched = pl.DataFrame({"row": cell_index, "plz": [codes[i] for i in polygon_index]}).unique("row", keep="first")
    return grid.with_row_index("row").join(matched, on="row", how="inner").drop("row")


HEATING = {
    "Fernheizung": "fernheizung",
    "Etagenheizung": "etagenheizung",
    "Blockheizung": "blockheizung",
    "Zentralheizung": "zentralheizung",
    "Einzel_Mehrraumoefen": "einzeloefen",
    "keine_Heizung": "keine",
}


def plz_profile(
    centroids: pl.DataFrame,
    rain: pl.DataFrame,
    burglary: pl.DataFrame,
    age: pl.DataFrame,
    heating: pl.DataFrame,
    rent: pl.DataFrame,
) -> pl.DataFrame:
    districts = plz_district(centroids, set(burglary["district_key"]))
    rates = burglary.select(
        "district_key",
        pl.col("cases_per_100k").alias("burglary_per_100k"),
        (pl.col("cases_per_100k").rank("ordinal") * 5 / (pl.len() + 1))
        .floor()
        .cast(pl.Int16)
        .add(1)
        .alias("burglary_quintile"),
    )

    codes, shapes = plz_polygons()
    tree = shapely.STRtree(shapes)
    old = (
        cells_to_plz(age, codes, tree)
        .group_by("plz")
        .agg(
            (pl.col("Vor1919").fill_null(0) + pl.col("a1919bis1948").fill_null(0)).sum().alias("old"),
            pl.col("Insgesamt_Gebaeude").sum().alias("all"),
        )
        .filter(pl.col("all") > 0)
        .select("plz", (pl.col("old") / pl.col("all")).round(3).alias("share_pre1949"))
    )
    heat_sums = cells_to_plz(heating, codes, tree).group_by("plz").agg(pl.col(c).fill_null(0).sum() for c in HEATING)
    dominant = heat_sums.select(
        "plz",
        pl.concat_list(list(HEATING))
        .list.arg_max()
        .replace_strict(dict(enumerate(HEATING.values())), return_dtype=pl.Utf8)
        .alias("dominant_heating"),
    )
    rents = (
        cells_to_plz(rent, codes, tree)
        .group_by("plz")
        .agg(pl.col("durchschnMieteQM").mean().round(2).alias("mean_rent_sqm"))
    )

    return (
        districts.join(rain.select("plz", "rain_class"), on="plz")
        .join(rates, on="district_key")
        .join(old, on="plz", how="left")
        .join(dominant, on="plz", how="left")
        .join(rents, on="plz", how="left")
        .sort("plz")
    )


def write_plz_bin(rain: pl.DataFrame) -> int:
    """Browser lookup table: per PLZ in ascending order, LEB128 of (gap to the previous PLZ × 4 + rain class − 1)."""
    out = bytearray()
    previous = 0
    for plz, rain_class in rain.sort("plz").select("plz", "rain_class").iter_rows():
        value = (int(plz) - previous) * 4 + (rain_class - 1)
        previous = int(plz)
        while value >= 0x80:
            out.append((value & 0x7F) | 0x80)
            value >>= 7
        out.append(value)
    PLZ_BIN.parent.mkdir(parents=True, exist_ok=True)
    PLZ_BIN.write_bytes(bytes(out))
    return len(out)


# --------------------------------------------------------------------------- Building index

# Only broker pages publish these; no GDV or Destatis page was found (2026-12-13).
BUILDING_INDEX_SOURCE = "https://www.richter-kaaden.de/indexwerte-zur-wohngebaeudeversicherung"
BUILDING_INDEX = pl.DataFrame(
    {
        "year": [2026, 2027],
        "anpassungsfaktor": [27.63, 28.95],
        "neuwertfaktor": [27.8, 29.1],
        "baupreisindex_1914": [2263.6, 2377.1],
        "source_quality": ["secondary", "secondary"],
        "source_url": [BUILDING_INDEX_SOURCE, BUILDING_INDEX_SOURCE],
    }
)


def main() -> int:
    attribution = {key: value["attribution"] for key, value in MANIFEST_DATA.items()}

    complaints = stage("bafin_complaints", bafin_complaints())
    write_seed(
        "10_bafin_complaints.sql", "public_reference_bafin_complaints", complaints, attribution["bafin_complaints_2025"]
    )

    burglary = stage("bka_burglary", bka_burglary())
    write_seed("11_burglary.sql", "public_reference_burglary", burglary, attribution["bka_pks_2025_districts"])

    centroids = stage("plz_centroids", plz_centroids())
    cells = stage("kostra_cells", kostra_cells())
    rain = stage("plz_rain", plz_rain(centroids, cells))
    write_seed(
        "12_plz_rain.sql",
        "public_reference_plz_rain",
        rain,
        f"{attribution['kostra_60min']}; PLZ: {attribution['plz_geometry']}",
    )

    chunks = stage("gdv_chunks", gdv_chunks(stage("gdv_clauses", gdv_clauses())))
    write_seed(
        "13_gdv_clauses.sql", "public_reference_gdv_clauses", chunks, "GDV model wordings (© GDV); local use only"
    )

    grids = {
        source_id: stage(f"{source_id}_1km", zensus_1km(source_id))
        for source_id in ("zensus_building_age", "zensus_heating", "zensus_rent")
    }
    profile = stage(
        "plz_profile",
        plz_profile(
            centroids, rain, burglary, grids["zensus_building_age"], grids["zensus_heating"], grids["zensus_rent"]
        ),
    )
    write_seed(
        "15_plz_profile.sql",
        "public_reference_plz_profile",
        profile.drop("district_method"),
        f"{attribution['geonames_postal_de']}; {attribution['bka_pks_2025_districts']}; "
        f"{attribution['zensus_building_age']}; {attribution['kostra_60min']}; {attribution['plz_geometry']}",
    )
    print(f"wrote  plz.bin {write_plz_bin(rain):,} bytes")

    write_seed(
        "14_building_index.sql",
        "public_reference_building_index",
        BUILDING_INDEX,
        BUILDING_INDEX_SOURCE + " (secondary source)",
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
