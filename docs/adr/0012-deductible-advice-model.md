# ADR 0012: Deductible advice from a stated loss model
Status: accepted (2026-12-13)

**Decision.** The advisor values every option of a tariff's deductible menu with a compound Poisson–Gamma simulation in the browser (`tarifkern-core`, `simulate_menu`), on common random numbers, and recommends the option with the lowest `premium + (1 − c)·mean + c·CVaR95(stressed)`. Parameters are stated assumptions (`docs/assumptions.md`), shown to the customer at `/annahmen`.

**Why.**
- Menu prices are exact (the carrier's chain with another menu factor), so the only modelled quantity is the retained loss.
- Without claims data a point estimate would pretend to precision. Reporting a central mean next to a stressed tail, and letting the customer weight them, keeps the uncertainty visible.
- Retained loss is monotone in frequency and severity, so the worst case over a ±25 % box is its upper corner: one extra simulation, no optimiser.
- The slider changes arithmetic only. The simulation runs once per tariff in a Web Worker and is never on the input path.
- Determinism (INV-04): fixed seed, `libm` only, golden values equal on native and wasm32; statistical tests check the samplers against closed-form moments.

**Rejected.** Minimax-regret or ambiguity-averse formulations as in arXiv:2606.11855 (background only): more machinery than the data can support. A server-side simulation: no FFI at runtime (ADR 0002, 0007).

**Consequence.** The advice is only as good as the assumptions, and says so. Changing a parameter changes the golden-independent UI numbers but not the kernel.
