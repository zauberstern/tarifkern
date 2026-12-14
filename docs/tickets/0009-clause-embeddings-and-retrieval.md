# 0009 Data: clause embeddings and hybrid retrieval

81 GDV sections are loaded with German full-text search. Add: finer chunking (sub-sections), 384-dimension multilingual embeddings computed offline, compound parts in `lexemes_extra` ("Leitungswasserschaden" must match "Wasser" and "Schaden"), reciprocal-rank fusion. Benchmark recall on a small German question set written by hand; keep `data/local/insurance-qa-en` for English regression only. Optional: `--with-caselaw` filtering of court decisions citing VVG §§ 61, 75, 78, 81.

**Status (2026-12-14): done, with one change.** Sub-section chunks (457), compound parts, 384-dim embeddings (`paraphrase-multilingual-MiniLM-L12-v2`, offline via fastembed) and a 40-question German set are in. Recall@10 = 0.95 with lexical search alone, so reciprocal-rank fusion is not used for typed questions (there is no query vector at runtime, ADR 0008); vectors serve "related clauses". Case-law filtering stays optional and is not done.
