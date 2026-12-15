# Das Haus, first redesign ("Light is cover"): rulings and deferred minors

Extracted from the execution ledger of docs/superpowers/plans/2026-12-14-das-haus-redesign.md (2026-12-15). Several minors were fixed in the second pass; see 0011-das-haus-street-ledger.md.

## Rulings

- - T5→T6/T7/T8: HouseScene props (play replaces pulse in T7; T6 must pass play=null until T7) — Ruling: T6 passes play derived from existing pulse as {place, at: now} until T7 — keeps app compiling — cost: none.
- - T2 removes floorPlan while HouseView still uses FloorPlanDrawing until T6 — Ruling: T2 leaves FloorPlanDrawing/floorPlan in place until T6 deletes them together — avoids a broken intermediate build — cost: none.
- Task 2: Ruling: Room gains anchor: Vec3 (where the hazard and vignette sit; the bicycle is code-built, not a Kenney model, so it cannot be a Furniture entry) — needed by T5 vignettes — cost if wrong: one field. Furniture y may be above the floor (wall lamps, things on tables) — test checks y within the room's height.
- Task 3: Ruling: only @gltf-transform/core (MIT, one dep), merge/bake written in the script; no @gltf-transform/functions (pulls native sharp) and no quantisation — the 33 models are 107 KB gzip raw, far under 600 KB — cost if wrong: a larger file later, add quantise then.
- Task 4: Ruling: the scene draws its own dusk backdrop (gradient texture as scene.background) inside a rounded frame, instead of a transparent canvas on the page colour — bloom and AgX tone mapping corrupt alpha, and dusk is the art direction anyway — cost if wrong: the frame reads as a picture rather than an object on the page.
- Task 4: Ruling: no GTAO half-resolution option in three r187's GTAOPass; AO runs at full size on the high tier only — cost: some GPU time on high tier, the governor steps down if slow.
- Task 5: Ruling: room lamps are not three.js point lights but a per-room shader term (onBeforeCompile on per-room material clones) — real point lights leak through slabs without six-face shadow maps per light, which would light uncovered rooms and break "light is cover"; per-room terms cannot leak and cost less on phones — cost if wrong: no contact shadows from lamps (the dusk key light still casts shadows).
- Task 5: Ruling: bad rooms show moonlight as a small cool fill (look().color is the moon colour, light 0 means lamp off) — matches spec "cold blue moonlight".
- Task 5: Ruling: flur rearranged so the bike leans along the back wall (side view reads as a bike); door moved right, coat rack to the front — layout data only, tests unchanged.
- Task 5: Ruling: placeLabels (label overlap avoidance) added to fit.ts with tests — the spec's Done-when names label layout tests; the plan forgot the function.
- Task 5: Ruling: a 60-line GLB reader for our own packed furniture file replaces three's GLTFLoader (13.8 KB gzip) — the 3D chunk was 186.7 KB against the 180 KB budget with AO, bloom and the sky light all kept; the file's shape is fixed by our script and the reader is tested against it — cost if wrong: a later asset with textures needs the real loader and budget room.
- Task 6: Ruling: CoverDiff gains full: PlaceId[] (improved places the rival pays in full) — compareLine must tell 'hell' from 'teilweise hell' and only the kernel knows scores — cost: one field.
- Task 6: Ruling: compareLine takes CoverDiff | null (null = no rival) — the 'no rival' copy needs an input; cost: none.
- Task 6: Ruling: without WebGL the visual box shows one plain sentence until Task 8 brings the stills — keeps every commit shippable — cost: none after T8.
- Task 6: Ruling: quality steps down after the median of 8 animated frames, not 20 — at 150 ms a frame 20 samples outlast the whole light-up, so a slow GPU never stepped down (seen as e2e flakiness under 4 parallel WebGL browsers) — cost: a device with a brief hitch may drop AO a little early.
- Task 6: Ruling: a software WebGL renderer (SwiftShader, llvmpipe, Basic Render) starts the scene on the low tier — headless e2e Chrome renders on the CPU and 4 such browsers starved the page for 15 s; real users on blocklisted GPUs/VMs hit the same path — cost: e2e never exercises AO/bloom; their look is checked by hand and by the stills (T8).
- Task 7: Ruling: the hook's playback starter is renamed start() so play can be the vignette cue the brief names — cost: none.
- Task 8: Ruling: stills keep the opaque dusk backdrop (not transparent) — T4 ruled the backdrop is part of the scene; the base still is the whole picture and the good/wait layers are clipped over it — cost: none.
- Task 8: Ruling: HouseScene onReady reports each room's screen outline (convex hull of its box, in % of the canvas) and the label positions; stills.json carries both and HouseStills draws the same pills — the plan's props had polygons only, without names the stills read worse than the scene — cost: one extra field.
- Task 8: Ruling: HouseScene takes an optional quality that overrides the start tier (atelier ?quality=high) — the stills run in headless Chrome, which T6 sends to the low tier — cost: none in production (prop unused there).
- Task 8: Ruling: the base still shows the roof dark but without loose tiles (tone none) — the tiles float above the roof line, outside any clip outline, so they showed on an insured roof — cost: without WebGL an uninsured roof reads by darkness and its red dot, not by tiles.

## Deferred minors

- Final: minor (deferred): M-1 lighting effect animates one frame on every parent re-render (memoise order/tones)
- Final: minor (deferred): M-2 mouse drag released outside the canvas leaves the tilt (pointer capture)
- Final: minor (deferred): M-3 late sky load on a disposed stage; RenderPass/OutputPass not disposed
- Final: minor (deferred): M-4 roof vignette allocates a GL buffer per frame
- Final: minor (deferred): M-5 GLB reader does not bounds-check accessors or check accessor types
- Final: minor (deferred): M-6 WebGL probe context in canShowScene never released
- Final: minor (deferred): M-7 touch devices start on the medium tier without a ruling
- Final: minor (deferred): M-8 undetermined rooms look not covered in the stills (base still paints them bad)
- Final: minor (deferred): M-9 compare toggle changes its label and also uses aria-pressed
- Final: minor (deferred): M-10 batch verdicts and the ten-year simulation run while the list view is shown
- Final: minor (deferred): M-11 chooseRival(null) while showing the rival leaves showing=rival for the next pick
- Final: minor (deferred): M-12 no e2e for "no better tariff exists" (unit tests only)
