"""The clause chunker and the compound splitter, on text written for the test."""

from clauses import CompoundSplitter, chunk_section

SECTION = (
    "Was gilt? A 4.1  Einbruch Einbruch ist in folgenden Fällen gegeben und zwar immer dann: "
    "A 4.1.1 Der Dieb dringt mit einem Schlüssel ein, den er nach A 4.3 beschafft hat, in den Raum. "
    "A 4.1.2 Der Dieb bricht ein Behältnis auf, das sich in einem Raum eines Gebäudes befindet. "
    "A 4.2  Diebstahl Versichert ist der Diebstahl aus dem verschlossenen Fahrzeug nach A 4.1 bis "
    "A 4.1.2 sinngemäß. "
    "A 4.3  Vandalismus Vandalismus liegt vor, wenn der Täter wie in A 4.1.1 beschrieben eindringt."
)


LONG = SECTION.replace("in den Raum.", "in den Raum. " + "Das gilt auch dann. " * 70)


def test_a_short_section_stays_whole():
    assert [c.ref for c in chunk_section("A4", SECTION)] == ["A 4"]
    assert chunk_section("A4", SECTION)[0].text == SECTION


def test_a_long_section_is_split_along_its_numbering_and_cross_references_are_ignored():
    chunks = chunk_section("A4", LONG)
    assert [c.ref for c in chunks] == ["A 4", "A 4.1", "A 4.1.1", "A 4.1.2", "A 4.2", "A 4.3"]
    by_ref = {c.ref: c.text for c in chunks}
    assert "nach A 4.3 beschafft" in by_ref["A 4.1.1"]
    assert by_ref["A 4.2"].endswith("A 4.1.2 sinngemäß.")
    assert by_ref["A 4.3"].startswith("A 4.3  Vandalismus")


def test_chunks_are_verbatim_and_together_they_are_the_section():
    chunks = chunk_section("A4", LONG)
    assert all(chunk.text in LONG for chunk in chunks)
    assert "".join(c.text for c in chunks).replace(" ", "") == LONG.replace(" ", "")


def test_a_bare_heading_joins_the_chunk_before_it():
    text = LONG.replace(
        "A 4.2  Diebstahl Versichert ist der Diebstahl aus dem verschlossenen Fahrzeug nach A 4.1 bis A 4.1.2 sinngemäß. ",
        "A 4.2  Diebstahl ",
    )
    by_ref = {c.ref: c.text for c in chunk_section("A4", text)}
    assert "A 4.2" not in by_ref
    assert by_ref["A 4.1.2"].endswith("A 4.2  Diebstahl")


def test_the_dotted_and_the_dashed_reference_styles_are_both_read():
    filler = "Das gilt in jedem Fall und ohne Ausnahme. " * 30
    dotted = f"Was gehört nicht dazu? Die Antwort steht in den folgenden Absätzen dieses Abschnitts. A.9.1 Nicht zum Hausrat gehören Einbauten. {filler}A 9.2 Ferner nicht dazu gehören Kraftfahrzeuge aller Art und deren Anhänger."
    assert [c.ref for c in chunk_section("A9", dotted)] == ["A 9", "A 9.1", "A 9.2"]
    dashed = f"Was ist versichert? Die Antwort steht in den folgenden Absätzen dieses Abschnitts. A1-6.1  Familie und Haushalt {filler}A1-6.2 Ehrenamt und Freiwilligenarbeit sind ebenfalls versichert."
    assert [c.ref for c in chunk_section("A1-6", dashed)] == ["A1-6", "A1-6.1", "A1-6.2"]


def test_a_section_without_numbering_stays_whole():
    text = "Welche Sachen sind versichert? Versichert ist der gesamte Hausrat innerhalb der Wohnung."
    assert chunk_section("A7", text) == chunk_section("A7", text)
    assert [c.ref for c in chunk_section("A7", text)] == ["A 7"]


CORPUS = [
    "Leitungswasserschäden sind versichert. Leitungswasser tritt aus. Die Leitung führt Wasser.",
    "Die Leitung im Haus. Wasser und Schäden. Schäden werden ersetzt. Leitungswasser ist Wasser.",
    "Schäden, Schäden, Schäden. Diebstahl, Diebstahl, Diebstahl, Diebstahl.",
    "Frostbedingte Bruchschäden an Rohren. Der Frost war stark, der Frost blieb. Bedingte Zusagen, bedingte Fristen.",
    "Die Versicherungssumme und die Summe. Die Summe zählt. Die Versicherung zahlt, die Versicherung prüft.",
    "Versicherung, Versicherung, Versicherung. Versi cherungsnehmer.",
    "Fahrraddiebstahl ist kein Diebstahl im Sinne von A 4. Überspannungsschäden durch Überspannung, die Überspannung.",
    "Der Versicherungsnehmer zeigt an.",
]


def test_compounds_split_into_words_the_corpus_uses():
    splitter = CompoundSplitter(CORPUS)
    assert splitter.split("Leitungswasserschäden") == ["leitungswasser", "schäden", "leitung", "wasser"]
    assert splitter.split("frostbedingte") == ["frost", "bedingte"]
    assert splitter.split("Versicherungssumme") == ["versicherung", "summe"]


def test_what_remains_of_a_compound_is_a_part_too():
    splitter = CompoundSplitter(CORPUS)
    assert splitter.split("Fahrraddiebstahl") == ["fahrrad", "diebstahl"]
    assert splitter.split("Bruchschäden") == ["bruch", "schäden"]


def test_a_linking_s_is_only_read_where_german_puts_one():
    splitter = CompoundSplitter(CORPUS)
    assert splitter.split("Überspannungsschäden") == ["überspannung", "schäden"]
    assert "chäden" not in splitter.words


def test_line_break_debris_is_not_a_part():
    assert CompoundSplitter(CORPUS).split("Versicherungsnehmer") == ["versicherung", "nehmer"]


def test_simple_words_are_left_alone():
    splitter = CompoundSplitter(CORPUS)
    assert splitter.split("Versicherung") == []
    assert splitter.split("Wasser") == []
    assert splitter.parts_of("Die Versicherung ersetzt Bruchschäden und Bruchschäden.") == ["bruch", "schäden"]
