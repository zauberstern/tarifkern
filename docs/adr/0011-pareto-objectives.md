# ADR 0011: The four Pareto objectives
Status: accepted (2026-12-13)

A tariff dominates another when it is no worse on all four and better on at least one:

| Objective | Direction |
|---|---|
| Gross annual premium (cents) | lower |
| Coverage score (0–100, weighted feature list per line, weights in `Domain/Pricing/CoverageScore`) | higher |
| Open trap warnings | fewer |
| Deductible (cents) | lower |

Ties in every objective are broken by `tariff_id` so the result is deterministic. The frontend runs the same rule for client-side filtering; both implementations read one fixture file.
