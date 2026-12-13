"""Write seed/static/01_carrier_tariffs.sql: 8 fictional carriers × 3 tiers × 3 lines.

The carriers and every figure here are invented for the showcase. Feature
codes must exist in backend/src/Domain/Pricing/CoverageScore.php.

    uv run build_catalogue.py
"""

import json

from paths import SEED_STATIC

# code, display name, price level in percent of the reference rate, deductible discount strength in percent
CARRIERS = [
    ("nordlicht", "Nordlicht Assekuranz", 100, 100),
    ("elbkiesel", "Elbkiesel Versicherung", 94, 90),
    ("fichtenmoor", "Fichtenmoor Schutzbrief", 108, 120),
    ("kranichfeld", "Kranichfeld Direkt", 88, 80),
    ("silberdistel", "Silberdistel Versicherung", 115, 110),
    ("mainbogen", "Mainbogen Assekuranz", 97, 100),
    ("hafenlotse", "Hafenlotse Versicherung", 104, 95),
    ("alpenglimmer", "Alpenglimmer Schutz", 111, 130),
]

LINES = {
    "hausrat": {
        "tax_regime": "hausrat",
        "rates": {"basis": 118, "komfort": 152, "premium": 198},  # cents per m² and year
        "menu": [0, 15_000, 30_000, 50_000],
        "discounts": [0, 7, 12, 18],  # percent off at reference strength
        "waiver": {"basis": 65_000, "komfort": 65_000, "premium": 60_000},
        "features": {
            "basis": ["glasbruch"],
            "komfort": ["glasbruch", "fahrraddiebstahl", "ueberspannung", "grobe_fahrlaessigkeit", "elementar"],
            "premium": [
                "glasbruch",
                "fahrraddiebstahl",
                "ueberspannung",
                "grobe_fahrlaessigkeit",
                "elementar",
                "aussenversicherung",
                "wertsachen_erhoeht",
            ],
        },
        "exclusions": {
            "basis": ["Fahrraddiebstahl nicht versichert", "Überspannungsschäden nicht versichert"],
            "komfort": ["Wertsachen bis 20 % der Versicherungssumme"],
            "premium": [],
        },
    },
    "wohngebaeude": {
        "tax_regime": "gebaeude",
        "rates": {"basis": 232, "komfort": 291, "premium": 368},
        "menu": [0, 25_000, 50_000, 100_000, 250_000],
        "discounts": [0, 5, 9, 15, 24],
        "waiver": {"basis": 65_000, "komfort": 65_000, "premium": 65_000},
        "features": {
            "basis": ["aufraeumkosten"],
            "komfort": ["aufraeumkosten", "ueberspannung", "grobe_fahrlaessigkeit", "elementar", "mietausfall"],
            "premium": [
                "aufraeumkosten",
                "ueberspannung",
                "grobe_fahrlaessigkeit",
                "elementar",
                "mietausfall",
                "ableitungsrohre",
                "photovoltaik",
            ],
        },
        "exclusions": {
            "basis": [
                "Ableitungsrohre außerhalb des Gebäudes nicht versichert",
                "Photovoltaikanlagen nicht versichert",
            ],
            "komfort": ["Ableitungsrohre außerhalb des Gebäudes nicht versichert"],
            "premium": [],
        },
    },
    "privathaftpflicht": {
        "tax_regime": "standard",
        "rates": {"basis": 4_650, "komfort": 6_480, "premium": 8_920},  # cents per year
        "menu": [0, 15_000, 25_000],
        "discounts": [0, 10, 15],
        "waiver": {"basis": 65_000, "komfort": 65_000, "premium": 65_000},
        "features": {
            "basis": ["mietsachschaeden"],
            "komfort": ["mietsachschaeden", "schluesselverlust", "forderungsausfall", "gefaelligkeit"],
            "premium": [
                "mietsachschaeden",
                "schluesselverlust",
                "forderungsausfall",
                "gefaelligkeit",
                "deliktunfaehige",
                "ehrenamt",
                "drohnen",
            ],
        },
        "exclusions": {
            "basis": ["Schlüsselverlust nicht versichert", "Keine Forderungsausfalldeckung"],
            "komfort": ["Schäden durch deliktunfähige Kinder nicht versichert"],
            "premium": [],
        },
    },
}

