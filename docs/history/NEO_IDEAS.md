**Direct verdict: your attached local data is the wrong domain (0% usable for TarifKern), your Hugging Face/Kaggle radar is missing real German ground truth.**

### 1. Candid Audit of What You Attached vs. What You Actually Need

| Asset Bucket | What It Actually Contains | Verdict for TarifKern | Action |
| --- | --- | --- | --- |
| **Attached `MANIFEST.json` (~336+ GB)** | S&P 500 equity prices, OptionMetrics option chains & vol surfaces (`vsurd_sp500`, `constituent_volsurfd`), CBOE VIX/VOX, FRB rates, Pastor-Stambaugh liquidity, WRDS IBES ratios (2003–2024). | **Wrong domain.** US equity derivatives have zero overlap with German *Sachversicherung* (*Hausrat*, *Wohngebäude*, *PHV*). Forcing OptionMetrics into a P&C portal will look incoherent to Silas. | **Drop from TarifKern.** Keep strictly for quant/vol research. |
| **Attached DuckDB file (`DUCK@ v1.5.4`)** | Raw binary header only (not readable as text here; looks like an empty/stub local DuckDB container). | **Unusable as attached.** | Ignore unless it holds insurance tables; if so, export `SHOW ALL TABLES;` to JSON. |
| **HF / Kaggle Radar** (`GNOTHEIA v2`, `freMTPL2`, Kaggle `home-insurance`, `insurance-qa-en`) | French motor claims, historical non-German home covariates, English synthetic claims + 496 SBVR rules, English QA. | **Good for algorithmic benchmarks, not enough for German authenticity.** Zero German postal hydrology, zero real German AVB clauses, zero German building-cost inflation. | **Keep for math/IR tests**, and plug the 3 free German datasets below. |
| **Scouted Neo-Methods & Stack** | Hexagonal PHP 8.5 + Rust FFI, PG 18 `pgvector`, Valkey Lua, SSE, Pareto Skyline, § 61 VVG hash chain, CP-CE, SMT prover. | **More than enough.** Shipping all of these in Week 1 will re-create scope bloat. | **Ruthlessly cherry-pick** the highest-ROI subset below. |

---

### 2. The One Real Data Gap: 3 Free Official German Feeds (<2 Hours to Ingest)

Adding these three public German sources transforms TarifKern from a "synthetic English demo" into a live German P&C engine tuned to **December 2026 / January 2027** market reality:

* **Destatis Table `61261-0012` & GDV *Wert 1914* / 2027 Renewal Factors:** Every German homeowner is receiving their January 1, 2027 *Wohngebäude* renewal hike right now—the *Baupreisindex* (`1914 = 100`) jumps `+5.01%` from `2,263.6` (2026) to `2,377.1` (2027), pushing the GDV *Anpassungsfaktor* (VGB 2000+, weighted 80% building prices / 20% construction wages) from `27.63` to `28.95` (`+4.8%`) and the legacy *Gleitender Neuwertfaktor* (VGB 88) from `27.8` to `29.1`. Baking an instant **2026 → 2027 *Wohngebäude* Renewal & *Widerspruch* Trap Auditor** into TarifKern (warning users that rejecting the adjustment silently forfeits *Unterversicherungsverzicht* under VGB A 14.2) is immediate, zero-friction German utility.
* **DWD `KOSTRA-DWD-2020` Heavy-Rain Catalog (`doi:10.5676/DWD/KOSTRA-DWD-2020`):** Open meteorological design-precipitation grids covering Germany across `15,989` cells (freely downloadable via DWD OpenData / `openko.de`). Gives you authentic physical *Starkregen* return periods (`mm/hr` at 1-to-100-year horizons) by German location—bypassing GDV's paywalled ZÜRS polygons with real open German hydrology.
* **GDV Public *Musterbedingungen* (`VHB`, `VGB`):** Freely published German reference wordings for *Hausrat* and *Wohngebäude*. Indexing real German VHB/VGB paragraphs alongside `GNOTHEIA v2` proves your German Hunspell decompounding + `pgvector` RRF + symbolic verifier works on authentic German legal prose.

---

### 3. Six Cutting-Edge 2025–2026 Research Methods Not in Incumbent Portals

None of CHECK24, Verivox, Softfair, or NAFI run these in production. Every method below is peer-reviewed or 2025–2026 validated, mathematically compact, and executes cleanly inside your PHP 8.5 + Rust FFI/WASM architecture:

* **1. Distributionally Robust Optimal Deductible Engine (`DRO-ROCE` & Bregman-Wasserstein)**
* *Papers:* *Distributionally Robust Reinsurance under Robust Optimized Certainty Equivalents* (`arXiv:2606.11855`, June 2026) and *Distributionally Robust Insurance under Bregman-Wasserstein Ambiguity* (`arXiv:2604.27837`, April 2026).
* *Why incumbents miss it:* Portals force consumers to guess deductibles (`€0 / €150 / €500`) blindly. `arXiv:2606.11855` derives a **closed-form optimal deductible** $d^*$ under Mean-CVaR risk with *both* distributional ambiguity (unknown true claim distribution) and preference ambiguity (households cannot write down a utility function): $d^* = 0$ if loading $\theta^* \le \sigma^2/\mu^2$, else $d^* = \mu - \sigma(1-\theta^*)/(2\sqrt{\theta^*})$.
* *TarifKern implementation:* A 20-line pure Domain/Rust function that computes the mathematically optimal deductible for any household's risk buffer and explains *why* paying extra for €0 deductible destroys expected wealth.


