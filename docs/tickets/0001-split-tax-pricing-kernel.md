# 0001 Split-tax pricing kernel

**Why.** Every later feature shows a price. The tax arithmetic must be exact first (INV-01, INV-02).

**Build.** In `backend/src/Domain/Pricing/`: `TaxRegime` (standard, hausrat, gebaeude, feuer) and `PremiumTax::of(Cents $net, TaxRegime): TaxBreakdown` returning net, insurance tax, fire tax, gross.

**Rules** (VersStG §§ 5, 6; FeuerschStG §§ 3, 4):
- standard: 19 % total, no fire tax
- hausrat: 19 % total; fire tax is 15 % of the total tax
- gebaeude: 19 % total; fire tax is 14 % of the total tax
- feuer: 22 % total; fire tax is 40 % of the total tax
- total tax rounds half-even to the cent; fire tax rounds half-even; insurance tax is the remainder.

**Acceptance.**
- For every net amount 1..99,999 cents in every regime: `insurance + fire = total` and `net + total = gross`.
- Hand-checked examples per regime, including half-cent ties.
- No float anywhere in `Domain/Pricing`; Infection covered MSI ≥ 95.
