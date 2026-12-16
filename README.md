# TarifKern

Comparison engine for German household contents (Hausrat), residential building (Wohngebäude) and personal liability (Privathaftpflicht) insurance. It is an engineering showcase: the eight carriers and their prices are invented, and this is not a licensed insurance intermediary.

Every figure on screen can be traced. Taxes are split to the cent and add up. Each price has a tree of its rating steps. Every coverage answer quotes the policy wording word for word. Every advice step is recorded in a hash chain that your browser checks itself.

## Five-minute walkthrough

Start it (needs Docker, pnpm, Rust via rustup, uv and jq):

```bash
make bootstrap && make data && make seed
```

Then open http://localhost:8080 and go through these steps:

1. **Intake.** Type `60311`. The rain class for Frankfurt appears before anything is sent; it comes from a 9 KB table in the browser (5 KB compressed). Enter 60 m² and a sum of 20.000 €. The form warns that most tariffs would reduce the payout (§ 75 VVG) and offers 39.000 €.
2. **Comparison.** 24 quotes stream in from eight carriers as they answer. "Beste Wahl" marks the tariffs no other tariff beats on price, cover, warnings and deductible at once (Pareto skyline). Open "Störungen simulieren" and make a carrier slow, dirty or flaky: the comparison still completes, and the broken carrier is named.
   Switch to "Ihr Zuhause": the home as a cut-away house in a Sachsenhausen street on a Frankfurt evening, the skyline across the Main, lit as far as the tariff pays (painted stills without WebGL). Untick "Fahrrad", "Laptop unterwegs" or "Keller genutzt" if you don't have them; those rooms go grey and leave the comparison. Pick Nordlicht Basis: the house compares it with the cheapest tariff that pays at least as much for what you have, says in one sentence what the difference costs and which rooms it lights, and the toggle shows the house under it. On a wide screen, notes at the rooms say what an example claim there would pay. Tap a room for its note and the cited sentence. Drag the ten-year slider to walk simulated claims through the house; the ledger below adds up premiums, payouts and what you would have carried under both tariffs, and `?jahre=5` replays the same run.
3. **Tariff page.** The price tree adds up to the listed price, with Versicherungsteuer and Feuerschutzsteuer split exactly. The deductible advisor simulates 10,000 years in WebAssembly and says after how many claim-free years a higher deductible pays for itself. Below it, ask "Einbruchdiebstahl, Raub" for "Schmuck, Wertsachen" at 300.000 €: the answer is "begrenzt" with the sentence from VHB A 4.1.1 that limits it, highlighted.
4. **Contract.** Fill in the form and double-tap the button. You get one contract, not two (idempotent bind). The wallet shows it once the simulated carrier has confirmed it.
5. **Receipt.** "Beratungsbeleg ansehen": the browser recomputes the SHA-256 chain over every step you took. Erase your personal data under "Verträge", and the receipt still verifies.

Wohngebäude adds a renewal check: next year's premium from the building-cost adjustment factor, with VGB A 13.1.3 and A 15 quoted. Haftpflicht asks for household and cover sum, and your postcode only at checkout.

## Architecture

```
 Browser (React 19, WASM kernel in a Web Worker)
   │  POST /api/v1/quotes/searches ──► 202 + topic cookie            ┌──────────────────────┐
   │  EventSource ◄──────── Mercure hub (Go, inside Caddy) ◄─publish─┤ Messenger consumers  │
   │                                                                 │ ×4: fan-out to all   │
   ▼                                                                 │ carriers at once,    │
 FrankenPHP worker mode (Symfony 7.4, PHP 8.5)                       │ price, audit, rank   │
   Presentation → Application → Domain ◄── Infrastructure            └──────────┬───────────┘
        │               │                        │                              │ HTTP
        │               └── PostgreSQL 18 (ledger, § 78 exclusion constraint,   ▼
        │                   advisory chain, clauses + pgvector)          carriers service
        └── Valkey (queue, event log, singleflight, circuit breakers)    (8 simulated insurers,
                                                                          own FrankenPHP)
 Outbox workers ×2: send binds to carriers, then write the policy, fenced and retried
```

The PHP request never waits for a carrier. Browsers hold their streams against the Go hub, not PHP threads. Layers are enforced by Deptrac (backend) and dependency-cruiser (frontend). Decisions and their reasons are in `docs/adr/`.

