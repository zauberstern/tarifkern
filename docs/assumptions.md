# Assumptions of the deductible advisor

The advisor answers one question: under this tariff's deductible menu, which option costs the household least, counting the premium and what it pays itself? It simulates household losses in the browser (Rust kernel compiled to WASM, `rust-kernel/`), 20,000 years per scenario with a fixed seed.

**There is no public claims data per German household to calibrate against.** Everything below is an assumption unless marked *data*. The numbers live in one place, `frontend/src/kernel/lossModel.ts`; the page `/annahmen` renders them for the customer from the same constants, so this file and the product cannot drift apart silently. If you change a number, change it there and update the table here.

## Model

- Each peril is an independent compound Poisson process: claim count per year is Poisson, claim size is Gamma with a given mean and shape (coefficient of variation `1/sqrt(shape)`). Shape below 1 gives many small and a few very large claims.
- Per claim the household pays `min(claim, deductible)`.
- All options of a menu are valued on the same simulated years, so they differ only by the deductible.

## Perils (Hausrat)

| Peril | Claims per year | Mean claim | Shape | Status |
|---|---|---|---|---|
| Burglary | district's reported domestic burglaries per 100,000 inhabitants × 2 ÷ 100,000 | 10 % of sum insured | 0.7 | rate: *data* (BKA PKS via `public_reference_plz_profile`); two persons per household, mean and shape: assumption |
| Tap water | 0.03 | 6 % of sum insured | 0.8 | assumption |
| Fire | 0.004 | 20 % of sum insured | 0.4 | assumption |
| Storm, hail | 0.008 | 3 % of sum insured | 1.0 | assumption |
| Natural hazards (only if covered) | 0.002 / 0.004 / 0.008 / 0.015 by rain class 1–4 | 15 % of sum insured | 0.5 | assumption; the rain class is *data* (KOSTRA-DWD-2020 rank), the rates attached to it are not |
| Glass (only if in the tariff) | 0.03 | 450 EUR | 2.0 | assumption |
| Bicycle theft (only if in the tariff) | 0.03 | 700 EUR | 2.0 | assumption |

Why these shapes of numbers: large perils scale with the sum insured because what can be lost scales with what is owned; glass and bicycle claims have a typical fixed size and are the ones a deductible actually bites on. The rates are of the order of "a claim every decade or two per household", which is the only claim we make for them.

## What is reported

- **Expected own share**: mean retained loss per year in the scenario above.
- **Bad year**: mean of the worst 5 % of years (CVaR 95) in a stressed scenario where every frequency and every mean claim is 25 % higher. Retained loss rises with both, so this corner is the maximum over the box "each within ±25 %"; no search over the box is needed.
- **Total** = premium + (1 − c) × expected + c × bad year, with c from the slider (0 = has reserves, 1 = a claim must not add anything). The recommendation is the lowest total; ties go to the lower deductible.
- **Break-even** between two adjacent options: extra deductible ÷ premium saved, rounded up to full claim-free years.

The premium under each option is exact, not modelled: it is the carrier's own rating chain with the menu factor exchanged (`PricingKernel`, `MenuPrice`).

## What this is not

Not calibrated, not actuarial advice, and not the method of arXiv:2606.11855, which is cited in ADR 0012 as background on deductible choice under ambiguity only.
