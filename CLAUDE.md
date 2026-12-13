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
- Navigate with LSP or the graph (section below) before grepping.
- Commit per green step; never push without being asked.

## Known constraints
- Mercure 1.x token rules: issuer and audience must match between `infra/caddy/Caddyfile` and `backend/config/packages/mercure.yaml`. Subscribers use `?match=`, not `?topic=`.
- Quote events are logged in Valkey and published; the browser POSTs (gets the topic cookie), subscribes, then reads the log and de-duplicates by `seq` (ADR 0009).
- Nothing long-running reloads code or routes: after backend changes clear `var/cache/dev` and restart `app carriers worker outbox` (`make e2e` does both).
- Carrier simulator is `backend/src/Simulator`, served only by the `carriers` service. The HTTP client drops a response from `stream()` after its first idle-timeout chunk, so the gateway uses the full budget as idle timeout.
- Dev hub cookie is `mercure_access_token` (plain HTTP cannot use the `__Secure-` default); production over HTTPS should drop the `cookie_name` line.
- dependency-cruiser needs TypeScript 6 (not 7.0).
- No FFI: bindings fail to load in FrankenPHP worker threads (ADR 0002, `make spike-ffi`).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