## Measured performance

Hardware: Apple M2, 8 cores, 16 GB; Docker Desktop with 8 CPUs and 7.7 GB. Everything ran on that one laptop: the API, 4 consumers, 2 outbox workers, the 8 simulated carriers, PostgreSQL, Valkey and the load generator. The production-shaped stack (`make prod-up`) was used. Every search was a household nobody had asked for before, so nothing came from the cache; that is the expensive path. Each step ran for 30 s.

**What a browser waits for** (`ops/load/stream_timing.mjs`: subscribes on the Mercure stream like the frontend; ms from sending the search):

| Searches/s | First quote p50 / p95 / p99 | Full fan-out p50 / p95 / p99 | Degraded carriers |
|---|---|---|---|
| 5 | 51 / 95 / 194 | 70 / 156 / 239 | 0 |
| 10 | 39 / 94 / 144 | 59 / 153 / 279 | 0 |
| 20 | 68 / 125 / 188 | 100 / 209 / 299 | 0 |
| 30 | 1,284 / 3,345 / 3,626 | 796 / 3,383 / 3,674 | 3,298 |
| 40 | 1,724 / 3,865 / 3,989 | half did not finish in 4 s | 3,302 |
| **Target** | **90 / 180 / 320** | **450 / 1,350 (p95)** | |

Up to 20 fresh searches per second, every latency target is met. Between 20 and 30 per second this laptop runs out of CPU. Carriers then miss the 2.5 s ceiling and are reported as degraded; the searches still complete, with no 500s.

**Bind acceptance** (`ops/k6/bind.js`: the synchronous part of a contract; the carrier call happens later in the outbox):

| Binds/s | p50 / p95 / p99 (ms) | Refused |
|---|---|---|
| 15 | 13 / 17 / 23 (a second run: 12 / 18 / 53) | 0 |
| 40 | 9 / 12 / 19 | 0 |
| 80 | 9 / 67 / 219 | 0 |
| **Target** | **45 / – / 180** | |

The sustained target (15/s) is met. The p99 target is missed at the 80/s peak.

**Not met: the design's search throughput.** DESIGN.md asks for 250 searches/s sustained and 1,500 at peak. On this laptop, accepting 250 fresh searches/s took 4.5 s at p50 and k6 dropped half the arrivals (`ops/k6/quote_search.js`). The accepted searches' fan-outs compete for the same 8 cores. Those targets assume a server deployment with more consumers and carriers on their own machines, and the 300 s cache and singleflight absorbing repeated households. Neither was measured here, so they stay unproven.

Reproduce: `make prod-up`, then `ops/k6/run.sh` (k6 1.4.2 runs in Docker; the stream timing runs on Node).

## Quality gates

`make verify` runs all of these. Each gate has a self-test in `tests/gates/` proving that it can fail.

- Architecture: Deptrac (backend layers), dependency-cruiser (frontend layers).
- Static: PHPStan level 10, PHP-CS-Fixer, Biome, TypeScript strict with `exactOptionalPropertyTypes`, clippy.
- Tests: PHPUnit (unit and PostgreSQL integration, about 1,350), Vitest, cargo test.
- Mutation: Infection on `src/Domain`, MSI ≥ 95 (currently 98 to 99).
- Dependency audit: `composer audit`, `pnpm audit --prod`, `cargo audit`.
- Invariants: `docs/invariants.md` maps INV-01 to INV-12 to named tests, and a test fails if one disappears.
- Browser: Playwright at 390, 768 and 1440 px; axe with zero serious violations; layout shift ≤ 0.01; first quote under 800 ms on a throttled phone; chaos on three carriers; security headers and CSP.

## Production

`make prod-secrets` writes random secrets to `.env.prod` (gitignored); `make prod-up` builds and starts the stack behind a Caddy TLS edge at https://localhost (Caddy's local CA; ports 80 and 443) and seeds it; `make prod-smoke` runs the live check; `make prod-e2e` runs the browser suite against it. The image has no dev dependencies, pcov, FFI or Composer. It runs as an unprivileged user with a read-only root filesystem and takes every secret from the environment, so a missing secret stops it instead of falling back to a default. On a server, `ops/server-setup.sh` prepares the machine and generates the secrets there, and `ops/deploy.sh <image>` deploys, seeds when the seed files changed, smoke-tests over HTTPS and rolls back to the previous image on any failure.

