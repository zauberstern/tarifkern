# TarifKern in production: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship TarifKern to one Hetzner VM through a single, signed, self-verifying GitHub Actions pipeline, with chaos switches scoped per visitor.

**Architecture:** Per-visitor chaos travels with each search and bind as data, so the simulator reads it from the request instead of shared Valkey state. The production stack gains a Caddy TLS edge, a Valkey password, resource limits and an image reference from the environment. On-server scripts (`ops/`) do setup, seeding, deploy-with-rollback and the smoke test; the workflow only builds, signs and calls them.

**Tech Stack:** Symfony 7.4 / FrankenPHP, Docker Compose, Caddy 2, GitHub Actions, GHCR, Sigstore attestations, bash.

**Spec:** `docs/superpowers/specs/2026-12-16-production-design.md`

## Global Constraints
- Everything in `CLAUDE.md` holds: layers fixed, gate files untouched, no suppressions, money in cents, German UI, no personal data outside `policyholders`.
- `make verify` stays green; `make prod-up` (localhost) keeps working.
- No secret value ever in the repository, a workflow file, or a log. Server secrets are generated on the server.
- Workflow actions pinned to full commit SHAs with the version in a trailing comment; per-job least-privilege `permissions`.
- Chaos cookie: name `tk_visitor`, 128-bit random hex, `HttpOnly`, `SameSite=Strict`, `Secure` when the request is HTTPS, path `/api`. Switch TTL 1800 s.
- Production hostname comes from `PUBLIC_HOST`; default for a bare IP is `<a-b-c-d>.sslip.io`.
- Mercure cookie in production: `__Secure-mercure_access_token`.

## Review Focus
1. A visitor with `flaky` on a carrier must not open that carrier's shared circuit breaker for everyone else.
2. A search with chaos on must never be served from, or written to, the shared quote cache or singleflight.
3. The Caddy edge must not buffer or time out Mercure streams (quotes must arrive incrementally over HTTPS).
4. A deploy whose new containers never become healthy must still roll back (not only a failed smoke test).
5. The first deploy on an empty database must seed before the smoke test; later deploys must not re-seed unless the seed digest changed.

---

### Task 1: Chaos switches per visitor

**Files:**
- Modify: `backend/src/Application/Chaos/ChaosSwitchboard.php`, `backend/src/Infrastructure/Valkey/ValkeyChaosSwitchboard.php`, `backend/src/Presentation/Http/ChaosController.php`, `backend/src/Simulator/CarrierEndpoint.php`, `backend/src/Infrastructure/Insurer/HttpCarrierGateway.php`, the quote-search request/message/handler path (`backend/src/Application/QuoteSearch/*`, `backend/src/Presentation/Http/QuoteSearchController.php`), the bind/outbox path that calls the simulator's bind endpoint.
- Test: `backend/tests/Integration/ChaosPerVisitorTest.php`; existing `CarrierMeshTest`, `frontend/e2e/chaos.serial.spec.ts`, `bind.api.spec.ts`, `search.api.spec.ts` stay green (adapt only how they obtain a visitor cookie).

**Interfaces:**
- Produces: `ChaosSwitchboard::modesFor(string $visitorId): array<string,string>` (active modes only), `set(string $visitorId, string $carrier, string $mode)`; a value object `ChaosProfile` (carrier → mode, empty = no chaos) carried on the search message and the bind outbox payload; HTTP header `X-Sim-Chaos: <mode>` on gateway → simulator requests. The simulator takes the mode from that header only (it no longer reads Valkey).

- [ ] **Step 1: Write failing integration tests** in `ChaosPerVisitorTest`:
  - `testOneVisitorsFlakyCarrierStillQuotesForAnotherVisitor` — visitor A sets `nordlicht=flaky`; a search without A's cookie gets nordlicht quotes; A's search reports nordlicht degraded.
  - `testChaoticSearchesNeitherReadNorWriteTheSharedCache` — a cached clean result exists; A's chaotic search for the same risk is a fresh fan-out; afterwards a clean search still gets the clean cached result.
  - `testChaoticFailuresDoNotOpenTheSharedBreaker` — A's flaky searches past the breaker threshold; a clean search still calls nordlicht.
  - `testSwitchesExpire` — key TTL is 1800 s (assert TTL on the Valkey key, no sleeping).
  - `testChaosEndpointsSetTheVisitorCookie` — first `GET /api/v1/chaos` sets `tk_visitor` with the attributes from Global Constraints; `PUT` acts only on that visitor.
