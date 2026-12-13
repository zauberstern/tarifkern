# ADR 0006: Exact vector scan, no HNSW index yet
Status: accepted (2026-12-13)

A few thousand clause chunks are scanned exactly in well under a millisecond per tariff and a few milliseconds across a product line, with full recall. Add an approximate index when `tariff_clauses` passes 100,000 rows. German compounds are handled with a pre-split `lexemes_extra` column; a hunspell dictionary is a later option.
