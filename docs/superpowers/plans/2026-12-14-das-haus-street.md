# "Das Haus", second pass: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put euros into the house (notes at the thing at risk, a caption, a ten-year ledger),
let the person switch off rooms they don't have, light each room as far as the tariff pays, and
rebuild the scene as a textured Frankfurt street at dusk without visible defects.

**Architecture:**
- Pure money logic goes in `src/kernel` with unit tests: stakes, light level, compare in cents,
  owned set, chunked ledger. Copy lives in `src/ui` (props only). `src/app` wires state and the
  URL.
- The house page's own UI moves into a lazy chunk. The street is a lazy module added to the scene
  after the house is ready. Textures are WebP maps loaded with `createImageBitmap`.
- Notes are DOM pinned to projected anchors, like the labels, so they also work over the stills.

**Tech Stack:** three 0.187 (plain imports), React 19, Vite, Vitest, Playwright, Biome,
dependency-cruiser.

**Spec:** `docs/superpowers/specs/2026-12-14-das-haus-street-design.md`. It builds on
`docs/superpowers/specs/2026-12-14-das-haus-redesign-design.md`, which still binds where the new
spec is silent.

**Branch:** `das-haus-redesign`. The first redesign's commits are on it; this plan continues there.

## Global Constraints

- **Layering:**
  - `src/ui` imports only ui and npm, props only.
  - `kernel` and `transport` never import ui or app.
  - No suppressions; gate files are not edited except `scripts/bundle-budget.mjs` lines this plan
    names.
- **Copy and layout:** German copy; works at 390, 768 and 1440 px; axe clean in light and dark.
- **Money:**
  - Integer cents end to end.
  - Whole euros only at formatting, through `formatEuros` (half-even, signed, "1.200 €",
    "−40 €").
  - Never `formatCents` in notes, the caption or the ledger.
  - Every euro on screen traceable to a verdict, the example claim or the premium. No per-room
    premium share, ever.
- **Example claims:** called "Beispielschaden" in the legend whenever a note or the caption is
  visible.
- **Household value:** `householdValueCents = livingAreaSqm × 65_000` on every house verdict
  request, the proof panel's single verdict and the batch calls included.
- **Owned switches and URL:** "Fahrrad" → flur, "Laptop unterwegs" → cafe, "Keller genutzt" →
  keller. URL `?hat=` lists the owned switched rooms; absent = all owned; `?hat=` (empty) = none
  of the three.
- **Batch limits:** at most 7 claims per batch call, both tariffs in each call; no new
  endpoints.
- **Budgets** (gzip, `scripts/bundle-budget.mjs`):
  - unchanged: entry ≤ 125 kB; `HouseScene` ≤ 180 kB; model + sky ≤ 600 kB; stills ≤ 400 kB;
  - new: `HousePage` chunk ≤ 40 kB; `HouseStreet` chunk ≤ 30 kB; house textures ≤ 450 kB.
- **Rendering:**
  - Render on demand: no frame at rest.
  - The quality governor and "software renderer starts low" stay.
  - The low tier: no normal maps, no transmission.
  - Animated median frame gap on the M2 at 390 px with CPU ×4 ≤ 17 ms.
- **Assets:**
  - CC0 only (Poly Haven, ambientCG, Kenney), each credited in `public/house/CREDITS.md`.
  - Downloads go to their own empty directory in the scratchpad; Python reads them with `-I`.
- **Commits:** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push or
  merge.

## Review Focus

1. **Phone at 390 px with a room focused:** exactly one note shows, inside the scene box, not
   covering that room's label. Unfocused: no notes, the caption below. *(Task 9 e2e)*
2. **Deductible above 0:** a COVERED room is fully lit, and its note names the deductible ("zahlt
   4.850 € nach 150 € Selbstbeteiligung"). It never reads as dimmed or limited. *(Task 2 unit,
   Task 9 e2e with deductible 15 000)*
3. **A seed with more than seven events in ten years:** every event is priced (no event carried by
   the household for lack of a verdict), and the ledger sums equal `totals`. *(Task 4 unit with
   12 events)*
4. **All three switches off, or a rival that closes nothing owned:**
   - the compare line says "Für das, was Sie haben, zahlt … nicht mehr als …";
   - the toggle is disabled;
   - no caption shows;
   - no room is lit falsely.

   *(Task 3 e2e)*
