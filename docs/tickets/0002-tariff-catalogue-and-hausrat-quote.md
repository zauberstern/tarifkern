# 0002 Tariff catalogue seed and Hausrat quote

**Why.** A quote needs tariffs to price.

**Build.**
- `seed/static/carrier_tariffs.sql`: 8 fictional carriers × 3 tiers for Hausrat, each with a discrete deductible menu. Names must not resemble real insurers.
- `Domain/Pricing`: `RiskProfile` (PLZ, living area, sum insured, deductible), `TariffSpec`, `PricingKernel::priceAndAudit(...)`.
- Premium uses base rate, living area, the PLZ rain class and district burglary rate as transparent factors, each visible in an explain tree.
- § 75 VVG flag when the sum insured is under the tariff's per-m² waiver threshold.

**Acceptance.**
- A higher deductible never raises net premium for the same tariff (property test).
- Boundary matrix rejects malformed PLZ, negative and overflowing amounts.
- 14-case base-choice suite for the trap flags.
