# "Das Haus" Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the tinted-box house with a crafted cut-away Altbau at dusk where insured rooms are lit, show what a better tariff buys room by room, and keep every fact usable without 3D.

**Architecture:** Pure decisions (compare logic, layout data) in `src/kernel`; the scene is a set of small three.js modules under `src/ui/house3d/` driven by one React wrapper (`src/ui/HouseScene.tsx`) that renders on demand; CC0 furniture from the Kenney Furniture Kit is restyled and packed into one GLB by a build script; a stills script renders the same scene into WebP images for the no-WebGL fallback.

**Tech Stack:** three 0.187 (named imports, `three/examples/jsm` post-processing: RenderPass, GTAOPass, UnrealBloomPass, OutputPass), `@gltf-transform/core` + `@gltf-transform/functions` (MIT, dev only), React 19, Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-14-das-haus-redesign-design.md`

## Global Constraints

- Layers: `src/ui` imports only `src/ui` and npm packages (props only); `src/kernel` and `src/transport` never import `ui` or `app`; wiring in `src/app`. Coverage is decided only by the server (INV-10); simulated claims only by WASM with a stated seed (INV-04).
- No suppressions (`biome-ignore`, `@ts-expect-error`, clippy `allow`). Gate files untouched.
- German UI text. Works at 390, 768, 1440 px. axe: zero serious or critical. CLS ≤ 0.01 on the results page. First-quote timing test unchanged.
- Entry chunk ≤ 125 KB gzip and free of `WebGLRenderer`; lazy 3D chunk ≤ 180 KB gzip; `public/house/furniture.glb` + `public/house/sky.hdr` together ≤ 600 KB; stills together ≤ 400 KB.
- Only CC0 or MIT assets, each listed in `frontend/public/house/CREDITS.md` with source URL and licence.
- No purchase action inside the house view (VVG § 61): choosing still happens in the list.
- Render on demand: zero frames drawn while nothing moves.
- Money is integer cents; amounts shown via the existing `formatCents`.

## Review Focus

1. **Phone, portrait, touch:** a vertical swipe that starts on the canvas scrolls the page; a tap selects a room; nothing rotates. (Task 6 e2e: `touch-action: pan-y`, tap at 390 px.)
2. **WebGL context lost** (iOS backgrounding, GPU reset): the house shows the stills, not a blank box, and the buttons keep working. (Task 5 test: dispatch `webglcontextlost`.)
3. **Assets fail to load** (404, offline after the code chunk loaded): same fallback as 2, no console error escaping to the page. (Task 8 e2e: route `furniture.glb` to 404.)
4. **No better tariff exists** (the shown tariff is already the best, or no tariff dominates it): the compare line says so and the toggle is disabled; nothing is lit falsely. (Task 1 unit tests, Task 7 e2e.)
5. **Dark colour scheme:** the scene, labels and stills read correctly on `--color-paper` dark (#101513); text contrast passes axe. (Task 8 e2e run with `colorScheme: "dark"`.)

---

### Task 1: Compare logic (what the better tariff buys)

**Files:**
- Create: `frontend/src/kernel/houseCompare.ts`
- Test: `frontend/tests/houseCompare.test.ts`

**Interfaces:**
- Consumes: `PlaceId`, `PLACES`, `Painted` from `src/kernel/house.ts`.
- Produces:
  - `score(outcome: string | null): 0 | 1 | 2` — COVERED 2; LIMITED, REDUCTION_POSSIBLE 1; anything else 0.
  - `type TariffCover = { id: string; grossCents: number; places: Record<PlaceId, Painted> }`
  - `dominates(a: TariffCover, b: TariffCover): boolean` — a ≥ b in every place, > in one.
  - `defaultRival(base: string, tariffs: readonly TariffCover[]): string | null` — cheapest dominating tariff; equal price → higher total score, then lower id.
  - `type CoverDiff = { improved: PlaceId[]; worsened: PlaceId[]; deltaCents: number }` (places in `PLACES` order; `deltaCents = rival − base`).
  - `diff(base: TariffCover, rival: TariffCover): CoverDiff`

- [ ] **Step 1: Write the failing tests** — `score` table for all five outcomes and `null`; `dominates` false for equal covers and for a trade-off (better keller, worse kueche); `defaultRival` picks the cheaper of two dominating tariffs, breaks a price tie by total score then id, returns `null` when base is best and when nothing dominates; `diff` for Nordlicht-like fixture (basis: keller NOT_COVERED, flur NOT_COVERED, kueche REDUCTION_POSSIBLE; komfort: all COVERED except flur LIMITED; prices 8317 and 11437) gives `{ improved: ["kueche","flur","keller"], worsened: [], deltaCents: 3120 }`; fast-check: `dominates` is irreflexive and asymmetric, and `defaultRival`'s result always dominates base.
- [ ] **Step 2: Run** `cd frontend && pnpm exec vitest run tests/houseCompare.test.ts` — expect FAIL (module missing).
- [ ] **Step 3: Implement** the five exports in `src/kernel/houseCompare.ts`.
- [ ] **Step 4: Run** the same command — expect PASS.
- [ ] **Step 5: Commit** `feat(house): compare logic, what a better tariff covers`.

### Task 2: Altbau layout as data

**Files:**
- Modify: `frontend/src/kernel/house.ts` (remove `Box`, `FloorPlan`, `floorPlan`; keep claims, places, tones, `paint`, `tally`)
- Create: `frontend/src/kernel/houseLayout.ts`
- Test: `frontend/tests/houseLayout.test.ts`; remove the floor-plan cases from `frontend/tests/house.test.ts`

**Interfaces:**
- Produces (all units metres, y up, x right, z toward the viewer; the cut face is z = 0, the back wall z = −DEPTH):
  - `type Vec3 = readonly [number, number, number]`
  - `type Hazard = "roof" | "door" | "fire" | "bike" | "pipe" | "flood" | "snatch"`
  - `type Furniture = { model: string; at: Vec3; rotY: number }` — `model` is a Kenney file stem.
  - `type Room = { place: PlaceId; min: Vec3; max: Vec3; light: Vec3; window: "back" | "side" | null; hazard: Hazard; furniture: readonly Furniture[] }`
  - `type HouseLayout = { width: number; depth: number; storey: number; rooms: readonly Room[]; bounds: { min: Vec3; max: Vec3 } }`
  - `const ALTBAU: HouseLayout`
- Fixed values: width 8, depth 4.5, storey 2.9 (cellar 2.3); cellar = keller (full width); ground floor = terrasse "Wohnzimmer" (x 0–5) and flur (x 5–8); upper floor = kueche (x 0–4.4) and bad (x 4.4–8); attic under a 40° gable = dach; café = a pavement table at x 9.6–11.4 outside the house, ground level. Hazards: dach roof, terrasse door, kueche fire, flur bike, bad pipe, keller flood, cafe snatch. Every model named must exist in the Task 3 model list.

- [ ] **Step 1: Write the failing tests** — every `PlaceId` appears exactly once; rooms in the house don't overlap (AABB); each furniture `at` lies inside its room's min/max (x, z) with y on the room floor; each light lies inside its room; `bounds` contains every room; every `model` is in `FURNITURE_MODELS` (exported from this file and reused by Task 3).
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseLayout.test.ts tests/house.test.ts` — FAIL.
- [ ] **Step 3: Implement** `ALTBAU` and `FURNITURE_MODELS: readonly string[]`; remove `floorPlan` and its uses (the 2D `FloorPlanDrawing` goes away in Task 6; until then `ResultsScreen` passes `ALTBAU`).
- [ ] **Step 4: Run** — PASS; `pnpm exec tsc --noEmit` clean.
- [ ] **Step 5: Commit** `feat(house): the Altbau as data`.

