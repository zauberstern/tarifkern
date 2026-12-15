# Das Haus, third pass: Frankfurt evening — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the house an ordered section below ground, a Frankfurt evening with a detailed
skyline across the Main, and true Sachsenhausen street details, without any current feature
getting worse.

**Architecture:**
- A baseline task records today's numbers as tests first: house on-screen size, notes, labels,
  light. Every later task must keep them green.
- The new scenery goes in the lazy street chunk (`frontend/src/ui/house3d/street.ts`) and new
  sibling modules it imports: `section.ts`, `skyline.ts` and `frankfurt.ts`.
- The 3D chunk changes only for:
  - the camera's resting view (`fit.ts`);
  - the sky and evening light (`stage.ts`, `looks.ts`);
  - an optional drain actor hook in `vignettes.ts`.

**Tech Stack:** three 0.187, React, Vite, Vitest (headless builders), Playwright, Biome,
dependency-cruiser.

**Spec:** `docs/superpowers/specs/2026-12-15-das-haus-evening-design.md`

## Global Constraints

- **No feature changes:**
  - no change to prices, verdicts, notes copy, labels, the compare line, the ledger, the owned
    switches or the proof panel;
  - the café stays the place "Café" with its laptop risk.
- **Notes at rest, 1600×1000:**
  - base ≥ 3, compare ≥ 2;
  - none covers a label, another note or its object;
  - at 390 px a focused room shows exactly one note, inside the box, clear of its label.
- **House size:** at rest, the house's on-screen height is ≥ 85 % of today's at 1600×1000,
  800×1000 and 390×844. Labels and notes keep their CSS sizes.
- **Light:**
  - lit-room wall luminance stays within ±10 % of today's (Task 6 masks);
  - a level-0.5 room sits 35–65 % of the way from dark to lit.
- **Skyline stays quiet:**
  - mean luminance of the skyline region ≤ 0.6 × the mean wall luminance of a lit room (measured
    on renders);
  - no tower window emissive brighter than a lit room's window glow (unit check).
- **Skyline share:** about 40 % of canvas height above the far bank at 1600×1000. House size
  wins over skyline share everywhere.
- **Sight-lines and overlap:** the placement and street tests stay green and cover every new
  piece. Nothing hides a room from the resting camera or any fly-in.
- **Fallbacks:**
  - street chunk 404: the house on plain ground, no console error, no stills, the flood as
    today;
  - textures 404: flat colours.
- **Render on demand:** 0 frames at rest; median frame ≤ 17 ms on the M2 at 390 px with CPU ×4.
- **Budgets:**
  - entry ≤ 125 kB, 3D house ≤ 180 kB, house page ≤ 40 kB, street ≤ 30 kB;
  - skyline in the street chunk, or in its own chunk ≤ 30 kB;
  - textures ≤ 450 kB, stills ≤ 400 kB.
- **Assets:**
  - CC0 or procedural only;
  - no logos, bank names, brand colours or company signage;
  - downloads are untrusted, each into its own scratchpad directory.
- **Copy:** in-scene signage is German: "Schweizer Straße", "Haltestelle". UI copy unchanged.
- **Code rules:** layering (`src/ui` imports only ui+npm, props only; kernel never imports
  ui/app); no suppressions; gate files untouched except new budget lines.
- **Layouts and verification:** layouts at 390, 768 and 1440 px; `make verify` green.

## Review Focus

1. **Phone portrait (390×844) after the camera change:** the house stays ≥ 85 % of today's
   size, every room label stays on screen, and a focused note fits.
   - Owner: Task 2 (unit framing test) and Task 8 (e2e).
