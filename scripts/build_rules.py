"""Write the clause prover's seed data for Hausrat:

    seed/static/02_statutes.sql        VVG sections the rules cite
    seed/static/03_tariff_clauses.sql  what each tariff agrees beyond the model wording
    seed/static/04_rules.sql           the rules, each resting on clauses by id and anchor

Tariff clauses and every limit in them are invented, like the carriers. Rules
cite the GDV model wording only by clause id and a short anchor phrase; the
wording itself is loaded from seed/out and never committed.

    uv run build_rules.py
"""

import json

from build_catalogue import literal, tariffs
from paths import SEED_STATIC

VHB = "gdv_vhb_2022"
UNOCCUPIED_DAYS = 60

# Checked against gesetze-im-internet.de on 2026-12-13.
STATUTES = [
    (
        "vvg:75",
        "VVG",
        "§ 75",
        (
            "Ist die Versicherungssumme erheblich niedriger als der Versicherungswert zur Zeit des Eintrittes des "
            "Versicherungsfalles, ist der Versicherer nur verpflichtet, die Leistung nach dem Verhältnis der "
            "Versicherungssumme zu diesem Wert zu erbringen."
        ),
        "https://www.gesetze-im-internet.de/vvg_2008/__75.html",
    ),
    (
        "vvg:81",
        "VVG",
        "§ 81",
        (
            "(1) Der Versicherer ist nicht zur Leistung verpflichtet, wenn der Versicherungsnehmer vorsätzlich den "
            "Versicherungsfall herbeiführt. (2) Führt der Versicherungsnehmer den Versicherungsfall grob fahrlässig "
            "herbei, ist der Versicherer berechtigt, seine Leistung in einem der Schwere des Verschuldens des "
            "Versicherungsnehmers entsprechenden Verhältnis zu kürzen."
        ),
        "https://www.gesetze-im-internet.de/vvg_2008/__81.html",
    ),
]

EXTRA_PERILS = {  # feature → (peril code, name in the tariff clause)
    "elementar": ("elementar", "weitere Naturgefahren (Elementargefahren)"),
    "fahrraddiebstahl": ("fahrraddiebstahl", "einfacher Diebstahl von Fahrrädern"),
    "ueberspannung": ("ueberspannung", "Überspannung durch Blitz"),
    "glasbruch": ("glasbruch", "Glasbruch"),
}


def euro(cents: int) -> str:
    return f"{cents // 100:,}".replace(",", ".") + " Euro"


def equals(field: str, value) -> dict:
    return {"cmp": [field, "=", value]}


def all_of(*conditions: dict) -> dict:
    return {"and": list(conditions)}


ALWAYS = {"and": []}