5. **Textures, or the street module, fail to load (404):**
   - the house still renders with flat colours and on its old ground;
   - no console error reaches the page;
   - no stills fallback is triggered for a texture failure alone.

   *(Task 7 and Task 8 e2e)*

---

### Task 1: The house page as its own chunk

**Files:**
- Create: `frontend/src/app/HousePage.tsx` (default export)
- Modify: `frontend/src/app/ResultsScreen.tsx`, `frontend/scripts/bundle-budget.mjs`
- Test: `frontend/e2e/house.spec.ts`, budget run

**Interfaces:**
- Produces: `HousePage(props: { risk: RiskPayload; quotes: readonly Quote[]; complete: boolean; calm: boolean; sceneOk: boolean })` (`complete`: all quotes are in; ruled in T1).
  - Everything the house view renders today moves in here: useHouse, useHouseYears, the compare
    controls, HouseView, stills, scene, years.
  - `ResultsScreen` renders `lazy(() => import("./HousePage"))` inside a `Suspense` whose fallback
    is a box with the same reserved size as the scene box.
- Produces: budget line `{ name: "house page", pattern: /^HousePage-.*\.js$/, maxGzip: 40_000 }`.

- [ ] **Step 1: Add an e2e assertion** to the main house test: after switching to "Ihr Zuhause",
      the layout shift measured with a `PerformanceObserver('layout-shift')` from the switch click
      until `data-ready` is ≤ 0.01.
- [ ] **Step 2: Run** `pnpm exec vite build && pnpm exec playwright test e2e/house.spec.ts
      --project=desktop-1440`.
      Expected: PASS today (a regression guard, not RED; record it in the ledger).
- [ ] **Step 3: Move** the house view into `HousePage.tsx`, lazy-load it, and add the budget line.
- [ ] **Step 4: Run** `pnpm exec vite build && node scripts/bundle-budget.mjs` and the house e2e
      at three widths (`--workers=2`).
      Expected: all budgets ok; entry ≤ 112 kB; 25 passed.
- [ ] **Step 5: Commit** `refactor(house): the house page loads on its own`.

### Task 2: Stakes, light and euros (kernel + format)

**Files:**
- Create: `frontend/src/kernel/houseStake.ts`
- Modify: `frontend/src/ui/format.ts`, `frontend/src/ui/text.ts`
- Test: `frontend/tests/houseStake.test.ts`, `frontend/tests/format.test.ts`

**Interfaces:**
- Produces:
  - `formatEuros(cents: number): string`: half-even to whole euros, de-DE grouping, U+2212 minus
    for negatives, e.g. `formatEuros(120_000) === "1.200 €"`, `formatEuros(-4_050) === "−40 €"`,
    `formatEuros(4_950) === "50 €"` (49.5 rounds to 50), `formatEuros(4_850) === "48 €"`
    (48.5 rounds to 48).
  - `type Stake = { amountCents: number; payoutCents: number | null; deductibleCents: number;
    kind: "paid" | "partial" | "cut" | "none" | "open" }`
  - `stake(claim: HouseClaim, painted: Painted, deductibleCents: number): Stake`. The kind:
    - `paid`: COVERED with `payout ≥ amount − deductible`;
    - `partial`: LIMITED, or COVERED below that;
    - `cut`: REDUCTION_POSSIBLE;
    - `none`: NOT_COVERED;
    - `open`: UNDETERMINED or null.
  - `lightLevel(s: Stake): number` in 0..1:
    - `paid` 1;
    - `partial`: `payout / max(amount − deductible, 1)`, clamped;
    - `cut` 0.6;
    - `none` and `open` 0.
  - `HOUSEHOLD_VALUE_PER_SQM_CENTS = 65_000` and `householdValueCents(areaSqm: number): number`.
  - In `text.ts`: `PERIL_SHORT: Record<string, string>` = `{ sturm_hagel: "Sturm",
    einbruchdiebstahl: "Einbruch", brand: "Brand", fahrraddiebstahl: "Fahrrad",
    leitungswasser: "Leitungswasser", elementar: "Starkregen" }`.
  - `noteLines(peril: string, s: Stake): string[]`. Copy is exact:
    - paid with deductible 0: `"Starkregen 5.000 € · zahlt 5.000 €"`;
    - paid with deductible > 0: `"… · zahlt 4.850 € nach 150 € Selbstbeteiligung"`;
    - partial: `"Leitungswasser 4.000 € · zahlt 2.500 €"`;
    - cut: `"Brand 6.000 € · zahlt bis 6.000 €, Kürzung möglich"`;
    - none: `"Fahrrad 1.200 € · zahlt 0 €"`;
    - open: `"Brand 6.000 € · nicht entschieden"`.

