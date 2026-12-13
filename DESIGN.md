# TARIFKERN — Architecture & Engineering Specification

**Designation:** `TARIFKERN-NG-2026` — German P&C tariff comparison, progressive quote streaming and verifiable advisory record
**Revision:** 4 (2026-12-13; amendments in ADRs 0007–0011). Revision 2 was reviewed against primary sources; the review record is in `docs/history/`, the decisions in `docs/adr/`.
**Pinned baseline:** PHP `8.5.13`, Symfony `7.4 LTS`, FrankenPHP `1.14.1` (bundled Mercure `1.1.7`), PostgreSQL `18` + pgvector `0.8.7`, Valkey `8.1.13`, Rust stable (`wasm32-unknown-unknown` + native), React `19`, Vite `8`, Tailwind `4`
**Scope:** German *Sachversicherung* triad — *Hausrat*, *Wohngebäude*, *Privathaftpflicht*

> **Status of this project.** TarifKern is an engineering showcase. It is not a licensed insurance intermediary (§ 34d GewO). All carriers and prices are simulated and carry fictional names. Real public data (BaFin, BKA, DWD, Destatis, GDV wordings) is shown with attribution as market reference and is never attached to an invented price for a real company.

**Reading rule for numbers.** A figure marked *(target)* is a design goal that a named test will measure. It is not a measured result until that test exists and its output is recorded in the README.

---

## Stage 0: Problem Boundaries, Goals & Non-Goals

### Problem Statement
Deliver a mobile-first comparison, auditing and policy-binding engine on hexagonal PHP 8.5 + Symfony 7.4. The system accepts a canonical risk profile, fans it out to 8 simulated carrier adapters, streams quotes to the browser through the Mercure hub as they arrive, prices with exact integer-cent German split-tax arithmetic (§ 6 VersStG / FeuerschStG), ranks tariffs with an exact Pareto skyline and inspectable explain trees, advises on the deductible using each tariff's real discrete deductible menu, flags statutory traps (§ 75, § 81 VVG, building-value renewal), verifies coverage questions with a deterministic clause prover that cites verbatim wording, binds policies idempotently with a database-enforced double-insurance guard (§ 78 VVG), and records every advisory step in a SHA-256 hash chain modelled on the intermediary's documentation duty (§ 61 VVG).

### Goals (`[G-*]`)
- **[G-01] End-to-end funnel for the three lines.** Guided intake with an instant PLZ heavy-rain badge (KOSTRA-DWD-2020 derived class), progressive comparison across 8 simulated carriers × 3 tiers, Pareto skyline with explain trees, deductible advisor, building-value renewal auditor, idempotent checkout into a policy wallet, exportable hash-chained advisory record.
- **[G-02] Hexagonal architecture, mechanically enforced.** Four layers (`Domain` / `Application` / `Infrastructure` / `Presentation`) checked by Deptrac with vendor and PHP-internal classes collected, so `Domain` cannot import framework, PDO, FFI or Valkey code.
- **[G-03] Rust where it pays.** One crate, `tarifkern-core`, runs the household loss Monte Carlo (compound Poisson–Gamma, 10,000 paths) that drives the deductible advisor. Primary target is WASM in the browser, so slider interaction costs no server CPU. Server-side FFI was tested and rejected: bindings do not load inside FrankenPHP worker threads (ADR 0002).
- **[G-04] Graceful carrier chaos.** `Carrier Slow`, `Carrier Dirty` and `Carrier Flaky` adapters, Valkey Lua circuit breakers and singleflight, with a chaos drawer in the UI for reviewers.
- **[G-05] Deterministic advisory wall.** No language model participates in premiums, taxes, deductibles or coverage verdicts. The MVP ships with no LLM at all.
- **[G-06] Mechanical verification (`make verify`).** One command runs Deptrac, dependency-cruiser, PHPStan level 10 with no baseline, PHP-CS-Fixer, `tsc`, Biome, clippy, PHPUnit, Vitest + fast-check, cargo tests, and Infection mutation testing on `Domain/`.

