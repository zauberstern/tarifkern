# TarifKern task runner. PHP tooling runs in the app container.
DC  := docker compose
APP := $(DC) exec -T app
FE  := cd frontend &&
RK  := cd rust-kernel &&

.PHONY: bootstrap up down arch static test-fast test mutation gates wasm e2e verify data seed db-reset spike-ffi

bootstrap:            ## one-time setup: deps, plugins, WASM, frontend build
	scripts/bootstrap.sh

up:                   ## start the stack and wait until healthy
	@mkdir -p frontend/dist
	@$(DC) up -d --wait >/dev/null 2>&1 || $(DC) up -d --wait
	@$(APP) test -d vendor || $(APP) composer install -q

down:
	$(DC) down

arch: up              ## layer rules
	$(APP) vendor/bin/deptrac analyse --fail-on-uncovered --report-uncovered --no-progress
	$(FE) pnpm run -s arch

static: up            ## types, style, lints
	$(APP) vendor/bin/phpstan analyse --no-progress --memory-limit=1G
	$(APP) vendor/bin/php-cs-fixer fix --dry-run --diff -q
	$(FE) pnpm exec tsc --noEmit
	$(FE) pnpm exec biome check .
	$(RK) cargo fmt --check
	$(RK) cargo clippy -q --all-targets -- -D warnings

test-fast: up         ## unit tests, no database
	$(APP) vendor/bin/phpunit --testsuite=unit --no-progress
	$(FE) pnpm exec vitest run --silent
	$(RK) cargo test -q

test: up              ## unit + PostgreSQL integration
	@$(APP) rm -rf var/cache/test
	$(APP) vendor/bin/phpunit --no-progress
	$(FE) pnpm exec vitest run --silent
	$(RK) cargo test -q

mutation: up          ## mutation testing on the domain layer
	$(APP) php -d pcov.enabled=1 vendor/bin/infection --threads=4 --no-progress --show-mutations --initial-tests-php-options="-d pcov.enabled=1"

gates: up             ## prove the gates fail when they should
	tests/gates/run.sh

wasm:                 ## build the kernel for the browser
	$(RK) wasm-pack build --release --target web --out-dir pkg --no-pack

e2e: wasm up          ## build the frontend and drive it in a browser
	@$(APP) sh -c 'rm -rf var/cache/dev || { sleep 1; rm -rf var/cache/dev; }'   # not checked for freshness; a request may be writing it
	@$(DC) restart app carriers worker outbox >/dev/null 2>&1   # long-running processes: load the current code
	@$(DC) up -d --wait >/dev/null 2>&1
	$(FE) pnpm exec vite build
	$(FE) pnpm exec playwright test

verify: arch static test mutation gates e2e
	@echo "verify: all gates green"

data:                 ## fetch public data, stage it, write seed SQL
	cd scripts && uv run fetch_data.py && uv run seed_pipeline.py && uv run pytest -q

seed: up              ## load the catalogue (seed/static) and public data (seed/out)
	@for f in seed/static/*.sql seed/out/*.sql; do [ -f $$f ] || continue; echo "loading $$f"; $(DC) exec -T db psql -q -v ON_ERROR_STOP=1 -U tarifkern -d tarifkern < $$f || exit 1; done
	@$(DC) exec -T db psql -q -v ON_ERROR_STOP=1 -U tarifkern -d tarifkern -c "REFRESH MATERIALIZED VIEW clause_lexicon"

db-reset:             ## drop the database volume, recreate the schema, reload seeds
	$(DC) down -v
	$(MAKE) up seed

spike-ffi: up         ## non-gating: does FFI preload work under worker mode? (ADR 0002)
	scripts/spike_ffi.sh