- [ ] **Step 1: Write the failing tests**:
  - each `formatEuros` example above;
  - `stake`/`lightLevel` for each kind, including COVERED with deductible 15 000 on a
    500 000 claim → kind `paid`, level 1 (Review Focus 2);
  - underinsured COVERED at 350 000 of 500 000 → `partial`, level 0.7;
  - `noteLines` exact strings for all six cases;
  - `householdValueCents(60) === 3_900_000`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseStake.test.ts tests/format.test.ts`.
      Expected: FAIL (module and functions missing).
- [ ] **Step 3: Implement** them. `noteLines` lives in `src/ui/houseNote.ts` (copy is ui), and
      `stake`/`lightLevel` in the kernel.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(house): what each room has at stake, in euros`.

### Task 3: Compare in euros, over what you own

**Files:**
- Modify: `frontend/src/kernel/houseCompare.ts`, `frontend/src/ui/HouseCompare.tsx`,
  `frontend/src/app/useHouse.ts`, `frontend/src/app/HousePage.tsx`
- Create: `frontend/src/kernel/houseOwned.ts`, `frontend/src/ui/HouseOwned.tsx`
- Test: `frontend/tests/houseCompare.test.ts`, `frontend/tests/houseCompareLine.test.ts`,
  `frontend/tests/houseOwned.test.ts`, `frontend/e2e/house.spec.ts`

**Interfaces:**
- Produces (in `houseOwned.ts`):
  - `type Switch = "flur" | "cafe" | "keller"`; `SWITCHES: readonly Switch[]`.
  - `parseOwned(param: string | null): ReadonlySet<PlaceId>`:
    - null → all seven places;
    - `""` → all minus the three;
    - unknown names ignored.
  - `ownedParam(owned: ReadonlySet<PlaceId>): string | null` (null when all are owned).
- Changes (in `houseCompare.ts`):
  - Every function takes `owned: ReadonlySet<PlaceId>` as its last parameter and compares
    `payoutCents` (null counts as 0). `score` stays only for the tones.
  - `dominates(a, b, owned)`: a pays ≥ b in every owned place and more in one.
  - `defaultRival(base, tariffs, owned)`: the cheapest dominating tariff. Price tie → larger total
    owned payout, then lower id.
  - `type CoverDiff = { improved: PlaceId[]; full: PlaceId[]; worsened: PlaceId[];
    deltaCents: number; gapClosed: { place: PlaceId; amountCents: number } | null; sameForLess:
    boolean }`. Its fields:
    - `improved` and `worsened` compare payout cents;
    - `full`: improved places where the rival's stake is `paid`;
    - `gapClosed`: the improved place with the largest payout difference, and that difference;
    - `sameForLess`: equal payout everywhere owned and the rival is cheaper.
  - `cheaperEqual(base, tariffs, owned): string | null`: the cheapest tariff with `sameForLess`.
    Used as the rival when `defaultRival` is null.
- `compareLine` (in `HouseCompare.tsx`) gains two lines, exact copy:
  - `"Für das, was Sie haben, zahlt {rival} nicht mehr als {base}."`, when a rival is chosen and
    `improved` is empty. The toggle is disabled.
  - `"{rival} zahlt für das, was Sie haben, genauso viel und kostet {formatEuros(−delta)} weniger
    im Jahr."`, when `sameForLess`.
  - Existing amounts in the line switch to `formatEuros`.
- `HouseOwned` props: `{ owned: ReadonlySet<string>; onChange: (place: string, on: boolean) =>
  void }`. A fieldset with legend "Was Sie haben" and three checkboxes labelled exactly "Fahrrad",
  "Laptop unterwegs", "Keller genutzt".