- [ ] **Step 2:** Run `docker compose exec -T app vendor/bin/phpunit --filter ChaosPerVisitorTest` — Expected: FAIL.
- [ ] **Step 3: Implement.** Valkey hash `chaos:visitor:{id}` with `EXPIRE 1800` on every set. The search controller reads `tk_visitor` (no cookie → empty profile) and puts the profile on the search; the canonical search key / singleflight / complete-result cache use the unchanged key for an empty profile and are bypassed for a non-empty one; the gateway skips cache reads/writes and breaker recording for carriers with a mode, and sends `X-Sim-Chaos`. Bind: capture the visitor's mode for the bound carrier into the outbox payload at bind time; the outbox sends it as the header.
- [ ] **Step 4:** The new tests, `CarrierMeshTest`, then `make test arch static mutation` and `make e2e` — Expected: all green.
- [ ] **Step 5: Commit** `feat: chaos switches belong to the visitor who set them`.

### Task 2: Production stack and on-server scripts

**Files:**
- Create: `infra/caddy/Caddyfile.edge`, `ops/server-setup.sh`, `ops/deploy.sh`, `ops/seed.sh`, `ops/smoke.sh`
- Modify: `compose.prod.yaml`, `.env.prod.example`, `Makefile` (`prod-secrets` writes the new values; `prod-up` seeds via `ops/seed.sh`; new `prod-smoke`), Valkey connection + Messenger DSN to use `VALKEY_PASSWORD`.

**Interfaces:**
- Consumes: Task 1's behaviour unchanged by the stack.
- Produces (used by Task 3): `ops/deploy.sh <image-ref@digest>` run on the server in `/srv/tarifkern`: records the current image in `.deployed`, writes the new ref, `docker compose up -d --wait --wait-timeout 180`, `ops/seed.sh`, `ops/smoke.sh https://$PUBLIC_HOST`; on any failure restores the previous ref, `up -d --wait`, exits 1. `ops/smoke.sh <origin>` exits 0/1. `ops/seed.sh` loads `seed/static/*.sql` and `seed/out/*.sql` from `/srv/tarifkern/seed` only when `sha256` of their concatenation differs from the digest in table `deploy_meta(key text primary key, value text)` (created by the script, not in `init.sql`), then records it. `ops/server-setup.sh` (idempotent, run as root once): Docker Engine + compose plugin from Docker's apt repo, user `deploy` (docker group, `authorized_keys` from stdin), `PasswordAuthentication no`, `PermitRootLogin prohibit-password`, unattended-upgrades, 2 GB swap, `/srv/tarifkern` owned by deploy, generate `.env.prod` there if missing (same values as `make prod-secrets` plus `VALKEY_PASSWORD`, `PUBLIC_HOST` from `$1`, `APP_CHAOS=1`, `MERCURE_COOKIE_NAME=__Secure-mercure_access_token`), `chmod 600`.

- [ ] **Step 1:** `compose.prod.yaml`: service `edge` (`caddy:2.10-alpine` pinned by digest) publishing 80/443, volumes for Caddy data/config, mounting `Caddyfile.edge`; `app` no longer publishes ports; `image: ${IMAGE:-tarifkern-backend:prod}` on backend services; `valkey` with `--requirepass ${VALKEY_PASSWORD}` and a healthcheck using it; `deploy.resources.limits` (memory/cpus) on every service sized for 4 GB / 3 vCPU with Postgres and app favoured; worker replicas 2 on the server profile is acceptable if memory demands it (state the numbers in the commit).
- [ ] **Step 2:** `Caddyfile.edge`: site `{$PUBLIC_HOST}` reverse-proxying to `app:80` with `flush_interval -1` and no read/write timeout for `/.well-known/mercure*`; HSTS `max-age=31536000; includeSubDomains`; `PUBLIC_HOST=localhost` uses Caddy's internal CA so the local run works.
- [ ] **Step 3:** The four `ops/` scripts, `set -euo pipefail`, shellcheck-clean (`docker run --rm -v "$PWD:/mnt" koalaman/shellcheck:stable ops/*.sh`). `smoke.sh`: `GET /api/v1/health/live` 200; `GET /` 200 with `Content-Security-Policy` header; `GET /house/furniture.glb` 200; `POST /api/v1/quotes/searches` for PLZ 60311 (same body as the README walkthrough) then read the events (stream or `eventsUrl` log) until `quote_complete` with ≥ 1 `quote`, within 10 s.
- [ ] **Step 4: Verify locally:** `make prod-secrets` (fresh), `PUBLIC_HOST=localhost make prod-up`, `ops/smoke.sh https://localhost` (with `--insecure` allowed only for localhost) → exit 0; `make prod-e2e` against it → green; then simulate a failed deploy: `ops/deploy.sh tarifkern-backend:does-not-exist` → exit 1 and the old image still serves (`smoke.sh` 0). `make verify` green.
- [ ] **Step 5: Commit** `feat(ops): TLS edge, hardened prod stack, deploy with rollback`.