### Non-Goals (`[NG-*]`)
- **[NG-01]** No other insurance lines (motor, legal, bicycle, pet).
- **[NG-02]** No authentication system, no payment gateway. The wallet is an anonymous session with a policy token.
- **[NG-03]** No Elasticsearch, Kafka or Kubernetes. PostgreSQL + Valkey only; the outbox is the escape hatch.
- **[NG-04]** No separate BFF service.
- **[NG-05] Deferred, recorded in `docs/adr/backlog.md`:** MySQL parity adapter, Bloom-filter eligibility gating, LLM prose layer, glass-box EBM/NAM pricing, conformal claim bounds, optimal-transport fairness audit, parametric rain index, federated calibration.

---

## Stage 1: Traffic Profile, SLOs & Quality Attributes

### Governing Hierarchy
1. **Integrity over timeliness.** Exact tax conservation, double-insurance prevention, idempotent binding and worker isolation override read optimisations.
2. **Deep modules over shallow wrappers.** Decompose by hidden knowledge (five modules), not by request step.

### Design Envelope *(target; measured by the k6 profile in `ops/`)*
- **Traffic:** 250 searches/s sustained, 15 binds/s; November peak 1,500 searches/s, 80 binds/s.
- **Payloads:** PLZ hazard lookup table ≤ 14 KB gzip (one initial TCP window); budget enforced by a build check, not assumed.
- **Residency and privacy:** EU-only hosting; no PII in URLs, Valkey keys or logs; control characters stripped from log fields.

### Capacity model
A search occupies a consumer for up to the 2.5 s hard ceiling, so the peak needs about `searches/s × mean fan-out seconds` concurrent fan-outs. Three things keep that bounded: (a) the HTTP request thread returns `202` immediately and never waits on carriers; (b) fan-out runs in a fixed-size Messenger consumer pool using non-blocking multiplexed HTTP, with queue depth as the back-pressure signal; (c) singleflight on the canonical risk key plus a 300 s quote cache collapses repeated profiles. Browsers hold their stream against the Go-side Mercure hub, not against PHP threads.

### Tail-latency SLOs *(targets)*
- First quote event: p50 ≤ 90 ms, p95 ≤ 180 ms, p99 ≤ 320 ms.
- Full fan-out: p50 ≤ 450 ms, p95 ≤ 1,350 ms, hard abort at 2,500 ms.
- Client filter/sort/slider interaction (INP): p95 ≤ 50 ms; CLS ≤ 0.01.
- Bind acceptance: p50 ≤ 45 ms, p99 ≤ 180 ms (carrier submission is asynchronous via outbox).

### Reliability
- Waiting synchronously for N independent carriers at their p95 stalls `1 − 0.95^N` of searches (33.7% at N = 8). Progressive delivery removes that coupling.
- Per carrier: 1,200 ms soft warning, 2,500 ms hard abort. Failed carriers produce `carrier_degraded` events, never an HTTP 500.
- Outbox: 5 retries with exponential backoff and full jitter, then `DEAD_LETTER`.

---

## Stage 2: Domain Invariants & Formal Contracts

Every invariant maps to a test or a database constraint.

