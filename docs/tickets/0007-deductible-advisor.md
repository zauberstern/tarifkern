# 0007 Deductible advisor on the Rust kernel

**Build.** Extend `tarifkern-core` to Gamma severities; expose per-deductible retained-loss quantiles. In the browser: for each option in a tariff's deductible menu, premium + expected retained loss and worst-5 % year; break-even claim-free horizon between adjacent options. PHP reference adapter mirrors SplitMix64 exactly and matches quantiles within a stated tolerance (INV-04).

**Acceptance.** Golden values regenerated and equal on native and wasm32. Slider interaction stays within the INP target. The text names the method's assumptions; the paper (arXiv:2606.11855) is cited as background, not as the formula used.