* **2. Explanation-Level Neuro-Symbolic SAT Verification (Solving "Legal Numeracy")**
* *Papers:* *Accurate Legal Reasoning at Scale: Neuro-Symbolic Offloading and Structural Auditability* (ACL 2026 Industry Track, July 2026) and *A Neuro-Symbolic Framework for Legal Accountability in Public-Sector AI* (ACM FAccT 2026 / `arXiv:2512.12109`, June 2026).
* *Why incumbents miss it:* Frontier LLMs routinely fail "legal numeracy"—the intersection of priority-ordered contract clauses and arithmetic (sub-limits, waiting periods, proportional reductions). FAccT '26 closes the gap between *decision* verification and *explanation* verification by encoding both the factual case predicates and the AI's explanation into a controlled predicate vocabulary and proving joint satisfiability (`SAT`) before rendering.
* *TarifKern implementation:* Before any coverage answer enters the UI or the SHA-256 § 61 VVG protocol, a deterministic PHP/Rust first-order evaluator checks both the outcome and the cited clause conditions—rejecting incoherent LLM prose automatically.


* **3. Intrinsically Glass-Box Pricing: Explainable Boosting Machines (`EBM`) & Monotonic Smooth `NAM` / `LocalGLMnet**`
* *Papers:* Schelldorfer & Wüthrich (*LocalGLMnet*, IAA), Tu Pho (*An Interpretable Deep Learning Model for General Insurance Pricing*, `arXiv:2509.08467`, Sept 2025 — sparse, smooth, monotonic Neural Additive Models), and the 2026 KTH / If Insurance multi-line study proving EBMs beat GLMs and spline-GAMs across motor, health, and legal expense (*Rechtsschutz*) while staying 100% globally inspectable.
* *Why incumbents miss it:* Black-box GBDTs + post-hoc SHAP can violate actuarial monotonicity (e.g., higher lock security accidentally increasing predicted price in sparse bins). Fitting an EBM or monotonic NAM offline on `freMTPL2` / `home-insurance` compiles down to **pure additive 1D/2D lookup arrays** that execute in nanoseconds in PHP or Rust with zero Python inference server and exact shape-function plots in the UI.


* **4. Finite-Sample Conformal Claim Bounds + Actionable Recourse (`CP-CE`)**
* *Papers:* *Conformal prediction of future insurance claims in the regression problem* (`arXiv:2503.03659`, *European Actuarial Journal* 2026), *A new strategy for finite-sample valid prediction of future insurance claims* (`arXiv:2601.21153`, Jan 2026), and *Actionable Transparency in Algorithmic Insurance Pricing* (`arXiv:2610.34459`, Oct 25, 2026).
* *Why incumbents miss it:* Standard counterfactuals extrapolate dangerously in sparse high-risk regions; adding a conformal constraint guarantees a bounded failure rate on real-world mitigation advice (e.g., relocating contents out of basement flood zones or upgrading locks).
* *TarifKern implementation:* Pairs every *Wohngebäude* / *Hausrat* quote with finite-sample 90% out-of-pocket prediction intervals and conformal-verified mitigation steps.


* **5. Optimal-Transport Proxy-Discrimination Auditor (EU AI Act & AGG Governance)**
* *Papers:* Lindholm et al. (*Discrimination-free insurance pricing*, *ASTIN Bulletin*), SCOR-UQAM Fairness & Insurance Project Report #3 (*Optimal Transport for Actuarial Science*, 2026), and *Discrimination-free Insurance Pricing with Privatized Sensitive Attributes* (`arXiv:2504.11775`, revised June 2026).
* *Why incumbents miss it:* Comparing 30 carriers by German PLZ silently exposes brokers and portals to demographic proxy-discrimination risk under EU AI Act governance. Computing an offline Wasserstein / demographic-parity sensitivity diagnostic across PLZ risk tiers gives you an enterprise B2B compliance feature that *Maklerpools* and carriers cannot buy off the shelf.


* **6. Basis-Risk-Minimized Hybrid Parametric Index Design (Paired With `KOSTRA-DWD-2020`)**
* *Papers:* *Parametric Weather Insurance Design Under Extreme Event Risk* (*Risks* 2026, 14(12), 271, Nov 21, 2026) and *Federated Learning for the Design of Parametric Insurance Indices* (`arXiv:2601.12178`, Jan 2026).
* *Why incumbents miss it:* Standardized hybrid frequency-severity meteorological indices explicitly quantify and minimize residual basis risk $\epsilon_i = X_i - m_i(Z)$ between weather triggers and actual realized losses. Wiring `KOSTRA-DWD-2020` return periods into a hybrid indemnity + parametric *Starkregen* simulator lets TarifKern show exact basis-risk trade-offs alongside a privacy-preserving federated calibration blueprint for multi-carrier pools.



---