- `useHouse(risk, quotes, owned)`:
  - sends `householdValueCents` on the batch and single verdicts;
  - rooms not owned get tone `"none"`, label "nicht genutzt", no hazard, and drop out of the tally.

- [ ] **Step 1: Write the failing unit tests**:
  - `parseOwned`/`ownedParam` round trip;
  - `dominates` false when the only gain is in an unowned room;
  - `diff` on two LIMITED rooms with payouts 250 000 vs 400 000 → improved, `gapClosed`
    `{ place, amountCents: 150_000 }`;
  - `sameForLess` with equal payouts and a 4 050 cheaper rival;
  - `compareLine` for both new strings.
- [ ] **Step 2: Write the failing e2e** "what you own changes the comparison":
  - uncheck "Fahrrad" and "Keller genutzt" → the URL has `hat=cafe`;
  - the flur and keller labels read "nicht genutzt";
  - the compare line changes;
  - reload keeps the switches.

  Also the Review Focus 4 case: uncheck all three, pick a rival that only improves those rooms →
  the "nicht mehr als" line, toggle disabled, no `compare-caption`.
- [ ] **Step 3: Run** `pnpm exec vitest run tests/houseCompare.test.ts
      tests/houseCompareLine.test.ts tests/houseOwned.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement**. Owned state lives in `HousePage` via `useSearchParams` (`hat`),
      merged so `ansicht=haus` and `jahre` survive.
- [ ] **Step 5: Run** the unit tests and the house e2e at three widths. Expected: PASS.
- [ ] **Step 6: Commit** `feat(house): compare in euros, over what you own`.

### Task 4: Ten years in money

**Files:**
- Modify: `frontend/src/kernel/houseYears.ts`, `frontend/src/app/useHouseYears.ts`,
  `frontend/src/ui/HouseYears.tsx`
- Create: `frontend/src/kernel/houseLedger.ts`, `frontend/src/ui/HouseLedger.tsx`
- Test: `frontend/tests/houseYears.test.ts`, `frontend/tests/houseLedger.test.ts`,
  `frontend/e2e/house.spec.ts`

**Interfaces:**
- Changes:
  - `eventClaims(events, perils)` returns a claim for every event (keys `e0` … `eN`); the
    `EVENT_SLOTS` cap goes.
  - New `chunk<T>(entries: readonly [string, T][], size = 7): Record<string, T>[]`.
- Produces:
  - `type LedgerColumn = { premiumsCents: number; insurerCents: number; householdCents: number;
    unsureCents: number }`. `unsureCents` is the insurer's share of events whose outcome is
    REDUCTION_POSSIBLE or UNDETERMINED.
  - `ledger(events: readonly ClaimEvent[], perils: readonly { code: string }[], verdicts:
    Readonly<Partial<Record<string, { outcome: string; payoutCents: number }>>>, grossCents:
    number, upToYear: number, owned: ReadonlySet<PlaceId>): LedgerColumn`. It works as follows:
    - Events in years ≥ `upToYear` are left out.
    - So are events whose `PERIL_PLACE` is not owned. Filter after simulating: the seed's events
      are never regenerated.
    - Premiums are `grossCents × upToYear`.
  - `ledgerLine(a: {label, col}, b: {label, col} | null, years: number): string`. Exact copy:
    - `"Über {years} Jahre stand der Haushalt mit {label} um {formatEuros(diff)} besser da."`;
    - equal: `"Über {years} Jahre stand der Haushalt mit beiden gleich da."`;
    - single tariff: `"Über {years} Jahre: {formatEuros(premiums)} Beiträge, {formatEuros(insurer)}
      von der Versicherung, {formatEuros(household)} selbst getragen."`.

    The "better off" measure is `premiums + household` (lower wins); `ledgerLine` lives in ui.
- `useHouseYears(risk, quote, rival, enabled, calm, owned)`:
  - asks the batch in chunks of 7 claims, with `tariffIds: [quote, rival]` (or `[quote]`) and
    `householdValueCents` on each claim;
  - merges the replies;
  - guards with `latestOnly` (from the fix pass) so a stale reply never lands.