### Task 3: The pipeline

**Files:**
- Create: `.github/workflows/pipeline.yml`, `.github/actions/setup/action.yml`, `.github/dependabot.yml`
- Delete: `.github/workflows/verify.yml`
- Modify: `README.md` (one short "Pipeline" section with the badge and the live URL placeholder `https://tarifkern.example` to be filled in at go-live).

**Interfaces:**
- Consumes: `ops/deploy.sh`, `ops/smoke.sh`, seed layout from Task 2.
- Produces: repository secrets/vars the go-live step must create: secrets `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`; variables `DEPLOY_HOST`, `PUBLIC_HOST`; environment `production`.

- [ ] **Step 1:** Composite action `setup`: checkout is done by the caller; installs pnpm (version from `frontend/package.json` `packageManager`), Node 24 with pnpm cache, uv, Rust toolchain from `rust-kernel/rust-toolchain.toml`, wasm-pack 0.15.1 and cargo-audit via a cached `cargo install`; restores `data/` cache keyed on `scripts/data_manifest.toml`; runs `scripts/bootstrap.sh`, `make data seed`.
- [ ] **Step 2:** `pipeline.yml` jobs exactly as the spec's table: `static`, `test`, `mutation`, `e2e` in parallel (e2e uses `pnpm exec playwright test --workers=1` via a `PLAYWRIGHT_WORKERS` env or Makefile variable — not by editing `playwright.config.ts`), uploads Playwright results on failure; `image` (needs all four): builds WASM + frontend, `docker/build-push-action` with `push: true`, tags `ghcr.io/${{ github.repository }}:${{ github.sha }}` and `:main` on main, `provenance: mode=max`, `sbom: true`, then `actions/attest-build-provenance` with `push-to-registry: true`; uploads `seed/` as an artifact; outputs the digest. `deploy` (needs image, `if: github.ref == 'refs/heads/main'`, `environment: {name: production, url: https://${{ vars.PUBLIC_HOST }}}`, `concurrency: production`): rsyncs `compose.prod.yaml`, `infra/caddy/Caddyfile.edge`, `infra/postgres/init.sql`, `ops/`, and the seed artifact to `/srv/tarifkern`, then `ssh deploy@$DEPLOY_HOST /srv/tarifkern/ops/deploy.sh ghcr.io/...@<digest>`. Top-level `permissions: contents: read`; `concurrency: pipeline-${{ github.ref }}` cancelling superseded PR runs only.
- [ ] **Step 3:** Pin every action to a full SHA (resolve with `gh api repos/<owner>/<action>/commits/<tag> --jq .sha`), version in a trailing comment. `dependabot.yml`: weekly, grouped, for `github-actions`, `composer` (`/backend`), `npm` (`/frontend`), `cargo` (`/rust-kernel`).
- [ ] **Step 4: Verify:** `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest` → no findings; `make verify` green.
- [ ] **Step 5: Commit** `ci: one pipeline from push to a verified, signed, live deploy`.

### Task 4: Go live (controller, with the owner)
Not a subagent task: needs the server IP and outward-facing actions.
- [ ] Create the public repo `zauberstern/tarifkern`, push `main` and `production` branch; open nothing else.
- [ ] Server: `ssh root@<ip> 'bash -s' < ops/server-setup.sh <ip-dashes>.sslip.io` with the CI deploy public key on stdin; generate the CI deploy key pair locally into a temp dir, set `DEPLOY_SSH_KEY` from the file without printing it, delete the private key file.
- [ ] Set secrets/variables, merge `production` into `main`, push, watch the first run; open the live URL and walk the README demo incl. chaos in two browsers; update the README live URL.
