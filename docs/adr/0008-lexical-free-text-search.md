# ADR 0008: Free-text clause search is lexical; vectors only where one is stored
Status: accepted (2026-12-13); narrows ADR 0006

Nothing runs a model at request time (NG-03, G-05), so a typed question cannot be embedded. Free-text search uses German full-text search over the clause text plus pre-split compound parts, with trigram match on section numbers. Vector similarity is used only between stored vectors: "related clauses" from a clause, and peril templates embedded offline. Rank fusion applies only when both rankings exist.