- `HouseLedger` props: `{ columns: { label: string; col: LedgerColumn }[]; line: string; seed:
  string }`. A `<table>` with row headers:
  - "Beiträge";
  - "Von der Versicherung bezahlt";
  - "Selbst getragen";
  - "davon unsicher", shown only when any `unsureCents > 0`.

  Then the line, then `"Eine simulierte Folge von zehn Jahren, Seed {seed}."` with a link
  "Modellannahmen" to the existing assumptions route.

- [ ] **Step 1: Write the failing unit tests**:
  - `eventClaims` over 12 events → 12 claims;
  - `chunk` of 12 → sizes [7, 5];
  - `ledger` over 12 events with verdicts for all → `insurerCents + householdCents` equals
    `totals(settle(...))` and nothing is carried for lack of a verdict (Review Focus 3);
  - `upToYear` 5 keeps only years 0–4;
  - an unowned keller drops the elementar events and keeps the burglary ones;
  - `unsureCents` for a REDUCTION_POSSIBLE event;
  - all three `ledgerLine` strings.
- [ ] **Step 2: Write the failing e2e** "the ledger adds up":
  - with `?jahre=5` in compare mode, the table shows two columns;
  - the "Beiträge" cells equal 5 × each gross price, read from the compare select labels;
  - the scrubber at 0 shows "0 €" premiums.
- [ ] **Step 3: Run** `pnpm exec vitest run tests/houseYears.test.ts tests/houseLedger.test.ts`.
      Expected: FAIL.
- [ ] **Step 4: Implement**. Remove `EVENT_SLOTS` usages and fix the existing years tests that
      assumed seven (ledger a ruling if any test asserted the cap as behaviour).
- [ ] **Step 5: Run** unit and house e2e (three widths). Expected: PASS.
- [ ] **Step 6: Commit** `feat(house): ten years in money, for both tariffs`.

### Task 5: Everything in its place (overlap test, placement fixes)

**Files:**
- Create: `frontend/tests/housePlacement.test.ts`
- Modify: `frontend/src/kernel/houseLayout.ts`, `frontend/src/ui/house3d/building.ts`,
  `frontend/src/ui/house3d/furnish.ts`, `frontend/src/ui/house3d/vignettes.ts`

**Interfaces:**
- Changes: `Room` gains:
  - `nested?: readonly [string, string][]`: model pairs allowed to overlap, e.g.
    `["chair","table"]`, `["laptop","table"]`;
  - `note: Vec3`: the note anchor (used in Task 9).
- Produces:
  - `buildHouse(layout, models, quality)`, the existing builder entry. It must run in Node with
    no WebGL: geometry and materials only, no renderer calls.
  - Every placed object, code-built ones included (`bike`, `parasol`, `chimney`, `tile-*`,
    `flood`), carries `userData.piece = { place, name }`.

- [ ] **Step 1: Write the failing test** `housePlacement.test.ts`. Load `public/house/furniture.glb`
      with `glb.ts`, build the house, and for each room collect `Box3` of every piece:
  - (a) no two pieces intersect by more than 0.02 m on all three axes unless declared `nested`;
  - (b) every piece lies inside its room box, grown by 0.02 m (cafe: inside its pavement
    plot; dach: under the roof plane);
  - (c) chimney: its base box intersects the roof slab and its top is above the ridge line at its x;
  - (d) every `tile-*` lies within 0.15 m of the roof plane.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/housePlacement.test.ts`.
      Expected: FAIL naming at least:
  - `cafe: parasol ∩ laptop`;
  - `flur: bike outside room`;
  - `bad: toilet outside room`;
  - the chimney;
  - the tiles.
- [ ] **Step 3: Fix the layout and builders**:
  - parasol pole through the table's centre, laptop beside it on the table, chairs pulled out;
  - bike fully in the flur;
  - toilet free of the wall;
  - chimney rising from the slope;
  - loose tiles on the roof surface (the vignette slides them along it);
  - attic rafters (3, from the cut face back) and a skylight in the back slope.
- [ ] **Step 4: Run** the test. Expected: PASS. Then render
      `node scripts/house-stills.mjs`-style shots at 2x (the scratchpad `inspect.mjs`), look at
      every room, and ledger what you saw.
- [ ] **Step 5: Commit** `fix(house): everything stands where it should`.

### Task 6: Water and light

**Files:**
- Modify: `frontend/src/ui/house3d/vignettes.ts`, `frontend/src/ui/house3d/roomLight.ts`,
  `frontend/src/ui/HouseScene.tsx`, `frontend/src/ui/house3d/looks.ts`
- Test: `frontend/tests/houseLooks.test.ts`, `frontend/tests/houseLight.test.ts`

**Interfaces:**
- Changes: `HouseScene` gains the prop `levels: Readonly<Record<string, number>>` (from
  `lightLevel`). The room light scales the lamp and the window glow by the level. The tone still
  picks colour and hazard.
- Produces: `roomLightParams(tone: RoomTone, level: number): { lamp: number; glow: number;
  shade: number }`, pure, exported from `roomLight.ts`.

- [ ] **Step 1: Write the failing tests**:
  - `roomLightParams("good", 1)`: `lamp` ≤ the value that keeps a lit cream wall below
    luminance 0.85 after AgX. Pin the measured constant from Step 3's render as the ceiling, and
    the test asserts lamp ≤ ceiling.
  - `roomLightParams("good", 0.7).lamp` is 0.7× the full value.
  - `level 0` gives `lamp` 0.
  - `houseLooks`: the flood look is translucent (`opacity < 1`, `transparent`) and at most
    0.25 m high at full height.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseLight.test.ts tests/houseLooks.test.ts`.
      Expected: FAIL.