# Which feature each "not covered" sentence denies (None: a limit, not the absence of a feature).
# A tariff that gains the feature through a deviation loses the sentence.
EXCLUDES = {
    "Fahrraddiebstahl nicht versichert": "fahrraddiebstahl",
    "Überspannungsschäden nicht versichert": "ueberspannung",
    "Wertsachen bis 20 % der Versicherungssumme": "wertsachen_erhoeht",
    "Ableitungsrohre außerhalb des Gebäudes nicht versichert": "ableitungsrohre",
    "Photovoltaikanlagen nicht versichert": "photovoltaik",
    "Schlüsselverlust nicht versichert": "schluesselverlust",
    "Keine Forderungsausfalldeckung": "forderungsausfall",
    "Schäden durch deliktunfähige Kinder nicht versichert": "deliktunfaehige",
}

# Individual deviations so the market is not a grid: (carrier, line, tier) → features removed / added.
DEVIATIONS = {
    ("kranichfeld", "hausrat", "komfort"): (["grobe_fahrlaessigkeit"], []),
    ("kranichfeld", "wohngebaeude", "komfort"): (["elementar"], []),
    ("elbkiesel", "hausrat", "basis"): ([], ["fahrraddiebstahl"]),
    ("fichtenmoor", "hausrat", "komfort"): ([], ["aussenversicherung"]),
    ("hafenlotse", "hausrat", "premium"): (["wertsachen_erhoeht"], []),
    ("mainbogen", "wohngebaeude", "basis"): ([], ["grobe_fahrlaessigkeit"]),
    ("silberdistel", "privathaftpflicht", "komfort"): ([], ["deliktunfaehige"]),
    ("alpenglimmer", "privathaftpflicht", "basis"): ([], ["schluesselverlust"]),
}


def literal(value) -> str:
    if isinstance(value, list) and all(isinstance(v, int) for v in value):
        return "'{" + ",".join(str(v) for v in value) + "}'"
    if isinstance(value, (dict, list)):
        return "'" + json.dumps(value, ensure_ascii=False).replace("'", "''") + "'"
    if isinstance(value, int):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def tariffs() -> list[tuple]:
    rows = []
    for code, name, level, strength in CARRIERS:
        for line, spec in LINES.items():
            for tier in ("basis", "komfort", "premium"):
                removed, added = DEVIATIONS.get((code, line, tier), ([], []))
                features = [f for f in spec["features"][tier] if f not in removed] + added
                factors = [10_000 - round(discount * strength) for discount in spec["discounts"]]
                rows.append(
                    (
                        f"{code}-{line}-{tier}",
                        code,
                        name,
                        line,
                        tier,
                        spec["tax_regime"],
                        round(spec["rates"][tier] * level / 100),
                        spec["menu"],
                        factors,
                        spec["waiver"][tier],
                        {"features": features},
                        [sentence for sentence in spec["exclusions"][tier] if EXCLUDES[sentence] not in features],
                    )
                )
    return rows


COLUMNS = (
    "tariff_id, carrier_code, carrier_name, product_line, tier, tax_regime, base_rate_cents, "
    "deductible_menu_cents, deductible_factor_bp, underinsurance_waiver_cents_per_sqm, coverage_json, exclusions_json"
)


def main() -> None:
    values = ",\n".join("(" + ", ".join(literal(v) for v in row) + ")" for row in tariffs())
    sql = (
        "-- Fictional carriers and invented figures. Generated by scripts/build_catalogue.py; do not edit by hand.\n"
        "BEGIN;\n"
        f"INSERT INTO carrier_tariffs ({COLUMNS}) VALUES\n{values}\n"
        "ON CONFLICT (tariff_id) DO UPDATE SET\n"
        "    carrier_name = EXCLUDED.carrier_name, tax_regime = EXCLUDED.tax_regime, base_rate_cents = EXCLUDED.base_rate_cents,\n"
        "    deductible_menu_cents = EXCLUDED.deductible_menu_cents, deductible_factor_bp = EXCLUDED.deductible_factor_bp,\n"
        "    underinsurance_waiver_cents_per_sqm = EXCLUDED.underinsurance_waiver_cents_per_sqm,\n"
        "    coverage_json = EXCLUDED.coverage_json, exclusions_json = EXCLUDED.exclusions_json;\n"
        "COMMIT;\n"
    )
    SEED_STATIC.mkdir(parents=True, exist_ok=True)
    (SEED_STATIC / "01_carrier_tariffs.sql").write_text(sql)
    print(f"wrote {len(tariffs())} tariffs")


if __name__ == "__main__":
    main()