| ID | Invariant | Enforcement |
| :--- | :--- | :--- |
| **INV-01** Money | All monetary amounts are 64-bit integer euro-cents (`Cents`). No float in monetary arithmetic; negative or overflowing values cannot be constructed. | PHPStan L10, `Cents` constructor, PG `CHECK` |
| **INV-02** Split-tax conservation | Four regimes. Standard: 19% VersSt. Hausrat: 19% total, 85% of it VersSt / 15% FeuerschSt. Wohngebäude: 19% total, 86 / 14. Feuer: 22% total, 60 / 40. Total tax is rounded half-even first, fire tax rounded half-even, insurance tax is the residual. `versTax + fireTax = totalTax` and `net + totalTax = gross` for every input. | Exhaustive PHPUnit over 1..99,999 net cents per regime; PG `CHECK`; mutation testing |
| **INV-03** Deductible monotonicity and advice | For a fixed risk and tariff, a higher deductible never raises the net premium. The advisor evaluates expected cost plus worst-case mean-CVaR on the tariff's discrete deductible menu using quoted premium differences, and reports the break-even claim-free horizon between adjacent options. | PHPUnit + fast-check |
| **INV-04** Kernel determinism | The Monte Carlo kernel uses a seeded counter-based PRNG and the `libm` crate for transcendentals. For a given seed and input, the wasm32 and native builds return identical bits. Sample statistics agree with closed-form means and variances. There is no PHP mirror (ADR 0007). | Shared golden-value tests (cargo + Vitest), closed-form tests in Rust |
| **INV-05** Statutory trap flags | (a) § 75 VVG underinsurance when the sum insured is below the tariff's waiver threshold (customary market value 650 EUR/m², configurable per tariff), with the proportional payout reduction; (b) missing gross-negligence waiver (§ 81 VVG); (c) Wohngebäude renewal: effect of declining the annual adjustment on the underinsurance waiver; (d) natural-hazard cover gap, with the October 2026 federal discussion paper described as a proposal. | 14-case base-choice PHPUnit suite |
| **INV-06** Pareto soundness | No frontier tariff dominates another; every non-frontier tariff is dominated by at least one frontier tariff; every tariff carries a deterministic explain tree. Objectives: gross premium, coverage score, open trap warnings, deductible (ADR 0011). | fast-check + PHPUnit |
| **INV-07** Quote integrity and § 78 guard | A bind presents a quote token whose HMAC-SHA256 signature verifies and whose expiry has not passed (`PRICE_DRIFT_DETECTED` otherwise). Overlapping `(policyholder, risk location, line, period)` among active policies is rejected by the database (`23P01`). | Token tests; PG `WITHOUT OVERLAPS`; integration test |
| **INV-08** Exactly-once binding | Same `(idempotency_key, payload_hash)` returns the existing result; same key with a different hash returns `409`. Attempt state moves `INITIATED → CARRIER_PENDING → BOUND \| FAILED` under a monotonic fencing token and version check. A failed attempt never blocks a new attempt for the same risk. | PG `UNIQUE`, conditional update, concurrency test |
| **INV-09** Advisory hash chain | Each advisory event stores `event_hash = SHA256(prev_hash ‖ canonical_json(payload))`. Any single-byte change is detected. Payloads contain no personal data, only salted references. | Chain tamper test |
| **INV-10** Grounded clause verdicts | Every cited clause exists in the tariff's clause set, every quotation is a verbatim substring, every figure equals the computed verdict. | Prover tests + golden fixtures |
| **INV-11** Input sanity and worker isolation | Malformed PLZ, negative or overflowing amounts and control characters are rejected at the boundary. Per-request state is reset between worker iterations. | Boundary matrix + isolation probe |
| **INV-12** Erasure without breaking the chain | Personal data lives only in `policyholders`. Deleting a policyholder row leaves ledger, chain and snapshots verifiable. | Integration test |

---

## Stage 3: Persistence, Consistency & Data Structures

### Consistency split
- **PostgreSQL (ACID):** tariff catalogue, clauses and rules, binding attempts, active policies, policyholders, bound quote snapshots, outbox, advisory chain, public reference data. Bind, chain append and outbox enqueue commit in one transaction.
- **Valkey (ephemeral):** 300 s normalised quote cache (errors are never cached), Lua circuit breakers, singleflight locks, quote event log, Messenger transport. (The fencing counter is a PostgreSQL sequence: it must not reset when the cache does.)
- **Quotes before bind are stateless.** The server signs the canonical quote payload (HMAC-SHA256, 15-minute expiry). Nothing is written to PostgreSQL while a user browses. A `quote_snapshots` row is written only inside the bind transaction (ADR 0005).

### DDL notes (`infra/postgres/init.sql` is authoritative)
- `uuidv7()` keys for index locality.
- `search_vector` is declared `STORED`; PostgreSQL 18 defaults generated columns to virtual, which cannot be GIN-indexed. A test checks `attgenerated = 's'`.
- **Binding is two tables (ADR 0003).** `policy_binding_attempts` owns idempotency key, payload hash, status, fencing token, failures and what the outbox worker needs to bind (tariff, line, period, risk location hash, carrier reference). `active_policies` holds only bound contracts and carries `UNIQUE (policyholder_id, risk_location_hash, coverage_line, valid_period WITHOUT OVERLAPS)`; a row is inserted in the same transaction that marks the attempt `BOUND`.
- **Personal data is one table (ADR 0004).** `policyholders` holds the PII; other tables reference `policyholder_id` only.
- **Clause search is exact (ADR 0006).** With a few thousand clause chunks, a filtered exact cosine scan on `halfvec(384)` is faster than an approximate index and has full recall. No HNSW index until the table passes 100,000 rows. Lexical search uses the `german` configuration plus a `lexemes_extra` column of pre-split compound parts, because the stock configuration stems but does not decompound. Free-text questions are searched lexically; vector similarity is used only between stored vectors, and reciprocal-rank fusion (k = 60) only when both rankings exist (ADR 0008).
- `public_reference_*` tables hold attributed public data: BaFin complaints, BKA burglary rates by district, PLZ heavy-rain class.