- [ ] **Step 3: Implement**:
  - **Water:** a thin box replaced by a plane with `MeshPhysicalMaterial` (transmission on
    high/medium, plain alpha on low), roughness 0.05. A vertex ripple runs only while the keller
    vignette plays. Two boxes float.
  - **Light:** retune the lamp and fill so lit rooms keep colour. Measure the mean luminance of
    the Wohnzimmer region in an all-good 2x render before and after; target ≤ 0.8 with the sofa
    still visibly red.
- [ ] **Step 4: Run** the tests, `pnpm exec playwright test e2e/house.spec.ts --workers=2` at three
      widths, and a 2x inspection render. Expected: PASS, and the frames-at-rest check unchanged.
- [ ] **Step 5: Commit** `feat(house): real water, and light that keeps its colour`.

### Task 7: Textures

**Files:**
- Create: `frontend/scripts/house-textures.mjs` (packing), `frontend/public/house/tex/*.webp`,
  `frontend/src/ui/house3d/textures.ts`
- Modify: `frontend/src/ui/house3d/building.ts`, `frontend/public/house/CREDITS.md`,
  `frontend/scripts/bundle-budget.mjs`
- Test: `frontend/tests/houseTextures.test.ts`, `frontend/e2e/house.spec.ts`

**Interfaces:**
- Produces:
  - `TEXTURES: Record<TextureName, { color: string; normal: string | null; metres: number }>`
    for `oak`, `plaster`, `tiles`, `sandstone`, `rooftile`, `cobbles`, `concrete`. `metres` is
    the real-world size of one repeat.
  - `loadTextures(base: string, quality: Quality): Promise<Partial<Record<TextureName,
    { map: Texture; normalMap?: Texture }>>>`:
    - uses `fetch` + `createImageBitmap`;
    - a failed texture is left out (no throw);
    - low quality loads no normals.
  - `worldUv(geometry, metres)` sets UVs from world size.
  - Budget line `{ name: "house textures", dir: "house/tex/", pattern: /\.webp$/, maxGzip:
    450_000 }`.

- [ ] **Step 1: Download sources**:
  - Poly Haven or ambientCG CC0 sets for the seven materials;
  - each into its own new directory under the scratchpad;
  - inspect licences;
  - pack 512 px colour and 256 px normal WebP (quality 0.8) with `house-textures.mjs`.
- [ ] **Step 2: Write the failing tests**:
  - `houseTextures.test.ts`: every `TEXTURES` file exists in `public/house/tex/`; every
    material has a CREDITS line naming source and CC0; `loadTextures` with a fetch stub that
    404s one texture resolves without it.
  - e2e "a missing texture leaves the house standing": route `**/house/tex/oak*` to 404 →
    `data-ready` true, no `house-stills`, no console errors (Review Focus 5).
