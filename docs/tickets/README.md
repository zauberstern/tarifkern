# Tickets

Local markdown tickets, one file each, worked in order unless a ticket says otherwise. A ticket is done when its acceptance checks are tests in the repo and `make verify` is green.

| # | Ticket | Depends on |
|---|---|---|
| 0001 | Split-tax pricing kernel | none |
| 0002 | Tariff catalogue seed and Hausrat quote | 0001 |
| 0003 | Quote search stream over Mercure with scoped tokens | 0002 |
| 0004 | Signed quote token and idempotent bind | 0002 |
| 0005 | Advisory hash chain and receipt export | 0004 |
| 0006 | Comparison screen (first real UI) | 0003 |
| 0007 | Deductible advisor on the Rust kernel | 0002, 0006 |
| 0008 | Data: PLZ↔district crosswalk and Zensus priors per PLZ | none |
| 0009 | Data: clause embeddings and hybrid retrieval | none |
| 0010 | Housekeeping from the scaffold | none |

Tickets 0001–0006 form the first vertical slice: PLZ intake → streamed Hausrat quotes with exact tax → bind → receipt.
