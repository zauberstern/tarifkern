Installing all 15 repos would ruin your workspace: several directly collide on slash commands, system prompts, and workflow hooks, burning context tokens and creating conflicting rules. The winning move is a **6-layer, zero-collision stack** where every tool owns one distinct job—and everything redundant or off-scope is ruthlessly cut.

---

## 1. Deep-Dive Triage of Every Repo (Primed for TarifKern)

| Repo | What It Actually Does (Dec 2026) | Verdict for TarifKern | Exact Reason & Conflict Check |
| --- | --- | --- | --- |
| **`mattpocock/skills`** | Engineering SDLC plugin: `grill-with-docs` (sharpens domain model, `GLOSSARY.md`, ADRs), `improve-codebase-architecture` (scans for deepening opportunities -> HTML report), `to-tickets` (tracer-bullet DAG), `implement` (`/tdd` + `/code-review`), `retro`. | **INSTALL (Primary SDLC Spine)** | Directly reinforces Ousterhout deep modules, ADR-first domain modeling, and vertical-slice TDD. **Conflicts with `gstack**`—use this, drop `gstack`. |
| **`DietrichGebert/ponytail` (v5)** | "Lazy senior dev" plugin using *The Ladder* (YAGNI → Reuse → Stdlib → Native → Dep → 1-Line → MVP) + session-start codebase map + `/ponytail-review` + `/ponytail-debt`. Benchmarked in Claude Code (39 tasks): **-53% code, -41% time, -26% cost, -45% output tokens, 98% risky-logic test coverage** (vs. 68% baseline). | **INSTALL (With 1 Architecture Override)** | Beats `karpathy-skills` via active codebase mapping, `/ponytail-review`, and debt tracking. **Critical guardrail:** override it in `CLAUDE.md` so it never YAGNIs your `deptrac.yaml` Hexagonal layers—apply Ponytail strictly *inside* each layer. |
| **`multica-ai/andrej-karpathy-skills`** | Single ~44-line behavioral ruleset (Think Before Coding, Simplicity First, Surgical Changes, Goal-Driven Execution). | **SKIP (Superseded by Ponytail v5)** | Heavy rule overlap with `ponytail` v5; stacking both wastes system-prompt tokens and causes duplicated instructions. |
| **`Graphify-Labs/graphify`** | Local deterministic `tree-sitter` AST knowledge graph (`pipx`/`uv` package `graphifyy`) + Leiden subsystem clustering across code, SQL, docs, and PDFs (`graphify-out/graph.html`, `GRAPH_REPORT.md`, `graphify query`, `graphify path A B`). Zero LLM cost for code; every edge tagged `EXTRACTED` vs `INFERRED`. | **INSTALL (Local CLI Only)** | Huge multiplier for TarifKern's polyglot graph (React → Mercure → Symfony → Domain Port → Rust WASM/FFI → PG 18 SQL + GDV PDFs). Skip the hosted Graphify MCP. |
| **`Leonxlnx/taste-skill` (v2.5.1)** | Anti-AI-slop frontend design skill (`design-taste-frontend`) for React/Tailwind/HTML with trade-matched palettes, clean **dashboards/tables/charts**, and real Chrome visual checks at **`1440 / 768 / 390`px** (catches off-center margins, edge-clipped text at 390px, contrast drops). | **INSTALL (UI Craft Layer)** | Built for dashboards, comparison tables, filters, and 390px phone verification—an exact match for TarifKern's mobile comparison UI. **Conflicts with `hallmark**`—pick one. |
| **`Nutlope/hallmark` (v2)** | Together AI anti-slop design skill with 50 material themes, `scripts/sloplint.mjs --render` across 8 widths, Wikimedia Commons credited photos, and fresh-context subagent visual review. | **SKIP (Or Audit-Only)** | Excellent for editorial landing pages, but overlaps directly with `taste-skill`. Only run `/hallmark audit` standalone if you later build a B2B SaaS marketing site. |
| **`JuliusBrussee/caveman` (v5.0)** | Modular 6-part token-compression engine: `trim-2` proxy (**42.9% cheaper sessions, 57.2% fewer cache writes, lossless recovery**), `caveman-browse` (**297-token** compressed a11y browser MCP vs Playwright MCP's 3,422 tokens), optional concise voice, and `Auto` router. | **INSTALL (Selective: `trim-2` + `caveman-browse` ON; `Auto` & `Voice` OFF)** | Massive multiplier for your $10 DeepSeek budget and Claude Max rate limits. Turn `Auto` OFF (you control Claude Max vs DeepSeek V4 Pro routing manually) and turn `Voice` OFF by default so German legal/ADR prose stays crisp. |
| **`tt-a1i/archify`** | Agent writes typed JSON → deterministic Node compiler emits a single interactive HTML/Inline-SVG diagram or one-page explainer where **every architecture node is pinned to exact file:line & commit**. | **INSTALL (Showcase Killer)** | Generates a commit-verified, clickable interactive architecture walkthrough of TarifKern's 5 Hexagonal modules + Mercure + Rust + PG 18 that you can ship straight to Silas in `README.md`. |
| **`garrytan/gstack`** | Full founder/team SDLC workflow (`/office-hours`, `/plan-ceo-review`, `/plan-eng-review`, `/review`, `/qa`, `/ship`, `/retro`, destructive guard). | **SKIP (Collides With `mattpocock/skills`)** | Strong workflow, but installing both `gstack` and `mattpocock/skills` causes direct command/trigger clashes (`/retro`, `/review`, planning flows). `mattpocock/skills` is sharper for DDD/Hexagonal architecture. |
| **`pola-rs/polars`** | Blazing-fast Rust DataFrame library (Python/Rust API). | **USE IN `scripts/seed_pipeline.py` ONLY** | Pair Polars + DuckDB offline to crunch Destatis *Zensus 2022*, BKA *PKS 2025*, `KOSTRA-DWD-2020`, and `423,941` OpenLegalData judgments in seconds. Zero runtime dependency. |
| **`netdata/netdata`** | 1-second full-stack container/DB/process observability with built-in ML anomaly detection + **local Streamable HTTP MCP** (`nd-mcp`). | **OPTIONAL OPS PROFILE (Day 6–7 Only)** | Put in `compose.ops.yaml` for load-testing FrankenPHP, Mercure, PG 18, and Valkey 8.1 at 1-second resolution without Prometheus/Grafana bloat. Keep MCP disconnected during Day 1–5 coding. |
| **`elastic/elasticsearch`** (+ `elastic/agent-skills`) | Search engine + official 32-skill Elastic pack (Dec 2026). | **HARD SKIP** | Violates TarifKern `[NG-03]` (single-engine PG 18 + `pgvector 0.8.7` + Outbox CDC). Only revisit if you cross 50M vectors. |
| **`public-apis/public-apis`** | Giant community README catalog of generic free APIs. | **HARD SKIP** | Noise. You already have authoritative German federal sources (BaFin, Destatis, BKA, DWD, BKG, GDV, OpenLegalData). |
| **`donnemartin/system-design-primer`** | Classic interview study repository. | **HARD SKIP** | Reference study material, not an agent tool; your `DESIGN.md` and DDIA/Ousterhout notes are two tiers deeper. |
| **`paperclipai/paperclip`** | Open-source AI-company org-chart server (Node + React + embedded Postgres) managing 20+ autonomous agents via heartbeats, budgets, and approvals. | **HARD SKIP (Revisit Post-MVP)** | Built to run multi-agent companies, not a single-engineer architectural sprint; its own reviews explicitly advise a tight coding harness instead. |

---

## 2. Your Final Zero-Collision Elite Workspace Stack

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Layer 1 — Code Intelligence & Graph (Zero MCP Bloat)                       │
│   • Native Claude Code LSPs: php-lsp (intelephense) + typescript-lsp (TS5) │
│   • Local AST Graph: Graphify CLI (graphifyy) -> cross-lang PHP/Rust/SQL   │
│   • Live Framework Docs: context7@claude-plugins-official (deferred)       │
├────────────────────────────────────────────────────────────────────────────┤
│ Layer 2 — SDLC, Minimalism & Visual Architecture                           │
│   • Workflow Spine: mattpocock/skills (grill-with-docs, to-tickets, tdd)   │
│   • Anti-Bloat Inside Layers: ponytail v5 (overridden by deptrac.yaml)     │
│   • Source-Backed Interactive Diagrams: tt-a1i/archify                     │
├────────────────────────────────────────────────────────────────────────────┤
│ Layer 3 — Token Compression, UI Craft & Browser Verification               │
│   • Token & Context Hygiene: caveman v5 (trim-2 ON, Auto OFF, Voice OFF)   │
│   • Lightweight Browser Inspection: caveman-browse (297 tokens vs 3,422)   │
│   • Anti-Slop Frontend Craft: Leonxlnx/taste-skill v2.5.1 (1440/768/390px) │
├────────────────────────────────────────────────────────────────────────────┤
│ Layer 4 — Dual-Engine Proposer/Critic & Deterministic Mechanical Gates     │
│   • Proposer: Claude Max (Opus/Sonnet) in isolated git worktrees           │
│   • Blind Adversarial Critic: ds-critic -> DeepSeek V4 Pro (1M context)    │
│   • Grunt Work / Bulk ETL & Tests: ds-claude -> DeepSeek Flash             │
│   • Hard Gates: PreToolUse gate-lock + PostToolUse (<300ms) + Stop verify  │
│     (Deptrac --fail-on-uncovered, PHPStan L10, Infection >=95% MSI,        │
│      dependency-cruiser, Biome, cargo clippy, Rust<->PHP 10k diff-fuzz)    │
├────────────────────────────────────────────────────────────────────────────┤
│ Layer 5 — Offline German Data ETL & On-Demand Load-Test Telemetry          │
│   • scripts/seed_pipeline.py: Polars + DuckDB (BaFin/Zensus/PKS/KOSTRA/OLD)│
│   • compose.ops.yaml: Netdata 1s collector + local nd-mcp   │
└────────────────────────────────────────────────────────────────────────────┘

```

---

## 3. Exact Step-by-Step Workspace Bootstrap Instructions

Run these commands once on your machine (`MacBook Air M2` or `kartik-hq`) to assemble the exact stack with zero conflicts.

### Step 1 — Host Binaries (LSPs, Graphify, Caveman Browse, Polars/DuckDB)

```bash
# 1. Native LSP servers (pin TypeScript 5 so tsserver stays intact)
npm install -g intelephense typescript@5 typescript-language-server

# 2. Graphify local AST graph CLI (note double-y package name: graphifyy)
uv tool install graphifyy   # or: pipx install graphifyy

# 3. Caveman-browse (297-token Playwright MCP replacement; requires Go + Chrome)
go install github.com/JuliusBrussee/caveman-browse/cmd/caveman-browse@latest

# 4. Offline German data ETL tools (isolated Python env in repo later)
uv venv .venv && source .venv/bin/activate
uv pip install polars duckdb scikit-learn fastembed

```

### Step 2 — Install the Curated Claude Code Plugins & Skills (Zero Overlap)

Launch `claude` interactively and run **only** these installs:

```text
# Core senses (LSP + live late-2026 framework docs)
/plugin install php-lsp@claude-plugins-official
/plugin install typescript-lsp@claude-plugins-official
/plugin install context7@claude-plugins-official

# SDLC engineering spine (grilling, architecture deepening, tracer-bullet TDD)
/plugin install mattpocock-skills@claude-plugins-official

# Lazy senior dev minimalism (inside layers) + review/debt ledger
/plugin marketplace add DietrichGebert/ponytail
/plugin install ponytail@ponytail

# Anti-slop React/Tailwind UI + 1440/768/390px browser checks
/plugin marketplace add Leonxlnx/taste-skill
/plugin install taste-skill@taste-skill

/reload-plugins

```

Then from your regular shell inside the `tarifkern/` project root, wire **Archify**, **Graphify**, **Caveman (`trim-2` + `browse` only)**, and register `caveman-browse`:

```bash
# Commit-pinned interactive architecture diagrams
npx skills add tt-a1i/archify -g

# Register local Graphify skill for this repo only
graphify install --project

# Install Caveman v5 local proxy, then disable Auto & Voice so your routing & prose stay clean
npx caveman@latest init
caveman off auto
caveman off voice
caveman status   # verify trim-2 (read less) is ON

# Register 297-token caveman-browse MCP (replaces heavy Playwright MCP)
claude mcp add caveman-browse -- "$(go env GOPATH)/bin/caveman-browse"

```

### Step 3 — Configure the `mattpocock` Repo Anchor & Ponytail Architecture Override

1. Inside `claude` in `tarifkern/`, run `/setup-matt-pocock-skills` once and point it to **local markdown tickets** (`docs/tickets/`) and **`docs/adr/` + `docs/GLOSSARY.md**` (avoids GitHub issue chatter).
2. Add this exact **Conflict-Resolution Block** to your root `CLAUDE.md` (keeping total `CLAUDE.md` under 100 lines):

```markdown
## Tool & Skill Precedence (Non-Negotiable)
1. **Hexagonal Architecture > Ponytail YAGNI:** `deptrac.yaml` boundaries (`Domain/`, `Application/`, `Infrastructure/`, `Presentation/`, Ports, Value Objects) are mandatory structural invariants—NEVER collapse or YAGNI them. Apply Ponytail's Ladder strictly *inside* each layer to prevent internal bloat and shallow pass-through wrappers.
2. **Mechanical Gates > Agent Prose:** Never modify `deptrac.yaml`, `phpstan.neon`, `biome.json`, `.dependency-cruiser.cjs`, or `scripts/hooks/*`, and never add `@phpstan-ignore`. Fix the code or contract.
3. **Navigation Order:** Query `graphify-out/graph.json` or LSP hover/references BEFORE grepping files. Refresh via `graphify .` after merging each vertical slice.
4. **UI Standard:** All frontend screens under `frontend/src/` must pass `taste-skill` visual checks at `1440px`, `768px`, and `390px` (zero clipped text, zero horizontal scroll, zero `dangerouslySetInnerHTML`).

```

### Step 4 — Lock Down Your Mechanical Gates (`.claude/settings.json` + Anti-Cheat Hook)

Use `$CLAUDE_PROJECT_DIR` absolute paths so hooks never break in subdirectories, keep `PostToolUse` under 300ms, and block Claude from editing your own quality gates via `PreToolUse`:

```json
{
  "permissions": {
    "deny": [
      "Read(./.env)",
      "Read(./.env.local)",
      "Edit(./.env*)",
      "Bash(rm -rf *)",
      "Bash(git push --force*)",
      "Bash(git reset --hard*)"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/scripts/hooks/pre-edit-gatelock.sh", "timeout": 5 }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/scripts/hooks/post-edit-fast.sh", "timeout": 10 }
        ]
      }
    ],
    "Stop": [
      {
        "matcher": "",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/scripts/hooks/stop-verify.sh", "timeout": 90 }
        ]
      }
    ]
  }
}