- [ ] **Step 3: Run** `pnpm exec vitest run tests/houseTextures.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement**:
  - load textures alongside the furniture;
  - apply them to floors, interior walls, bad and kitchen tiles, cut edges, roof, pavement and
    keller;
  - flat colours stay as the fallback.
- [ ] **Step 5: Run** the unit tests, the build plus budgets, and the house e2e at three widths.
      Expected: PASS, textures ≤ 450 kB.
- [ ] **Step 6: Commit** `feat(house): oak, plaster, tile and stone`.

### Task 8: The street

**Files:**
- Create: `frontend/src/ui/house3d/street.ts` (lazy module, default export `buildStreet`)
- Modify: `frontend/src/ui/HouseScene.tsx`, `frontend/src/kernel/houseLayout.ts` (street
  extents), `frontend/scripts/bundle-budget.mjs`, `frontend/public/house/CREDITS.md`
- Test: `frontend/tests/houseStreet.test.ts`, `frontend/e2e/house.spec.ts`

**Interfaces:**
- Produces: `buildStreet(layout: HouseLayout, textures, quality): Group`. It holds:
  - two neighbour facades (cornices, window frames, 3–5 warm windows each, never lit above the
    house's lit-room level);
  - a silhouette row behind;
  - pavement with kerb and road strip;
  - a street lamp;
  - two street trees;
  - a bike stand;
  - a generic skyline plane;
  - ground reaching every frame edge.

  Its `userData.piece` names follow Task 5's rule.
- `HouseScene` imports it with `import("./house3d/street")` after `data-ready`, adds it and requests
  one frame. On failure the house stays on its old ground and nothing else happens.
- The cafe moves to the pavement in front of the right neighbour (layout change; Task 5's test
  re-runs).
- Budget line: `{ name: "house street", pattern: /^street-.*\.js$/, maxGzip: 30_000 }`.

- [ ] **Step 1: Write the failing tests**:
  - `houseStreet.test.ts` builds the street headless:
    - neighbour materials' emissive intensity ≤ the house's lit-room lamp;
    - no street piece intersects the house box or the cafe plot;
    - the ground covers the frustum of every camera pose the scene uses (`fit.ts` poses for
      overview, each focus, 390 and 1440 aspect), by projecting the frustum corners onto
      y = ground and checking containment.
  - e2e: the street chunk routed to 404 → the house is ready, no console errors (Review Focus 5).
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseStreet.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `street.ts`; use Kenney Nature Kit trees only if they add < 60 kB to
      the GLB, else procedural trees with trunk and layered canopy.
- [ ] **Step 4: Run** the unit tests, `housePlacement`, build plus budgets, the house e2e, and the
      measurement script (`measure.mjs` in the scratchpad: idle 0 frames, median ≤ 17 ms).
      Expected: PASS.
- [ ] **Step 5: Commit** `feat(house): a Frankfurt street at dusk`.

### Task 9: Notes, caption and the payout light on the page

**Files:**
- Create: `frontend/src/ui/HouseNotes.tsx`, `frontend/src/kernel/houseNotes.ts`
- Modify: `frontend/src/ui/HouseScene.tsx` (anchors in `onReady`/per frame),
  `frontend/src/ui/HouseStills.tsx`, `frontend/src/app/HousePage.tsx`,
  `frontend/src/ui/HouseView.tsx` (legend lines), `frontend/scripts/house-stills.mjs`,
  `frontend/src/app/houseStills.json`
- Test: `frontend/tests/houseNotes.test.ts`, `frontend/e2e/house.spec.ts`

**Interfaces:**
- Produces:
  - `notesToShow(places: readonly PlaceId[], changed: ReadonlySet<PlaceId>, comparing: boolean,
    focus: PlaceId | null, wide: boolean): PlaceId[]`. The rules:
    - wide (≥ 1024 px): places with a stake (owned, kind ≠ `paid` or comparing), and when
      comparing only `changed` ones;
    - at most 4, ordered by the payout difference, then `PLACES` order;
    - narrow: `[focus]` or `[]`.
  - `placeNotes(anchors: Record<PlaceId, [number, number]>, ids: readonly PlaceId[], box: {w: number; h:
    number}, size: {w: number; h: number}): Record<PlaceId, [number, number]>`:
    - greedy, in the given order;
    - each note moves up in 8 px steps until it overlaps no earlier note and no room label;
    - dropped if it would leave the box.
  - `HouseNotes` props: `{ notes: { place: string; lines: string[]; at: [number, number] }[] }`.
    Positioned like the labels, with `data-note={place}`, and `aria-hidden` because the room
    button carries the same text.
  - `HouseScene` reports note anchors (projected `Room.note`) with the label positions, every
    time the camera settles.
  - `houseStills.json` gains `notes` per size.
  - Room buttons append the note lines.
  - Compare second line: `"{rival}: zahlt {formatEuros(payout)} · {formatEuros(delta)} im Jahr"`,
    with the sign written as "+".
  - Caption (`data-testid="compare-caption"`), exact copy, only when `gapClosed` is non-null:
    - dearer rival: `"Zehn Jahre Aufpreis ({formatEuros(10 × delta)}) gegen einen
      {PLACE_DAMAGE[place]} ({formatEuros(amount)})."`, where `PLACE_DAMAGE` is in `text.ts`:
      `{ keller: "Kellerschaden", bad: "Wasserschaden", flur: "Fahrraddiebstahl", cafe:
      "Laptopdiebstahl", kueche: "Küchenbrand", terrasse: "Einbruch", dach: "Sturmschaden" }`;
    - cheaper rival: `"{rival} spart in zehn Jahren {formatEuros(−10 × delta)}."`
  - Legend lines:
    - `"Beträge: Beispielschaden je Raum"`, always shown with notes or caption;
    - `"Gedämpftes Licht: der Tarif zahlt nur einen Teil"`, when any owned level is in (0, 1).
  - Under the caption: the UNDERINSURANCE trap text (`trapBody`) when the base quote carries that
    warning.
  - `levels` wired from `lightLevel(stake(...))`.

