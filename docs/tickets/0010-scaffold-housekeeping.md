# 0010 Housekeeping from the scaffold

- Run `/setup-matt-pocock-skills` once inside Claude Code and point it at `docs/tickets/`, `docs/adr/`, `docs/GLOSSARY.md`.
- Run `/plugin configure ponytail@ponytail` (four options unset).
- Locate a primary source (GDV or Destatis) for the 2026/2027 building-value factors; until then they stay `source_quality = 'secondary'`.
- Production image: multi-stage build without dev tools, pcov and FFI; `APP_ENV=prod`; real secrets.
- CI: run `make verify` on push once a remote exists.
- k6 load profile in `ops/` to measure the SLO targets in DESIGN Stage 1.
- Worker isolation probe (INV-11): test that `PostgresConnection` and `ValkeyConnection` are reset between worker iterations.