---

## Stage 4: Runtime Topology, Security & Streaming

### Topology
- **`backend/`** PHP 8.5 + Symfony 7.4 on FrankenPHP worker mode. Intake validation, pricing, traps, prover, persistence, advisory export.
- **Mercure hub** (built into FrankenPHP/Caddy, Go). Holds all browser streams. PHP only publishes.
- **Messenger consumers** (same image, separate service). Bounded pool that performs carrier fan-out and outbox processing.
- **Carrier simulator** (same image, separate `carriers` service, namespace `App\Simulator`). Eight fictional carriers over real HTTP, with switchable faults (ADR 0010).
- **`rust-kernel/`** `tarifkern-core`, no async runtime, built to WASM for the browser and natively for tests. No FFI (ADR 0002).
- **`frontend/`** React 19, strict TypeScript, Vite, Tailwind 4. No `dangerouslySetInnerHTML`.

### Quote streaming flow (ADR 0001)
1. `POST /api/v1/quotes/searches` with the non-personal risk profile → validates, canonicalises, returns `202` with `searchId`, Mercure topic and events URL, and sets a short-lived subscriber cookie scoped to that topic.
2. The browser opens `EventSource` on the hub for that topic, then fetches the event log once and de-duplicates by sequence number (ADR 0009).
3. A consumer takes the search, checks cache and singleflight, calls carriers concurrently with `HttpClient::stream()`, replays each carrier's stated rating factors from the catalogue base to its net premium and computes the tax itself (an answer that does not add up is rejected as `SchemaRejected`), and logs and publishes `quote`, `carrier_degraded`, `pareto_leader_changed` and `quote_complete` events as results arrive.
4. A reconnecting or late browser reads the event log again; nothing depends on hub history.

### Security baseline
- Image build asserts PHP ≥ 8.5.13 and FrankenPHP ≥ 1.14.1 (the releases that close the 2026 advisories against both).
- `expose_php = Off`, upload progress disabled, uploads never under `public/`.
- pgvector ≥ 0.8.7.
- Bind requests carry personal data and the idempotency key in the TLS body and headers only.
- Mercure subscriber tokens are scoped to one topic and expire within minutes.

---

## Stage 5: Deep Modules & Hexagonal Boundaries

`Domain` imports no Symfony, PDO, Valkey, FFI or HTTP code and reads time only through `ClockPort`.

| Module | Layer | Hidden knowledge | Public interface | Path |
| --- | --- | --- | --- | --- |
| **StatutoryPricingKernel** | `Domain/Pricing` | Integer-cent split-tax arithmetic, deductible evaluation on discrete menus, trap rules | `PricingKernel::priceAndAudit(RiskProfile, TariffSpec, ?PlzFacts, CarrierOffer): AuditedQuote` | `backend/src/Domain/Pricing/` |
| **ParetoAdvisoryEngine** | `Domain/Advisory` | Skyline dominance, explain trees, hash chaining | `ParetoSkylineRanker::rank(...)`, `AdvisoryChain::append(...)` | `backend/src/Domain/Advisory/` |
| **InsurerMesh** | `Application` + `Infrastructure` | Carrier adapters incl. chaos variants, circuit breakers, singleflight, Mercure publishing | `QuoteSearchHandler::handle(QuoteSearch): void` | `backend/src/Application/QuoteSearch/`, `backend/src/Infrastructure/{Insurer,Valkey,Mercure}/` |
| **GroundedClauseProver** | `Domain/Rules` + `Infrastructure/Postgres` | Rule AST evaluation, hybrid clause retrieval, verbatim citation check | `VerifyClauseHandler::verify(TariffId, ClaimQuestion): ClauseVerdict` | `backend/src/Domain/Rules/` |
| **VerifiablePolicyLedger** | `Domain/Binding` + `Infrastructure/Postgres` | Quote-token verification, idempotency, temporal guard, fencing, outbox | `BindPolicyHandler::handle(BindPolicyCommand): BindingResult` | `backend/src/Domain/Binding/` |
| **LossSimulationKernel** | `rust-kernel/` | Seeded compound Poisson–Gamma simulation, CVaR quantiles | `simulate(seed, params) -> Quantiles` (WASM export) | `rust-kernel/` |