def clauses_and_rules(tariff_id: str, carrier: str, tier: str, waiver_per_sqm: int, features: list[str]):
    """The Besondere Bedingungen of one Hausrat tariff and the rules that rest on them and on the VHB."""
    document = f"Besondere Bedingungen {carrier} Hausrat {tier.capitalize()}"
    clauses: list[tuple[str, str]] = []
    rules: list[tuple] = []

    def clause(number: int, text: str) -> str:
        clauses.append((f"BB {number}", text))
        return f"{tariff_id}:BB{number}"

    def rule(slug: str, peril: str, kind: str, condition: dict, effect: dict, *citations: tuple[str, str]) -> None:
        cited = [{"clauseId": clause_id, "anchor": anchor} for clause_id, anchor in citations]
        rules.append((f"{tariff_id}:{slug}", tariff_id, peril, kind, condition, effect, cited))

    # BB 1: which perils beyond the model wording are in, which are out
    included = [name for feature, (_, name) in EXTRA_PERILS.items() if feature in features]
    excluded = [name for feature, (_, name) in EXTRA_PERILS.items() if feature not in features]
    text = "BB 1 Versicherte Gefahren. Versichert sind die Gefahren nach A 1.1 bis A 1.4.1 VHB."
    if included:
        text += " Zusätzlich versichert: " + "; ".join(included) + "."
    if excluded:
        text += " Nicht versichert: " + "; ".join(excluded) + "."
    perils = clause(1, text)

    rule("brand", "brand", "COVER", ALWAYS, {}, (f"{VHB}:A3.1", "Brand ist ein Feuer"))
    rule("leitungswasser", "leitungswasser", "COVER", ALWAYS, {}, (f"{VHB}:A5.2", "bestimmungswidrig ausgetreten"))
    rule("sturm", "sturm_hagel", "COVER", ALWAYS, {}, (f"{VHB}:A6.1", "Windstärke 8"))
    rule(
        "einbruch",
        "einbruchdiebstahl",
        "COVER",
        {"not": equals("circumstance", "ohne_einbruch")},
        {},
        (f"{VHB}:A4.1.1", "einbricht, einsteigt"),
    )
    rule(
        "kein-einbruch",
        "einbruchdiebstahl",
        "EXCLUSION",
        equals("circumstance", "ohne_einbruch"),
        {},
        (f"{VHB}:A4.1", "in folgenden Fällen gegeben"),
        (f"{VHB}:A4.1.1", "einbricht, einsteigt"),
    )
    for feature, (peril, name) in EXTRA_PERILS.items():
        if feature in features:
            rule(peril, peril, "COVER", ALWAYS, {}, (perils, name))
        else:
            rule(f"ohne-{peril}", peril, "EXCLUSION", ALWAYS, {}, (perils, name))

    rule("krieg", "*", "EXCLUSION", equals("circumstance", "krieg"), {}, (f"{VHB}:A2", "Schäden durch Krieg"))
    rule(
        "reinigungswasser",
        "leitungswasser",
        "EXCLUSION",
        equals("circumstance", "reinigungswasser"),
        {},
        (f"{VHB}:A5.4", "Plansch- oder Reinigungswasser"),
    )
    rule(
        "offenes-fenster",
        "sturm_hagel",
        "EXCLUSION",
        equals("circumstance", "offenes_fenster"),
        {},
        (f"{VHB}:A6.5.2", "nicht ordnungsgemäß geschlossene Fenster"),
    )

    # BB 2: valuables and cash
    valuables_percent = 30 if "wertsachen_erhoeht" in features else 20
    cash_cents = 300_000 if "wertsachen_erhoeht" in features else 150_000
    valuables = clause(
        2,
        f"BB 2 Wertsachen. Wertsachen nach A 18.1 VHB sind je Versicherungsfall bis {valuables_percent} Prozent der "
        f"Versicherungssumme versichert. Bargeld außerhalb eines Wertschutzschranks ist bis {euro(cash_cents)} "
        "versichert.",
    )
    rule(
        "wertsachen",
        "*",
        "SUBLIMIT",
        equals("itemClass", "wertsachen"),
        {"capPercentOfSum": valuables_percent},
        (valuables, f"bis {valuables_percent} Prozent der Versicherungssumme"),
        (f"{VHB}:A18.3", "Wertsachen werden je Versicherungsfall"),
    )
    rule(
        "bargeld",
        "*",
        "SUBLIMIT",
        equals("itemClass", "bargeld"),
        {"capCents": cash_cents},
        (valuables, f"bis {euro(cash_cents)}"),
    )

    # BB 3: bicycles
    if "fahrraddiebstahl" in features:
        bicycles = clause(
            3,
            "BB 3 Fahrraddiebstahl. Fahrräder sind gegen einfachen Diebstahl versichert, wenn sie mit einem "
            "eigenständigen Schloss gesichert waren. Die Entschädigung ist je Versicherungsfall auf 1 Prozent der "
            "Versicherungssumme begrenzt.",
        )
        rule(
            "fahrrad-grenze",
            "fahrraddiebstahl",
            "SUBLIMIT",
            ALWAYS,
            {"capPercentOfSum": 1},
            (bicycles, "auf 1 Prozent der Versicherungssumme"),
        )

    # BB 4: gross negligence
    if "grobe_fahrlaessigkeit" in features:
        negligence = clause(
            4,
            "BB 4 Grobe Fahrlässigkeit. Der Versicherer verzichtet darauf, die Leistung wegen grob fahrlässiger "
            "Herbeiführung des Versicherungsfalls zu kürzen.",
        )
        rule(
            "grob-verzicht",
            "*",
            "REDUCTION",
            equals("negligence", "grob"),
            {"type": "waived"},
            (negligence, "verzichtet darauf"),
        )
    else:
        rule(
            "grob-kuerzung",
            "*",
            "REDUCTION",
            equals("negligence", "grob"),
            {"type": "open"},
            ("vvg:81", "grob fahrlässig"),
        )

    # BB 5: cover away from home
    away_percent = 30 if "aussenversicherung" in features else 10
    away = clause(
        5,
        f"BB 5 Außenversicherung. Für Sachen, die sich vorübergehend außerhalb des Versicherungsorts befinden, ist "
        f"die Entschädigung je Versicherungsfall auf {away_percent} Prozent der Versicherungssumme begrenzt.",
    )
    rule(
        "unterwegs",
        "*",
        "SUBLIMIT",
        equals("location", "unterwegs"),
        {"capPercentOfSum": away_percent},
        (away, f"auf {away_percent} Prozent der Versicherungssumme"),
        (f"{VHB}:A12.1", "weltweit Versicherungsschutz"),
    )

    # BB 6: underinsurance waiver
    waiver = clause(
        6,
        f"BB 6 Unterversicherungsverzicht. Der Versicherer verzichtet auf den Einwand der Unterversicherung, wenn die "
        f"Versicherungssumme mindestens {euro(waiver_per_sqm)} je Quadratmeter Wohnfläche beträgt.",
    )
    underinsured = {"cmp": ["sumInsuredCents", "<", {"fact": "householdValueCents"}]}
    below_waiver = {"cmp": ["sumInsuredCents", "<", {"fact": "waiverSumCents"}]}
    rule(
        "unterversicherung",
        "*",
        "REDUCTION",
        all_of(underinsured, below_waiver),
        {"type": "proportional", "numerator": "sumInsuredCents", "denominator": "householdValueCents"},
        (f"{VHB}:A17.4", "Entschädigung = Schadenbetrag multipliziert mit der Versicherungssumme"),
        ("vvg:75", "nach dem Verhältnis der Versicherungssumme"),
    )
    rule(
        "unterversicherung-verzicht",
        "*",
        "REDUCTION",
        all_of(underinsured, {"not": below_waiver}),
        {"type": "waived"},
        (waiver, "verzichtet auf den Einwand der Unterversicherung"),
    )

    # BB 7: unoccupied home
    unoccupied = clause(
        7,
        f"BB 7 Unbewohnte Wohnung. Die Frist nach A 23.1.3 VHB beträgt {UNOCCUPIED_DAYS} Tage. Bleibt die Wohnung "
        "länger unbewohnt und ist sie weder beaufsichtigt noch gesichert, liegt eine anzeigepflichtige "
        "Gefahrerhöhung vor.",
    )
    rule(
        "unbewohnt",
        "*",
        "REDUCTION",
        {"cmp": ["daysUnoccupied", ">", UNOCCUPIED_DAYS]},
        {"type": "open"},
        (unoccupied, f"beträgt {UNOCCUPIED_DAYS} Tage"),
        (f"{VHB}:A23", "unbewohnt"),
    )

    return document, clauses, rules


