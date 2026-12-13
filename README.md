# TarifKern

Comparison engine for German household contents, residential building and personal liability insurance. An engineering showcase: all carriers and prices are simulated, and this is not a licensed insurance intermediary.

**Status: scaffold.** The stack boots, the quality gates run and bite, public German data is ingested, and one end-to-end path works (browser → API → queue → consumer → Mercure → browser, plus the WASM kernel). Product features start with `docs/tickets/0001`.

## Quick start

Needs Docker, pnpm, Rust (rustup), uv and jq.

```bash
make bootstrap   # dependencies, images, WASM, frontend build, Claude Code plugins
make verify      # every gate, including the browser test
make data        # fetch public data (about 120 MB), stage it, test it
make seed        # load it into PostgreSQL
```

Then open http://localhost:8080.

## What is where

| Path | Content |
|---|---|
| `DESIGN.md` | Specification (revision 3) |
| `docs/adr/` | Decisions, including two the review overturned |
| `docs/history/` | The review that led to revision 3 |
| `docs/tickets/` | Next work, in order |
| `backend/` | PHP 8.5, Symfony 7.4, hexagonal layers |
| `rust-kernel/` | Loss simulation; identical results on native and WASM |
| `frontend/` | React 19, Tailwind 4 |
| `scripts/` | Data pipeline, Claude Code hooks, FFI spike |
| `tests/gates/` | Self-tests that prove each gate can fail |

## Data and licences

`scripts/data_manifest.toml` lists every source with licence and attribution. Raw data never enters the repository. Sources: BaFin complaints statistics 2025, BKA police crime statistics 2025, DWD KOSTRA-DWD-2020 (CC BY 4.0), Zensus 2022 grids, OpenStreetMap-derived postcode areas (ODbL), GDV model wordings (© GDV). The 2026/2027 building-value factors come from a secondary source and are labelled as such.