- [ ] **Step 1: Write the failing unit tests**:
  - `notesToShow` wide/narrow/compare/limit 4;
  - `placeNotes` resolves two overlapping anchors by moving the second up and drops one that
    would leave the box;
  - caption copy for both cases.
- [ ] **Step 2: Write the failing e2e**:
  - "a note says what the room pays": at 1440, Basis shown, `[data-note=keller]` contains
    "zahlt 0 €", and the proof panel's payout for keller agrees;
  - "at 390 only the focused room has a note" (Review Focus 1): no `[data-note]` before focus;
    after a keller tap, exactly one, inside the scene box, not intersecting `[data-label=keller]`;
  - "underinsurance dims the rooms": intake sum 1 000 000 for 60 m² → the scene's `data-levels`
    shows bad (bath) < 1 and > 0, the legend line shows, and the trap text shows;
  - "a deductible does not dim": deductible 15 000 → the covered rooms' level is 1 and the note has
    "Selbstbeteiligung" (Review Focus 2).
- [ ] **Step 3: Run** `pnpm exec vitest run tests/houseNotes.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement**. `HouseScene` exposes `data-levels` like `data-tones`.
- [ ] **Step 5: Re-render stills** (`node scripts/house-stills.mjs`) with the street and textures;
      the outline overlap test stays green.
- [ ] **Step 6: Run** the unit tests, the build plus budgets, and the house e2e at three widths
      (`--workers=2`). Expected: PASS.
- [ ] **Step 7: Commit** `feat(house): every room says what it pays`.

### Task 10: Finish

**Files:**
- Modify: `docs/tickets/0011-das-haus-3d-coverage.md` (As built), `README.md` (walkthrough line)

- [ ] **Step 1: Run** `make verify > $SCRATCH/verify.log 2>&1; echo $?` and read the tail.
      Expected: exit 0. If e2e fails only under host load, rerun `make e2e` alone and ledger it.
- [ ] **Step 2: Inspect** 2x renders of base, all-good and compare at 1600 × 1000 and
      800 × 1000. Look at every room for clipping, floating objects and washed-out light; fix any
      finding as a failing placement or light test first.
- [ ] **Step 3: Measure** with the scratchpad `measure.mjs`. Expected: idle 0 frames over 10 s;
      median ≤ 17 ms; tier high.
- [ ] **Step 4: Write** the As built section:
  - budgets with numbers;
  - measurements;
  - screenshot paths;
  - the calls from the spec's "Calls made after the builder check".

  Update the README step to mention the owned switches, the notes and the ledger.
- [ ] **Step 5: Commit** `docs(house): as built, second pass`.
