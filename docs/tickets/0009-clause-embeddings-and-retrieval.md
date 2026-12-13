# 0009 Data: clause embeddings and hybrid retrieval

81 GDV sections are loaded with German full-text search. Add: finer chunking (sub-sections), 384-dimension multilingual embeddings computed offline, compound parts in `lexemes_extra` ("Leitungswasserschaden" must match "Wasser" and "Schaden"), reciprocal-rank fusion. Benchmark recall on a small German question set written by hand; keep `data/local/insurance-qa-en` for English regression only. Optional: `--with-caselaw` filtering of court decisions citing VVG §§ 61, 75, 78, 81.