---

## Stage 6: Error Handling

### Errors defined out of existence
- Carrier results are a union: `Quoted | Ineligible | TimedOut | SchemaRejected | CircuitOpen`. No exceptions on the streaming path.
- Continuous inputs are bucketed at the boundary into canonical risk keys so singleflight can coalesce.
- Idempotent replay is a normal `200`.

### Three tiers
1. **Domain and validation rejections** → one subscriber maps them to RFC 9457 problem documents (`400` / `409` / `422`) with stable codes (`INVALID_RISK_PROFILE`, `PRICE_DRIFT_DETECTED`, `IDEMPOTENCY_CONFLICT`, `DOUBLE_INSURANCE_OVERLAP`).
2. **Transient carrier and infrastructure faults** → absorbed per carrier, streamed as `carrier_degraded`.
3. **Invariant breaches** → fail fast, log without personal data, persist nothing.

---

## Stage 7: Offline Data Pipeline (`scripts/`)

Nothing is downloaded or trained during `docker compose up`. `scripts/fetch_data.py` downloads sources listed in `scripts/data_manifest.toml` (URL, licence, checksum); `scripts/seed_pipeline.py` stages them to Parquet with Polars/DuckDB and writes `seed/out/*.sql`.

| Source | Role | Licence handling |
| --- | --- | --- |
| BaFin complaints statistics 2025 (insurers) | Market reference: complaints per insurer | No open licence stated: fetched, never committed |
| BKA PKS 2025, district table | Burglary rate by district (key 435*00) | Fetched, never committed |
| DWD KOSTRA-DWD-2020 | Heavy-rain design precipitation → PLZ rain class | CC BY 4.0: small derived table committed with attribution |
| Destatis Zensus 2022 grid | Building age, heating type, rent priors | Open with attribution: aggregates may be committed |
| PLZ geometry (OSM-derived) | PLZ centroids for the rain class join | ODbL: attribution, share-alike on derivatives |
| GDV model wordings (VHB 2022, VGB 2022, AVB PHV) | Authentic German clause text for retrieval and the prover | © GDV: fetched, only short attributed quotations in the repo |
| Open Legal Data court decisions (opt-in, 2.9 GB) | Case citations next to clause verdicts | ODbL: fetched on request |
| Building-value renewal factors 2026 → 2027 | Renewal auditor | Only secondary (broker) sources found: seeded as `source: secondary` until a GDV or Destatis page is located |
| GNOTHEIA v2 (Apache-2.0), freMTPL2 (GPL-2.0), insurance-qa-en (no licence), Kaggle home insurance | Offline benchmarks and calibration only, under `data/local/` | Never committed, never linked into runtime code |

There is no open ZÜRS data; the product does not claim ZÜRS zones.

---

## Stage 8: Acceptance Contract (`make verify`)

Green means every gate exits 0:

1. **Architecture (`make arch`)** Deptrac with `--fail-on-uncovered`; dependency-cruiser on the frontend.
2. **Static (`make static`)** PHPStan level 10 without baseline, PHP-CS-Fixer dry run, `tsc --noEmit` (strict, `noUncheckedIndexedAccess`), Biome, `cargo clippy -D warnings`.
3. **Tests (`make test`)** PHPUnit (unit + PostgreSQL integration), Vitest + fast-check, cargo tests including the cross-target golden values.
4. **Mutation (`make mutation`)** Infection on `backend/src/Domain/`, covered MSI ≥ 95%.
5. **Gate self-tests (`make gates`)** A planted layer violation must fail Deptrac; the edit lock must block gate files; a planted `@phpstan-ignore` must fail the stop check.
6. **End-to-end (`make e2e`)** Playwright at 390 px and 1440 px against the running stack: no console errors, no horizontal scroll, a message published by a consumer reaches the browser through Mercure, WASM output equals the native golden value. Later slices add chaos, double-tap bind and receipt export.