2. **Mouse orbit to the tilt limits:** no end of the world beside the river, no gap between
   ground, river and sky, and no tower clipped by the far plane.
   - Owner: Task 2 (ground-to-edge test extended to the orbit's yaw and pitch limits).
3. **All-bad tariff at night:** dark rooms still read as rooms, not black holes against a bright
   skyline, and the skyline stays below the quiet limit.
   - Owner: Task 4 (render measurement recorded) and Task 3 (emissive unit check).
4. **Keller fly-in with the flood playing:** the drain path, valve and sewer read in order, the
   water still reads as water, and the frame stays ≤ 17 ms median.
   - Owner: Task 6.
5. **Low quality tier:** the skyline, section and street details still render with no
   transmission or normal maps, and nothing turns black or white.
   - Owner: Task 3 and Task 7 (unit: materials on the low tier have no transmission and no
     normalMap).

---

### Task 1: Baseline guards

**Files:**
- Create: `frontend/tests/houseBaseline.test.ts`, `frontend/tests/fixtures/houseBaseline.json`
- Modify: `frontend/e2e/house.spec.ts`

**Interfaces:**
- Produces:
  - `houseBaseline.json`: `{ screenHeight: { "1.6": number, "0.8": number, "0.462": number },
    notes: { base: 3, compare: 2 }, light: { litWall: number, half: number } }`.
  - `screenHeight` is the house's projected height as a fraction of the canvas height at the
    resting pose (aspects 1600/1000, 800/1000 and 390/844). It is computed headlessly from
    `framing()` and the house bounds at HEAD.
  - `light` values come from the Task 6 wall-mask measurement on a real-GPU render, recorded by
    the implementer.
  - Helper `projectedHouseHeight(aspect: number): number`, exported from the test utilities
    for Task 2.

- [ ] **Step 1: Write the tests.**
  - `houseBaseline.test.ts` "keeps the house at least 85 % of its size" asserts, for each aspect,
    `projectedHouseHeight(a) >= 0.85 * baseline.screenHeight[a]`.
  - e2e "at rest the picture names at least three rooms" at desktop-1440:
    - base: `[data-note]` count ≥ 3;
    - compare (the existing reference pair): ≥ 2;
    - no note intersects any `[data-label]` or another note.
- [ ] **Step 2: Run** both. Expected: PASS at HEAD. They are guards, so passing proves the
  baseline numbers are true now.
- [ ] **Step 3: Measure the light baseline.** Use a real-GPU render with the Task 6 wall rects:
  lit Flur and Wohnzimmer walls, and a level-0.5 Flur. Write the numbers into the fixture.
- [ ] **Step 4: Commit** `test(house): baseline guards for the third pass`.

### Task 2: Camera B, the river and the lower neighbours

**Files:**
- Modify: `frontend/src/ui/house3d/fit.ts` (`VIEW`, `framing`),
  `frontend/src/ui/house3d/street.ts` (neighbours to three storeys; world depth; far bank;
  river; old hazy skyline plane and dark row removed)
- Test: `frontend/tests/houseStreet.test.ts`, `frontend/tests/houseBaseline.test.ts`

**Interfaces:**
- Consumes: `projectedHouseHeight` (Task 1).
- Produces, all exported from `street.ts`:
  - `RIVER: { zNear: number; zFar: number; y: number }`;
  - `FAR_BANK_Z: number`;
  - `HORIZON_Y: number` (world y of the far bank's top).

- [ ] **Step 1: Write the failing tests** in `houseStreet.test.ts`:
  - "opens a view across the river": at aspect 1.6 the projected `HORIZON_Y` sits at ≤ 0.6 of
    the canvas height from the top, i.e. ≥ 40 % of the canvas lies above the far bank (target
    about 40 %, soft);
  - "neighbours stand three storeys": every neighbour's top y ≤ the house's eaves + 1 m;
  - extend "puts ground … under every ray" to the orbit's yaw and pitch limits as well as the
    poses already covered;
  - the baseline house-size test stays as is.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseStreet.test.ts tests/houseBaseline.test.ts`.
  Expected: FAIL on the river view and the neighbours.
- [ ] **Step 3: Implement.**
  - Lower the camera's look (pitch and target height) and pull back within the 85 % limit.
  - Build the river as a water strip using `waterLook` (no reflection pass) and the far bank as
    a low quay wall.
  - Neighbours become three storeys.
  - Extend `FAR` as needed and keep the far plane covering it.
- [ ] **Step 4: Run** the unit tests, `housePlacement`, build plus budgets, and the house e2e
  at three widths with `--workers=2`. Render 1600×1000, 800×1000 and 390×844 and look at them.
  Expected: PASS; the house is still the subject.
- [ ] **Step 5: Commit** `feat(house): a view across the Main`.

### Task 3: The skyline

**Files:**
- Create: `frontend/src/ui/house3d/skyline.ts` (imported by `street.ts`)
- Test: `frontend/tests/houseSkyline.test.ts`

**Interfaces:**
- Consumes: `FAR_BANK_Z`, `HORIZON_Y` (Task 2).
- Produces: `buildSkyline(quality: Quality): Group`.
  - Pieces are named per Task 5's rule: `{ place: "street", name: "tower-<id>" }`.
  - Tower ids: `commerzbank`, `maintower`, `messeturm`, `westend`, `opernturm`, `ezb`,
    `europaturm`, `dom`.
  - Emissive window maps are drawn on a canvas at build time; no files.
  - Exported `TOWER_WINDOW_GLOW: number`.

- [ ] **Step 1: Write the failing tests:**
  - "builds every tower, named";
  - "no tower window glows brighter than a lit room's window":
    `TOWER_WINDOW_GLOW <= lit room window glow` (from `looks.ts`);
  - "stands every tower beyond the far bank and below the far plane";
  - "draws the whole skyline in at most 8 draw calls" (count meshes);
  - "uses no transmission and no normalMap on any tier".
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseSkyline.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Silhouettes:
    - Commerzbank: triangular shaft, stepped crown, mast;
    - Main Tower: round shaft with a mast;
    - Messeturm: square shaft, pyramid cap;
    - Westendturm: crown ring;
    - Opernturm: slab with a setback;
    - ECB: twin offset slabs;
    - Europaturm: thin shaft, pod and antenna, at the edge;
    - Kaiserdom: gothic spire, nearer and lower.
  - Red warning lights on the tops.
  - Faint reflections of the lit towers in the river: emissive streaks or a mirrored gradient.
  - Merge geometry per material.
- [ ] **Step 4: Run** the unit tests, the build plus budgets, the e2e at three widths and
  measure.mjs. Render and look: recognisable at 1600 and on a phone, and quieter than the house.
  Expected: PASS; idle 0 frames; median ≤ 17 ms.
- [ ] **Step 5: Commit** `feat(house): Frankfurt's skyline across the river`.

### Task 4: Evening

**Files:**
- Modify: `frontend/src/ui/house3d/stage.ts` (sky gradient, fog), `frontend/src/ui/house3d/looks.ts`,
  `frontend/src/ui/house3d/roomLight.ts` (only if needed to hold the light constraint)
- Test: `frontend/tests/houseLight.test.ts`; measurement recorded in the report

**Interfaces:**
- Produces: `EVENING_SKY: readonly { at: number; color: string }[]`, exported from `stage.ts`.

- [ ] **Step 1: Write the failing test:** "the evening sky glows warm low and deep blue high":
  - the first stop's hue lies in the blue range and is darker than the last stop;
  - the last stop's hue lies in the orange to pink range.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseLight.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the blue-hour sky and the fog and ambient tint. Re-balance only as far
  as the light constraint needs.
- [ ] **Step 4: Measure on real-GPU renders and record:**
  - lit-wall luminance within ±10 % of the Task 1 baseline;
  - the level-0.5 room at 35–65 %;
  - skyline region mean ≤ 0.6 × lit-wall mean, in all-good and all-bad.

  Then run the unit tests and the e2e. Expected: all within limits.
- [ ] **Step 5: Commit** `feat(house): a Frankfurt evening`.

### Task 5: The ordered section

**Files:**
- Create: `frontend/src/ui/house3d/section.ts` (imported by `street.ts`)
- Modify: `frontend/src/ui/house3d/street.ts` (old tapered earth, strata and cut code removed)
- Test: `frontend/tests/houseSection.test.ts`

**Interfaces:**
- Produces:
  - `buildSection(layout: SceneLayout, textures: HouseTextures, quality: Quality): { group: Group;
    drain: DrainPath }`;
  - `DrainPath = { valve: Vector3; points: Vector3[] }`, from the cellar floor drain to the
    sewer;
  - `STRATA: readonly { name: string; top: number }[]`, an even sequence of paving, sand bed,
    topsoil, loam, gravel and groundwater;
  - `SECTION_BOTTOM: number`.

- [ ] **Step 1: Write the failing tests:**
  - "cuts every face square": every below-ground face normal is ±x, ±y or ±z within 1e-6;
  - "lays the strata at the same heights on every face": for each stratum, all its faces share
    the same top y;
  - "stops at one depth": the lowest vertex of the section equals `SECTION_BOTTOM`;
  - "shows no paving or yard below ground level": no mesh with the cobbles or yard material
    has a vertex below y −0.01 at the cut faces;
  - "draws the sewer and water main as circles in the front face" and "runs the house
    connection from the drain to the sewer with the valve outside the cellar wall";
  - the existing "keeps the cut face open" and sight-line tests still apply.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseSection.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the rectangular notch in front of the house:
  - its floor at the cellar floor's depth;
  - its front face one plane across the street's width;
  - thin ink lines between bands;
  - pipes with ink outlines;
  - the connection half-bedded in gravel.
- [ ] **Step 4: Run** the unit tests, placement and street tests, the build plus budgets, and
  the e2e (including the street-404 test). Render 800×1000, 390×844 and the keller fly-in, and
  look: one clean drawing.
- [ ] **Step 5: Commit** `feat(house): the ground in clean section`.

### Task 6: The flood comes up the drain

**Files:**
- Modify: `frontend/src/ui/house3d/vignettes.ts` (optional drain actor input),
  `frontend/src/ui/HouseScene.tsx` (hand over `drain` when the street loads)
- Test: `frontend/tests/houseVignettes.test.ts` (new; build the keller rig headless as housePlacement does)

**Interfaces:**
- Consumes: `DrainPath` (Task 5).
- Produces: `actorFor(rig, ctx)`, where `ctx.drain?: DrainPath` is optional. Without it the
  flood plays as today.

- [ ] **Step 1: Write the failing tests:**
  - "with a drain, an uncovered cellar's flood first rises in the pipe, then from the floor
    drain": the pipe-water mesh is visible before the floor water rises, and the timing stays
    within `VIGNETTE_MS`;
  - "a covered cellar's valve holds": the pipe water stops at the valve and no floor water
    appears;
  - "without a drain, the flood is unchanged".
- [ ] **Step 2: Run** the vignette tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Pipe water is a tube segment along `points`, scaled in. There are
  no new frames at rest.
- [ ] **Step 4: Run** the unit tests, measure.mjs during the keller scene (median ≤ 17 ms) and
  the e2e. Render the keller fly-in mid-flood.
- [ ] **Step 5: Commit** `feat(house): the cellar floods from the drain`.

### Task 7: Sachsenhausen details

**Files:**
- Create: `frontend/src/ui/house3d/frankfurt.ts` (imported by `street.ts`)
- Modify: `frontend/src/ui/house3d/street.ts` (neighbour trim)
- Test: `frontend/tests/houseFrankfurt.test.ts`, `frontend/tests/housePlacement.test.ts`
  (laptop and pole gap stays)

**Interfaces:**
- Produces: `buildFrankfurt(layout: SceneLayout, textures: HouseTextures, quality: Quality): Group`
  with pieces `sign-strasse`, `kiosk`, `haltestelle`, `rails`, `bembel`, `glass`, `wreath`.
  - Sign text is drawn on a canvas: "Schweizer Straße" in white on Frankfurt blue, and an
    "H" disc with "Haltestelle".
  - Neighbour trim uses the `sandstone` texture tinted red.

- [ ] **Step 1: Write the failing tests:**
  - "names every Frankfurt piece";
  - "keeps them clear of the house, the café plot and the cut face";
  - "hides no room" (sight-lines at rest and in every fly-in);
  - "sets the Bembel and the glass on the café table, clear of the laptop" (the
    screen-gap check as for the pole);
  - "uses no transmission and no normalMap on the low tier".
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseFrankfurt.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Place each detail where it would stand on a real Sachsenhausen
  street:
  - the sign on the corner;
  - the kiosk on the pavement on the left, beside the lamp;
  - the tram stop at the kerb;
  - the rails in the road;
  - the wreath over the café door.

  Keep them few and calm.
- [ ] **Step 4: Run** the unit tests, the build plus budgets, the e2e at three widths and the
  café fly-in render. Expected: PASS; the café still reads as the café.
- [ ] **Step 5: Commit** `feat(house): a Sachsenhausen street`.

### Task 8: Finish

**Files:**
- Modify: `frontend/src/app/houseStills.json` (re-render), `docs/tickets/0011-das-haus-3d-coverage.md`
  (As built), `docs/tickets/assets/0011/*`, `README.md` if the walkthrough changes

- [ ] **Step 1: Re-render the stills** (`node scripts/house-stills.mjs`, including the "none" set).
  Expected: the outline overlap test is green; stills ≤ 400 kB.
- [ ] **Step 2: Run** `make verify > $SCRATCH/verify.log 2>&1; echo $?`. Expected: exit 0.
  If e2e fails only under host load, rerun `make e2e` alone and say so.
- [ ] **Step 3: Measure** with measure.mjs on a quiet host (load average < 4). Expected: idle 0
  frames, median ≤ 17 ms, tier high.
- [ ] **Step 4: Render and judge every constraint row** at 1600×1000, 800×1000 and 390×844:
  base, compare, all-bad, keller fly-in mid-flood, café fly-in. Record each row with its
  evidence. Fix any finding test-first.
- [ ] **Step 5: Update** the As built section (numbers, renders copied into
  `docs/tickets/assets/0011/`, the builder-check calls). Commit
  `docs(house): as built, Frankfurt evening`.