def main() -> None:
    header = "-- Generated by scripts/build_rules.py; do not edit by hand.\n"
    statutes = ",\n".join("(" + ", ".join(literal(v) for v in row) + ")" for row in STATUTES)
    (SEED_STATIC / "02_statutes.sql").write_text(
        header + "-- Source: gesetze-im-internet.de (official works, § 5 UrhG)\nBEGIN;\n"
        "TRUNCATE public_reference_statutes;\n"
        "INSERT INTO public_reference_statutes (clause_id, document, section_ref, verbatim_text, source_url) VALUES\n"
        f"{statutes};\nCOMMIT;\n"
    )

    clause_rows, rule_rows = [], []
    for row in tariffs():
        tariff_id, _, carrier, line, tier, _, _, _, _, waiver, coverage, _ = row
        if line != "hausrat":
            continue
        document, clauses, rules = clauses_and_rules(tariff_id, carrier, tier, waiver, coverage["features"])
        for ref, text in clauses:
            clause_rows.append((f"{tariff_id}:{ref.replace(' ', '')}", tariff_id, line, document, ref, text))
        rule_rows += [(*r[:4], json.dumps(r[4]), json.dumps(r[5]), json.dumps(r[6], ensure_ascii=False)) for r in rules]

    def values(rows: list[tuple]) -> str:
        return ",\n".join("(" + ", ".join(literal(v) for v in row) + ")" for row in rows)

    (SEED_STATIC / "03_tariff_clauses.sql").write_text(
        header + "-- Fictional carriers; every limit here is invented.\nBEGIN;\nTRUNCATE sbvr_rules;\n"
        "TRUNCATE tariff_clauses;\n"
        "INSERT INTO tariff_clauses (clause_id, tariff_id, product_line, document, section_ref, verbatim_text) VALUES\n"
        f"{values(clause_rows)};\nCOMMIT;\n"
    )
    (SEED_STATIC / "04_rules.sql").write_text(
        header + "BEGIN;\nTRUNCATE sbvr_rules;\n"
        "INSERT INTO sbvr_rules (rule_id, tariff_id, peril_code, kind, condition_ast, effect, citations) VALUES\n"
        f"{values(rule_rows)};\nCOMMIT;\n"
    )
    print(f"wrote {len(STATUTES)} statutes, {len(clause_rows)} tariff clauses, {len(rule_rows)} rules")


if __name__ == "__main__":
    main()
