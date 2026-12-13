# TarifKern

German property-insurance comparison engine (showcase). Read `DESIGN.md` for the spec, `docs/adr/` for decisions, `docs/GLOSSARY.md` for terms, `docs/tickets/` for work.

## Layout
- `backend/` PHP 8.5, Symfony 7.4, hexagonal: `src/{Domain,Application,Infrastructure,Presentation}`
- `rust-kernel/` loss simulation crate; built for native tests and WASM (`pkg/`)
- `frontend/` React 19, Vite, Tailwind 4: `src/{transport,kernel,app,ui}`
- `infra/` Dockerfile, Caddyfile (FrankenPHP + Mercure hub), `postgres/init.sql` (schema)
- `scripts/` data pipeline (`fetch_data.py`, `seed_pipeline.py`), hooks, bootstrap
- `tests/gates/` self-tests proving the gates fail when they should

## Commands
PHP runs only in the container (host PHP is a different version).
- `make up` start the stack (http://localhost:8080) · `make down`
- `make arch` Deptrac + dependency-cruiser
- `make static` PHPStan L10, CS-Fixer, tsc, Biome, clippy, rustfmt
- `make test-fast` unit tests (PHP, TS, Rust) · `make test` adds PostgreSQL integration tests
- `make mutation` Infection on `backend/src/Domain`, covered MSI ≥ 95
- `make gates` gate self-tests · `make e2e` WASM + frontend build + Playwright
- `make verify` all of the above; a change is done when this is green
- `make data` fetch and stage public data, write `seed/out/*.sql`; `make seed` loads it
- One PHP test: `docker compose exec -T app vendor/bin/phpunit --filter Name`

## Rules (in priority order)
1. **Layers are fixed.** `Domain` imports nothing outside itself and PHP value types. `Application` imports `Domain` only; framework wiring goes in `config/services.yaml`, not attributes. I/O classes (PDO, Redis, FFI, HTTP) live in `Infrastructure`. Never merge or skip a layer to save code; keep code *inside* a layer minimal (no pass-through wrappers, no speculative interfaces).
2. **Gates are not yours to edit.** Do not change `deptrac.yaml`, `phpstan.neon`, `infection.json5`, `phpunit.dist.xml`, `biome.json`, `.dependency-cruiser.cjs`, `.claude/settings.json`, `scripts/hooks/*`, `tests/gates/*`. Do not add `@phpstan-ignore`, `@ts-ignore`, `@ts-expect-error`, `biome-ignore` or `#[allow(...)]` to pass a check. Fix the code. If a gate is wrong, stop and say so.
3. **Money is `Cents`.** Integer euro-cents everywhere; no float in monetary arithmetic. Floats exist only inside the simulation kernel.
4. **Determinism in the kernel.** No `std` transcendental functions in `rust-kernel` (use `libm`); no platform-dependent maths. If simulation output changes on purpose, regenerate `golden.json` with the example binary and say so in the commit.
5. **No personal data outside `policyholders`.** Not in logs, URLs, Valkey keys, or advisory events.
6. **Tests state behaviour.** Name tests after what must hold. Every Domain change keeps mutation score ≥ 95.
7. **Facts need sources.** Statutory figures, dataset fields and version pins come from primary sources; mark anything else `source: secondary`. Carriers are fictional.
8. **UI.** Every screen passes at 390, 768 and 1440 px: no horizontal scroll, no clipped text, no `dangerouslySetInnerHTML`. German UI text.

## Working method
- One vertical slice at a time, from a ticket in `docs/tickets/`. Write the failing test first.
- New decision that constrains later work → short ADR in `docs/adr/`.
- New domain term → `docs/GLOSSARY.md`.
- Navigate with LSP or `graphify query` before grepping; refresh with `graphify .` after a slice merges.
- Commit per green step; never push without being asked.

## Known constraints
- Mercure 1.x token rules: issuer and audience must match between `infra/caddy/Caddyfile` and `backend/config/packages/mercure.yaml`. Subscribers use `?match=`, not `?topic=`.
- The browser subscribes before it asks the backend to start a stream.
- dependency-cruiser needs TypeScript 6 (not 7.0).
- FFI is not used at runtime; see ADR 0002 for the spike result.