```

* **`pre-edit-gatelock.sh`:** Rejects with exit code `2` if `file_path` matches `deptrac.yaml|phpstan.neon|biome.json|.dependency-cruiser.cjs|.claude/settings.json|scripts/hooks/` unless `ALLOW_GATE_EDIT=1` is explicitly exported by you.
* **`post-edit-fast.sh` (<300ms):** Runs `php -l` on `.php` files or `npx biome check --write` on `.ts/.tsx` files—fast syntax/formatting hygiene without running slow full-project analysis mid-refactor.
* **`stop-verify.sh`:** Checks `stop_hook_active == true` → exits `0`; scans `git diff` for newly added `@phpstan-ignore` (fails with exit `2` if found); runs `make arch static test-fast` (`deptrac --fail-on-uncovered` + `depcruise` + `phpstan` L10 + `tsc` + `biome` + `phpunit` + `vitest`), exiting `2` on any failure so Claude fixes it before returning control.

---

## 4. Your Elite Execution Rhythm (How the Orchestra Plays Together)

1. **Frame & Lock Each Vertical Slice (`Claude Max`):**
Run `/grill-with-docs` on the next slice of `DESIGN.md` to update `docs/GLOSSARY.md` and emit a tight ADR, then `/to-tickets` to carve 3–5 tracer-bullet sub-tasks.
2. **Build in an Isolated Worktree (`claude -w slice-N`):**
Execute `/implement` with `/goal make verify passes with 0 Deptrac/PHPStan errors and Infection covered MSI >= 95%`. Ponytail keeps internal methods tight and forces tests on risky branches; `trim-2` keeps your context lean; `Stop` hook enforces every architectural & static gate mechanically.
3. **Parallel Grunt Work (`ds-claude deepseek-flash[1m] -w etl-data`):**
While Claude Max builds PHP/Rust core slices, DeepSeek Flash runs in a second terminal writing your Polars + DuckDB offline German data pipeline (BaFin 2025, Destatis Zensus 2022, BKA PKS 2025, KOSTRA-DWD-2020, GDV June 2026 VHB/VGB, OpenLegalData BGH/OLG judgments).
4. **Triple-Layer Adversarial Audit Before Merging:**
* Run `/ponytail-review` (reads touched code + callers, not just the diff).
* Pipe `git diff main...HEAD | ds-critic` to **DeepSeek V4 Pro** (completely blind to Claude Max's reasoning) to hunt subtle consumer-input, tax-rounding, SQL-race, or worker-bleed flaws.
* run `/improve-codebase-architecture` (Matt Pocock's deepening audit) to collapse any shallow wrappers before they calcify.


5. **UI Polish & Live Visual Proof:**
Invoke `taste-skill` (`design-taste-frontend`) to build and browser-audit the React 19 + Tailwind v4 UI at `1440 / 768 / 390`px, using `caveman-browse` for compact accessibility-tree inspection during debugging.
6. **Showcase Artifacts & 1-Second Telemetry Proof:**
* Refresh `graphify .` so your repo knowledge graph is 100% current.
* Run **Archify** against the final commit to generate an interactive, source-linked HTML/SVG architecture diagram (`docs/architecture.html`) where Silas can click any Hexagonal module, Mercure SSE flow, Rust WASM/FFI kernel, or PG 18 `WITHOUT OVERLAPS` constraint and view the exact pinned PHP/SQL source lines.
* Spin up `docker compose -f compose.yaml -f compose.ops.yaml up -d` (Netdata) during your final load test to verify 1-second container CPU/RAM/PostgreSQL/Valkey telemetry and capture real p50/p95/p99 numbers for your README.