## Pipeline

[![pipeline](https://github.com/zauberstern/tarifkern/actions/workflows/pipeline.yml/badge.svg)](https://github.com/zauberstern/tarifkern/actions/workflows/pipeline.yml)

Live: https://89-167-59-30.sslip.io (one Hetzner VM, Docker Compose behind a Caddy TLS edge).

`.github/workflows/pipeline.yml` runs on every push to `main` and every pull request:

```
static   ─┐
test     ─┤
mutation ─┼─► image ─► deploy (main only)
e2e      ─┘
```

- The four checks split `make verify` and run in parallel: `static` (`make arch static audit invariants scripts-test`), `test` (`make test gates`), `mutation` and `e2e`. Each starts the dev stack through `.github/actions/setup`. Runners have no GPU, so the 3D scene renders in software and Playwright runs one worker.
- `image` builds the production image once, with an SBOM and SLSA provenance, and signs the provenance with a keyless Sigstore attestation. Pull requests build it but do not push it. Check a pushed image with `gh attestation verify oci://ghcr.io/zauberstern/tarifkern:main --owner zauberstern`.
- `deploy` copies the compose file, the edge config, the schema, `ops/` and the seed SQL to the server over SSH, with the server's host key pinned, then runs `ops/deploy.sh` with the image digest. That script starts the new containers, seeds only when the seed changed, runs `ops/smoke.sh` against the live URL and brings the previous image back if any step fails.
- CI does not download the public data: some sources refuse cloud runners and some replace their files in place. `make data` derives the seed SQL locally, `scripts/publish_data.sh` pushes it to a private data repository, and `scripts/data_bundle.ref` pins the commit every job checks out with a read-only deploy key.
- Actions are pinned to commit SHAs. Dependabot updates them and the Composer, npm and Cargo dependencies weekly.

The repository holds only the two deploy keys (server, data bundle), the server's host key and two variables (`DEPLOY_HOST`, `PUBLIC_HOST`); the application's secrets are generated on the server and stay there. The server pulls the image with the deploy run's own short-lived token and logs out afterwards, so it holds no registry credential.

## What is simulated, and what is not

- **Simulated:** the carriers, their tariffs and prices, and their failures.
- **Real public data:** BaFin complaint statistics, BKA burglary rates per district, DWD heavy-rain classes per postcode, Zensus 2022, the GDV model wordings (VHB 2022, VGB 2022), and VVG §§ 75 and 81 verbatim.
- **Labelled as assumptions:** the loss-model parameters (`docs/assumptions.md`). The 2026/2027 building-cost factors come from a secondary source, and the UI says so.
- **Deliberately not done:** a fire-only add-on tariff on the Feuer tax regime. It is tested in the tax kernel but sold nowhere, because a fourth product would distort a three-line comparison. Rules for the clause prover exist for Hausrat only. No language model takes part in any price, tax or verdict.

## What is where

| Path | Content |
|---|---|
| `DESIGN.md` | Specification (revision 3) |
| `docs/adr/` | Decisions, including two the review overturned |
| `docs/invariants.md` | Each invariant and the tests that hold it |
| `docs/tickets/` | Work done and next |
| `backend/` | PHP 8.5, Symfony 7.4, hexagonal layers; `src/Simulator` is the carriers |
| `rust-kernel/` | Loss simulation; identical results on native and WASM |
| `frontend/` | React 19, Tailwind 4; `ui` is props only |
| `ops/` | Load scripts |
| `scripts/` | Data pipeline, rule and clause builders, hooks |
| `tests/gates/` | Self-tests that prove each gate can fail |

## Data and licences

`scripts/data_manifest.toml` lists every source with licence and attribution. Raw data never enters the repository. Sources: BaFin complaints statistics 2025, BKA police crime statistics 2025, DWD KOSTRA-DWD-2020 (CC BY 4.0), Zensus 2022 grids, OpenStreetMap-derived postcode areas (ODbL), GeoNames postcodes (CC BY 4.0), GDV model wordings (© GDV), statutes from gesetze-im-internet.de.