### Task 3: Asset pipeline (furniture GLB, sky, credits)

**Files:**
- Create: `frontend/assets-src/kenney-furniture/` (the chosen GLBs, copied verbatim from the Kenney Furniture Kit 2.0 download, plus its `License.txt`)
- Create: `frontend/scripts/house-assets.mjs`, `frontend/scripts/house-sky.mjs`
- Create: `frontend/public/house/furniture.glb`, `frontend/public/house/sky.hdr`, `frontend/public/house/CREDITS.md`
- Modify: `frontend/package.json` (dev deps `@gltf-transform/core`, `@gltf-transform/functions`, pinned exact; script `"house:assets": "node scripts/house-assets.mjs"`), `frontend/scripts/bundle-budget.mjs`

**Interfaces:**
- Consumes: `FURNITURE_MODELS` (Task 2) — the script reads the list by importing nothing from `src`; it keeps its own `MODELS` array and a Vitest test (`tests/houseAssets.test.ts`) asserts the two lists are equal.
- Produces: `furniture.glb` with one top-level node per model, node name = file stem, origin moved to the model's bottom-centre; materials limited to the palette below, `KHR_materials_unlit` removed (otherwise lighting does nothing), geometry welded, deduplicated and quantised (`KHR_mesh_quantization`). `sky.hdr`: Radiance RGBE, 256×128, box-filtered from Poly Haven `kloppenheim_06_puresky` 1k.
- Palette (Kenney material name → colour, roughness, metalness): wood → #c89a6a 0.7 0; woodDark → #8a5f3e 0.7 0; carpet → #b8543f 0.95 0; carpetDarker → #8c3f31 0.95 0; carpetWhite → #ece6da 0.95 0; carpetBlue → #47607a 0.95 0; metal → #b9c2c0 0.4 0.6; metalLight → #e8ebe7 0.35 0.5; metalMedium → #6f7d7a 0.45 0.6; metalDark → #3b4644 0.5 0.6; glass → #cfe3dc opacity 0.35 0.05 0; lamp → #ffe6b0 emissive #ffd28a, intensity 0 (lit at runtime); plant → #4f8a5b 0.8 0; _defaultMat → #e9e4d8 0.85 0.

