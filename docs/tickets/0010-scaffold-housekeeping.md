# 0010 Housekeeping from the scaffold

- Run `/setup-matt-pocock-skills` once inside Claude Code and point it at `docs/tickets/`, `docs/adr/`, `docs/GLOSSARY.md`.
- Run `/plugin configure ponytail@ponytail` (four options unset).
- Locate a primary source (GDV or Destatis) for the 2026/2027 building-value factors; until then they stay `source_quality = 'secondary'`.
- Production image: multi-stage build without dev tools, pcov and FFI; `APP_ENV=prod`; real secrets.
- CI: run `make verify` on push once a remote exists.
- k6 load profile in `ops/` to measure the SLO targets in DESIGN Stage 1.
- Worker isolation probe (INV-11): test that `PostgresConnection` and `ValkeyConnection` are reset between worker iterations.

## Status at v1.0.0

- Production image: done. `infra/docker/prod.Dockerfile` (no dev dependencies, pcov, FFI or Composer; unprivileged user; opcache without timestamp checks, preload) and `compose.prod.yaml` (read-only root, secrets only from the environment, nothing mounted from the host). `make prod-up`, then `make prod-e2e` runs the whole browser suite against it.
- k6 and stream timing: done. `ops/k6/` (search and bind acceptance), `ops/load/stream_timing.mjs` (what a browser waits for, on the Mercure stream). Numbers in README.md.
- Worker isolation probe: done. `backend/tests/Integration/WorkerIsolationTest.php` covers PostgreSQL and Valkey; proven to fail when a reset is removed.
- CI: workflow written (`.github/workflows/verify.yml`); inactive until a remote exists.
- Primary source for the 2026/2027 building-value factors: still open. The renewal auditor labels them as secondary.
- `/setup-matt-pocock-skills`, `/plugin configure ponytail@ponytail`: still open (interactive, need you in Claude Code).
