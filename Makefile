# TarifKern task runner. PHP tooling runs in the app container.
DC  := docker compose
APP := $(DC) exec -T app
FE  := cd frontend &&
RK  := cd rust-kernel &&
# Extra Playwright flags, e.g. `make e2e PLAYWRIGHT_ARGS=--workers=1` on CI runners (no GPU).
PLAYWRIGHT_ARGS ?=

.PHONY: prod-secrets prod-build prod-up prod-smoke prod-e2e prod-down bootstrap up down arch static test-fast test mutation gates audit invariants scripts-test wasm e2e verify data seed db-reset spike-ffi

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
	$(FE) node scripts/bundle-budget.mjs
	$(FE) pnpm exec playwright test $(PLAYWRIGHT_ARGS)

audit: up             ## known vulnerabilities in PHP, JS (runtime) and Rust dependencies
	$(APP) composer audit --no-interaction
	$(FE) pnpm audit --prod
	$(RK) cargo audit --deny warnings

invariants:           ## every invariant in docs/invariants.md names a test that exists
	cd scripts && uv run pytest -q tests/test_invariants_map.py

scripts-test:         ## data pipeline unit tests (the checks on staged data run with make data)
	cd scripts && uv run pytest -q --ignore tests/test_staged_data.py

verify: arch static test mutation gates audit invariants scripts-test e2e
	@echo "verify: all gates green"

data:                 ## fetch public data, stage it, write seed SQL (then scripts/publish_data.sh for CI)
	cd scripts && uv run fetch_data.py && uv run seed_pipeline.py && uv run pytest -q

seed: up              ## load the catalogue (seed/static) and public data (seed/out)
	@for f in seed/static/*.sql seed/out/*.sql; do [ -f $$f ] || continue; echo "loading $$f"; $(DC) exec -T db psql -q -v ON_ERROR_STOP=1 -U tarifkern -d tarifkern < $$f || exit 1; done
	@$(DC) exec -T db psql -q -v ON_ERROR_STOP=1 -U tarifkern -d tarifkern -c "REFRESH MATERIALIZED VIEW clause_lexicon"

db-reset:             ## drop the database volume, recreate the schema, reload seeds
	$(DC) down -v
	$(MAKE) up seed

spike-ffi: up         ## non-gating: does FFI preload work under worker mode? (ADR 0002)
	scripts/spike_ffi.sh

# .deployed (written by ops/deploy.sh) names the image that is serving, if a deploy ran here.
PROD := docker compose -f compose.prod.yaml --env-file .env.prod $(if $(wildcard .deployed),--env-file .deployed)
PUBLIC_HOST ?= localhost

prod-secrets:         ## write random local secrets to .env.prod (never committed)
	@test ! -f .env.prod || { echo ".env.prod exists already; keep it or move it away first"; exit 1; }
	@umask 077; { \
	  echo "APP_SECRET=$$(openssl rand -hex 32)"; \
	  echo "DATABASE_PASSWORD=$$(openssl rand -hex 24)"; \
	  echo "MERCURE_JWT_SECRET=$$(openssl rand -hex 32)"; \
	  echo "QUOTE_TOKEN_KEYS=k1:$$(openssl rand -hex 32)"; \
	  echo "RISK_LOCATION_SALT=$$(openssl rand -hex 32)"; \
	  echo "VALKEY_PASSWORD=$$(openssl rand -hex 32)"; \
	  echo "PUBLIC_HOST=$(PUBLIC_HOST)"; \
	  echo "MERCURE_COOKIE_NAME=__Secure-mercure_access_token"; \
	  echo "APP_CHAOS=$${APP_CHAOS:-0}"; \
	  echo "# A local run: the browser suite and k6 must not be throttled. Docker Desktop may show host"; \
	  echo "# traffic from any address, so nothing is limited here. Never set on a server."; \
	  echo "RATE_LIMIT_EXEMPT=0.0.0.0/0,::/0"; \
	} > .env.prod; echo "wrote .env.prod"

prod-build: wasm      ## build the frontend and the production image
	$(FE) pnpm build
	docker build -f infra/docker/prod.Dockerfile -t tarifkern-backend:prod .

prod-up: prod-build   ## start the production stack behind the TLS edge (https://$PUBLIC_HOST) and seed it
	$(PROD) up -d --wait
	ops/seed.sh

prod-smoke:           ## the live check a deploy must pass
	ops/smoke.sh https://$(PUBLIC_HOST)

prod-e2e:             ## the browser suite against the production stack (needs APP_CHAOS=1 in .env.prod)
	$(FE) E2E_BASE_URL=https://$(PUBLIC_HOST) pnpm exec playwright test

prod-down:            ## stop the production stack and drop its data volume
	$(PROD) down -v