- [ ] **Step 1: Write the failing test** `tests/houseAssets.test.ts` — lists equal; `public/house/furniture.glb` parses with `@gltf-transform/core` `NodeIO`, has one top-level node per model, no material outside the palette names, no `KHR_materials_unlit` in `extensionsUsed`; `sky.hdr` header starts `#?RADIANCE` and says `-Y 128 +X 256`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseAssets.test.ts` — FAIL.
- [ ] **Step 3: Implement** `house-sky.mjs <input.hdr> <output.hdr>` (RGBE decode incl. RLE scanlines, 4×4 box filter, write flat RGBE) and `house-assets.mjs` (load each GLB, merge into one document, set origins, apply palette, strip unlit, `weld`, `dedup`, `prune`, `quantize`). Download the sky once into the scratchpad (`https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr`) and run `house-sky.mjs` on it; commit only the output. Write `CREDITS.md` (Kenney Furniture Kit 2.0, https://kenney.nl/assets/furniture-kit, CC0; Poly Haven kloppenheim_06_puresky by Greg Zaal, https://polyhaven.com/a/kloppenheim_06_puresky, CC0). Extend `bundle-budget.mjs`: `furniture.glb + sky.hdr` gzip ≤ 600 KB; `public/house/stills/*` ≤ 400 KB (skip that check until Task 8 creates them).
- [ ] **Step 4: Run** `pnpm house:assets && pnpm exec vitest run tests/houseAssets.test.ts && pnpm exec vite build && node scripts/bundle-budget.mjs` — PASS, budgets ok.
- [ ] **Step 5: Commit** `feat(house): CC0 furniture and Frankfurt sky, restyled and packed`.

### Task 4: Stage (renderer, on-demand loop, quality, fit)

**Files:**
- Create: `frontend/src/ui/house3d/stage.ts`, `frontend/src/ui/house3d/fit.ts`, `frontend/src/ui/house3d/quality.ts`
- Test: `frontend/tests/houseStage.test.ts`

**Interfaces:**
- Produces:
  - `fitCamera(min: Vec3, max: Vec3, aspect: number, fovDeg: number, margin: number): { target: Vec3; distance: number }` — whole box visible from the front at any aspect (portrait included); `type Vec3` re-declared locally in `ui` (ui may not import kernel).
  - `type Quality = "high" | "medium" | "low"`; `nextQuality(current: Quality, frameMs: readonly number[]): Quality` — median of the last 20 animated frames > 24 ms steps down one tier; never steps up; fewer than 20 samples → unchanged.
  - `QUALITY: Record<Quality, { pixelRatioCap: number; shadows: boolean; ao: boolean; bloom: boolean; samples: number }>` — high {2, true, true, true, 4}; medium {1.5, true, false, true, 4}; low {1, false, false, false, 0}.
  - `class Stage` — `constructor(canvas: HTMLCanvasElement, quality: Quality)`; `scene`, `camera`; `requestFrame(): void` (draws one frame on the next animation frame, coalesced); `animate(until: number): void` (keeps drawing until `performance.now() ≥ until`, recording frame times for `nextQuality`); `resize(width: number, height: number): void`; `onFrame(cb: (now: number) => void): () => void`; `setVisible(visible: boolean): void` (false stops all drawing); `frames: number` (count of drawn frames, read by tests via `data-frames`); `onContextLost(cb: () => void): void`; `dispose(): void`.
  - Renderer: WebGL2, `toneMapping = AgXToneMapping`, exposure 1.0, `outputColorSpace = SRGBColorSpace`, `shadowMap.type = PCFSoftShadowMap` (1024²), transparent clear so the page colour shows. Composer: RenderPass → GTAOPass (half resolution) → UnrealBloomPass (strength 0.35, radius 0.4, threshold 0.85) → OutputPass, on a multisampled render target; passes enabled by `QUALITY`. Environment from `sky.hdr` via `PMREMGenerator`, `scene.environmentIntensity` 0.35 (the sky lights, it is never the background).

- [ ] **Step 1: Write the failing tests** — `fitCamera`: projected corners of the box lie within ±(1 − margin) NDC for aspects 0.5, 1, 1.78, 2.4; `nextQuality` table: 19 slow samples → unchanged, 20 samples median 30 → one step down, median 20 → unchanged, low stays low.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseStage.test.ts` — FAIL.
- [ ] **Step 3: Implement** the three files. `Stage` has no Vitest coverage beyond its pure helpers (it needs WebGL); Task 6's e2e checks `frames` stays constant at rest and that context loss is reported.
- [ ] **Step 4: Run** — PASS; `tsc`, `biome check`, `depcruise` clean.
- [ ] **Step 5: Commit** `feat(house): on-demand stage with quality governor`.

### Task 5: The house in 3D (architecture, furniture, light is cover, vignettes, camera)

**Files:**
- Create: `frontend/src/ui/house3d/building.ts` (walls, floors, slabs, gable roof with tiles, window frames, terrace door, stairs; cut faces ink-dark #1f2a26, walls #efe9dd, floors honey #c89a6a, plinth #8f8678)
- Create: `frontend/src/ui/house3d/furnish.ts` (loads `furniture.glb` with `GLTFLoader`, clones nodes per `Furniture`, builds the bicycle from tubes and tori in the same palette)
- Create: `frontend/src/ui/house3d/looks.ts`, `frontend/src/ui/house3d/vignettes.ts`, `frontend/src/ui/house3d/tween.ts`
- Rewrite: `frontend/src/ui/HouseScene.tsx`
- Test: `frontend/tests/houseLooks.test.ts`

**Interfaces:**
- Consumes: `Stage`, `fitCamera`, `Quality` (Task 4); layout types structurally (props).
- Produces:
  - `type RoomTone = "good" | "wait" | "bad" | "none"`; `look(tone: RoomTone): { light: number; color: string; window: number; hazardVisible: boolean; tag: "Grenze" | null }` — good: light 6, #ffc98a (2700 K), window 1.4, hazard hidden; wait: light 2.2, #e0a85a, window 0.6, hazard hidden, tag "Grenze"; bad: light 0, window 0, hazard visible (moonlight #8fa6c8 0.4 on the room); none: light 0, window 0, hazard hidden.
  - `ease(t: number): number` (cubic in-out); `tweenValue(from: number, to: number, startMs: number, durationMs: number, now: number): number`.
  - `playVignette(hazard: Hazard, root: Object3D, startMs: number): number` returns its end time (2400 ms); one per hazard: roof tiles lift + rain streaks; terrace door swings open + torch cone; stove flame (flickering emissive cone + orange point light); bicycle rolls out of the hall door; water sprays from the pipe and the bath floor water rises; cellar water rises to 0.25 m; laptop slides off the café table.
  - `HouseScene` default export, props: `{ layout: HouseLayout-shaped; tones: Record<PlaceId, RoomTone>; labels: Record<PlaceId, string>; focus: PlaceId | null; play: { place: PlaceId; at: number } | null; calm: boolean; onSelect(place): void; onFallback(): void }`. Element `div[data-testid=house-scene]` with `data-tones` ("dach:good …" in `PLACES` order), `data-frames`, `data-quality`, `style.touchAction = "pan-y"`, canvas `aria-hidden`, and an `aria-hidden` label layer whose `div[data-label=<place>]` are positioned each frame by projecting the room's top-centre (labels with overlapping rectangles are nudged up in 4 px steps).
  - Behaviour: tone changes tween light and window over 600 ms, staggered 180 ms per room in `PLACES` order (instant when `calm`); `focus` flies the camera to `fitCamera(room)` over 900 ms (instant when `calm`), `null` returns to the whole house; mouse drag tilts ±20° around the y axis and ±8° pitch, springing back over 1.2 s after release; touch never rotates; `pointerup` without movement raycasts and calls `onSelect`; vignettes skipped when `calm`. `IntersectionObserver` and `visibilitychange` drive `stage.setVisible`. Context loss, a loader error or any throw in setup calls `onFallback`.

- [ ] **Step 1: Write the failing tests** — `look` table for all four tones; `tweenValue` at start, middle (ease 0.5 → midpoint), end, before start, after end; `ease(0)=0`, `ease(1)=1`, monotone on a grid.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseLooks.test.ts` — FAIL.
- [ ] **Step 3: Implement** the modules and the wrapper.
- [ ] **Step 4: Run** — PASS; then look at it in the browser at 390, 768, 1440 (light and dark scheme) and iterate on composition, colour and light until it reads as one crafted object: no z-fighting, no aliased edges at high quality, cut faces crisp, lit rooms clearly warm against dark ones. Save screenshots to the scratchpad for the commit description.
- [ ] **Step 5: Commit** `feat(house): the cut-away Altbau, lit by cover`.

### Task 6: Page placement, compare controls, room focus

**Files:**
- Create: `frontend/src/ui/ViewSwitch.tsx` (segmented control "Liste" / "Ihr Zuhause", buttons with `aria-pressed`)
- Create: `frontend/src/ui/HouseCompare.tsx` (pickers "Ihr Tarif", "Im Vergleich", toggle button, compare line)
- Rewrite: `frontend/src/ui/HouseView.tsx` (no `FloorPlanDrawing`; visual box reserved at `aspect-[4/5] sm:aspect-[16/10]`; room buttons; proof panel with a "Ganzes Haus" button that clears focus, Escape does the same)
- Modify: `frontend/src/app/useHouse.ts` (base and rival tariffs, `showing: "base" | "rival"`, `rival` default from `defaultRival`, verdict re-asked for the shown tariff), `frontend/src/app/ResultsScreen.tsx` (switch at the top, URL `?ansicht=haus`, list or house, never both)
- Modify: `frontend/src/app/sceneSupport.ts` (`canShowScene()` = WebGL2 only; `prefersCalm()` unchanged)
- Test: `frontend/tests/houseCompareLine.test.ts`, `frontend/e2e/house.spec.ts`

**Interfaces:**
- Consumes: `defaultRival`, `diff`, `TariffCover`, `CoverDiff` (Task 1); `ALTBAU` (Task 2); `HouseScene` (Task 5).
- Produces: `compareLine(diff: CoverDiff, labels: Record<PlaceId, string>, format: (cents: number) => string): string` in `HouseCompare.tsx`. Exact copy:
  - rival dearer, improved non-empty: `"+31,20 € im Jahr: Küche, Flur und Keller werden hell."`
  - rival cheaper or equal: `"31,20 € günstiger im Jahr, und Küche wird hell."` / `"Gleicher Preis, und Küche wird hell."`
  - worsened non-empty, appended: `" Dafür wird Café dunkler."` (plural "werden … dunkler")
  - no rival: `"Kein anderer Tarif deckt mehr ab, ohne woanders weniger zu zahlen."`
  - "hell" means score rises to 2; a rise to 1 says "teilweise hell".
- Test ids kept: `house`, `house-place[data-place][data-tone]`, `house-proof`, `house-tally`, `verdict`, `citation`, `house-scene`; new: `view-switch`, `house-compare`, `compare-line`, `compare-toggle`, `house-stills` (Task 8). `#house-tariff` becomes `#house-base`; new `#house-rival`.

- [ ] **Step 1: Write the failing tests** — `compareLine` for each copy case above, including list joining (one, two, three places) and singular/plural verbs. Rewrite `e2e/house.spec.ts` first test: after COMPLETE, `view-switch` "Ihr Zuhause" → URL has `ansicht=haus`, list hidden; base `nordlicht-hausrat-basis`, rival `nordlicht-hausrat-komfort`; `compare-line` contains "Keller" and the formatted difference; `compare-toggle` flips `house-place[data-place=keller]` `data-tone` bad → good; click Keller → proof with `data-outcome` and a citation, single verdict request with `advisory-session`; `house-scene` `data-frames` is the same before and 1.5 s after the last interaction (render on demand); at phone-390 a touch swipe starting on the canvas changes `window.scrollY` and a tap on the canvas focuses a room; `expectSound`; CLS ≤ 0.01; no console errors.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/houseCompareLine.test.ts` and `pnpm exec playwright test e2e/house.spec.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both — PASS at all three widths.
- [ ] **Step 5: Commit** `feat(house): Ihr Zuhause, and what the better tariff buys`.

### Task 7: Ten years as a scrubbable timeline

**Files:**
- Modify: `frontend/src/app/useHouseYears.ts` (add `scrub(year: number)`; `shownYears` driven by playback or scrubbing; `pulse` becomes `play: { place, at } | null` for the vignette of the latest passed event), `frontend/src/ui/HouseYears.tsx` (range input `#years-scrub` min 0 max 10 step 1 with `aria-valuetext="Jahr n von 10"`, "Abspielen" plays from 0, event list grows with the scrubber)
- Test: `frontend/tests/houseYears.test.ts` (unchanged pure functions stay green), `frontend/e2e/house.spec.ts`

**Interfaces:**
- Consumes: `HouseScene` `play` prop (Task 5).
- Produces: `useHouseYears(...)` result gains `scrub(year: number): void`, `play: { place: PlaceId; at: number } | null`; `pulse` is removed.

- [ ] **Step 1: Write the failing e2e** (reduced motion): `/vergleich?jahre=5&ansicht=haus`, base Basis; set `#years-scrub` to 10 → `years-events li` count 2, first contains "Flur" and "Nicht versichert: Versicherer 0,00 €"; set to 3 → count 1; switch base to Komfort → first event no longer "Nicht versichert"; `house-scene` still present (3D shows under reduced motion) and `data-frames` constant after the change settles; "Anderer Verlauf" changes `jahre`.
- [ ] **Step 2: Run** `pnpm exec playwright test e2e/house.spec.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS; `pnpm exec vitest run` all green.
- [ ] **Step 5: Commit** `feat(house): ten years on a timeline you can drag`.

### Task 8: Stills fallback

**Files:**
- Create: `frontend/scripts/house-stills.mjs` (Playwright library against `vite dev`; opens `/haus-atelier?tones=<all-bad|all-good|all-wait>` at 1600×1000 and 800×1000, waits for `data-ready`, screenshots the canvas with transparent background, encodes WebP quality 82 via `canvas.toBlob` in the page; writes `public/house/stills/{base,good,wait}-{1600,800}.webp` and `stills.json` with each room's screen polygon per size)
- Create: `frontend/src/app/HouseAtelier.tsx` (route registered only when `import.meta.env.DEV`; renders `HouseScene` full-bleed with `calm` and fixed tones from the query)
- Create: `frontend/src/ui/HouseStills.tsx` (`picture` of `base`, plus `good` and `wait` layers clipped per room with CSS `clip-path: polygon(...)` from `stills.json` passed as props; `data-testid=house-stills`, `aria-hidden`)
- Modify: `frontend/src/app/ResultsScreen.tsx` (stills when `!canShowScene()` or after `onFallback`)
- Test: `frontend/e2e/house.spec.ts`

**Interfaces:**
- Consumes: `HouseScene` (Task 5), `ALTBAU` (Task 2).
- Produces: `HouseStills` props `{ polygons: Record<"1600" | "800", Record<PlaceId, string>>; tones: Record<PlaceId, RoomTone> }`; `stills.json` is imported in `app` (static JSON import).

- [ ] **Step 1: Write the failing e2e** — with `page.addInitScript` making `HTMLCanvasElement.prototype.getContext` return `null` for `webgl2`: `house-stills` visible, no `house-scene`, Keller button still opens the proof; with `page.route("**/house/furniture.glb", r => r.fulfill({ status: 404 }))`: stills appear after the failure, no uncaught console error; dark colour scheme run passes `expectSound`.
- [ ] **Step 2: Run** `pnpm exec playwright test e2e/house.spec.ts` — FAIL.
- [ ] **Step 3: Implement**, run `node scripts/house-stills.mjs`, commit the images; budget check for stills now active.
- [ ] **Step 4: Run** the e2e and `node scripts/bundle-budget.mjs` — PASS, stills ≤ 400 KB.
- [ ] **Step 5: Commit** `feat(house): painted stills when 3D is not possible`.

### Task 9: Finish

**Files:**
- Modify: `docs/tickets/0011-das-haus-3d-coverage.md` ("As built" rewritten for the redesign), `README.md` (walkthrough step: "Ihr Zuhause", Basis vs Komfort, a room, the timeline), `frontend/scripts/bundle-budget.mjs` if thresholds need the comments updated (thresholds stay)

- [ ] **Step 1: Run** `make verify` — expect exit 0, Playwright all passed at 390/768/1440, budgets ok.
- [ ] **Step 2: Measure** in the built-in browser on the prod-like build: idle `data-frames` constant for 10 s; median animated frame time at 390 px with CPU throttling ×4 (DevTools protocol) and the quality tier it settled on; note both in the ticket.
- [ ] **Step 3: Commit** `docs(house): as built` with screenshots at three widths listed in the description (paths in the scratchpad, not committed).
