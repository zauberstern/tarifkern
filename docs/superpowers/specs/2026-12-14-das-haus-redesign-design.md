# "Das Haus", redesigned: light is cover

Date: 2026-12-14. Status: approved direction (Kartik, "run with it"); this document writes it down.
Replaces the first slice of ticket 0011 (coloured boxes). The batch endpoint, the rules, the
`simulate_years` kernel function and the advisory record stay; the scene, the page placement and
the interaction are rebuilt.

## Why

The first version answers "what does this one tariff do, room by room" with tinted boxes. It does
not help anyone decide anything, it looks like a placeholder, and it is buried under 24 quotes.
The decision people actually face on a comparison page is: **"Is the more expensive tariff worth
it, and what exactly does the extra money buy?"** The house should answer that in two seconds,
and look like something made with care.

## The idea in one sentence

A hand-built cut-away model of a Frankfurt Altbau home at dusk, where **insured rooms are lit and
gaps stay dark**; choosing a better tariff switches the lights on, room by room, with the price of
doing so.

## What the user sees and does

1. **Entry.** When all quotes are in, the results page shows a two-way switch at the top: "Liste"
   and "Ihr Zuhause". The house view is one tap away, never below the fold. On first arrival the
   list stays the default (the comparison is the page's job); the switch is visible without
   scrolling at 390 px.
2. **The model.** A vertical section through a narrow Altbau (fits phones in portrait and a
   desktop column): attic under the roof, an upper floor (bathroom, kitchen), a ground floor
   (living room with terrace door, hallway with bicycle), a cellar (washing machine, boxes), and a
   café table on the pavement outside. Dusk sky light; the walls facing the viewer are cut away.
3. **Light is cover.** For the tariff shown:
   - covered (COVERED): warm interior light, glowing window, lamp on;
   - limited or cut possible (LIMITED, REDUCTION_POSSIBLE): dimmer amber light and a small "Grenze" or "Kürzung" tag;
   - not covered (NOT_COVERED): room dark, cold blue moonlight, the danger visible (water on the
     cellar floor, terrace door ajar, empty bicycle hook);
   - undetermined: dark grey, tagged "offen".
   Floating labels name each room and its verdict in words, so colour is never the only signal.
4. **Compare: what the extra money buys.** Two pickers, "Ihr Tarif" (default: the cheapest) and
   "Im Vergleich" (default: the cheapest tariff that pays more in at least one room and less in none, if any).
   A toggle switches the house between them; the rooms that improve light up one after another,
   and a line says: "+31,20 € im Jahr: Keller und Flur werden hell." If nothing is better, it
   says so. This is information, not a sales push (VVG § 61): no "buy" button in this view;
   choosing still happens in the list.
5. **Into a room.** Tapping a room (in the model or its button) moves the camera into it, plays
   the claim as a short vignette (pipe bursts, pan catches fire, rain floods the cellar, storm
   lifts roof tiles, terrace door forced, bicycle gone, laptop snatched), and shows the verdict
   with the quoted policy sentence beside it. The verdict request goes on the advisory record, as
   today.
6. **Ten years.** A timeline you can drag ("Jahr 0 … 10") or play. Each simulated claim appears in
   its room as the scrubber passes it, with who paid what; totals update. Seed in the address
   (`?jahre=`), as today. The long-run line (mean and bad year) stays.

## Goals

- A real decision aid: the price of closing each gap, visible at once.
- Looks crafted and coherent: one art direction, one palette, one light design. Nothing that
  looks like stock assets thrown together.
- Smooth on a mid-range phone; no battery drain at rest.
- Fully usable without the 3D: every fact and action is also in the DOM.

## Non-goals

- Photorealism. The look is a stylised diorama (soft clay-like materials, warm light), because a
  coherent stylised look ages well and stays small.
- Free camera flight, zoom, VR, a floor-plan editor, the user's real flat layout.
- Wohngebäude and Haftpflicht scenes (later, reusing the renderer).

## Anti-goals (failure even if it works)

- Looks like patchwork: mixed art styles, default materials, z-fighting, aliasing, popping.
- Hijacks page scrolling on touch screens.
- Pushes the purchase or hides that the claims are simulated.
- Makes the comparison page slower: first quote and layout stability must not change.

## Constraints

- Layers as enforced today: `ui` props-only; pure logic in `kernel` with Vitest; fetches in
  `transport`; wiring in `app`. Coverage is decided only by the server's rules (INV-10); the
  simulated claims only by the WASM kernel with a stated seed (INV-04).
- German UI text; works at 390, 768, 1440 px; axe zero serious; CLS ≤ 0.01 on the results page.
- Bundle: entry chunk ≤ 125 KB gzip; the lazy 3D code chunk ≤ 180 KB gzip (checked after every
  build). Model and lighting files load separately, after the page is usable; target ≤ 600 KB
  together, compressed in transit.
- Licences: only CC0 or MIT assets and code, each listed in `frontend/public/house/CREDITS.md`
  with source URL and licence.
- No suppressions; gate files untouched.

## Approaches considered

1. **three.js, hand-written scene code, Kenney CC0 models restyled, three's own post-processing
   (chosen).** Keeps today's stack and bundle discipline; every pixel is ours to direct. Cost: more
   scene code to write.
2. **react-three-fiber with drei.** Faster to write, but measured at 243 KB for the code chunk
   before any effects, over budget; and drei pulls helpers we do not need.
3. **Pre-rendered video or image sequences from Blender.** Highest image quality, but cannot show
   arbitrary tariff combinations (3^7 lighting states) or claim timelines, and needs Blender in
   the build.

## Decided parts of the how

- **Assets.** Kenney Furniture Kit 2.0 (CC0, 140 GLB models, named untextured materials: wood,
  metal, carpet, glass, lamp, plant …). About 30 models are used. A build script (Node,
  `@gltf-transform/core` + `functions`, MIT, dev dependency) merges them into one `house.glb`
  with quantised geometry (KHR_mesh_quantization, no decoder needed) and replaces materials by
  name with our palette. The bicycle is modelled in code in the same style (no CC0 bicycle in the
  kit). Architecture (walls with window openings, floors, roof, cut faces, plinth) is generated in
  code for exact fit. Sky light: Poly Haven `kloppenheim_06_puresky` (CC0, Frankfurt), reduced to
  a small HDR for environment lighting only; the page colour stays the background.
- **Art direction.** Palette derived from the site tokens (paper, ink, good, wait, bad): walls warm
  off-white, floors honey wood, cut faces ink-dark, so the section reads like an architectural
  model. Materials: rough, matte, slight sheen on glass and metal. Interior lights warm 2700 K;
  moonlight cool. ACES or AgX tone mapping, sRGB output.
- **Rendering.** WebGL2. Soft shadows from one dusk key light (PCF soft, one shadow map). Ambient
  occlusion (three's GTAO pass) and a gentle bloom on lit windows and lamps, multisampled. Room
  lights are point lights without shadows plus emissive window panes.
- **Responsiveness.** Render on demand: frames are drawn only while something moves (camera
  move, transition, vignette, drag); idle costs nothing. Paused when scrolled out of view or the
  tab is hidden. Pixel ratio adapts: starts at min(devicePixelRatio, 2), drops to 1 and switches
  off AO and bloom if frames take over 24 ms. Camera framing fits the model to the canvas aspect
  (portrait and landscape). Pointer drag on desktop tilts the model within ±20°; on touch,
  dragging does not rotate (the page scrolls); tap selects.
- **Accessibility.** The canvas is `aria-hidden`. The room buttons (name + verdict), the two
  tariff pickers, the compare toggle, the timeline (a real range input) and the verdict panel are
  DOM. Floating labels are DOM elements positioned over the canvas, `aria-hidden` (the buttons
  carry the same text). Reduced motion: the 3D still shows, but with no camera flights,
  vignettes or auto-play; changes are instant.
- **Fallback without WebGL2 (or if the scene fails).** Pre-rendered stills of the same model:
  one base image (all rooms dark) plus one lit and one amber overlay per room, rendered by a
  script from the real scene in headless Chromium and stored as WebP, composited with CSS. Same
  look, no 3D.
- **Compare logic** (pure, in `kernel`, tested): per tariff a score per place (covered 2, limited
  or cut 1, else 0). The default comparison tariff is the cheapest one whose score is at least
  as high in every place and higher in one; ties by total score, then id. The price difference
  and the improved places are reported.

## Left to the builder

Exact room layout and furniture placement; camera paths and timings; vignette effects
(particles, shaders) as long as they are cheap and stylistically consistent; the stills script
details; how labels avoid overlapping on small screens.

## Done when

- Vitest: compare logic (dominance, defaults, ties, no better tariff), label layout, camera fit.
- PHPUnit unchanged and green.
- Playwright at 390/768/1440: switch to "Ihr Zuhause"; pick Nordlicht Basis vs Komfort; the
  compare line names Keller and the price difference; a room opens its verdict and quote; the
  timeline with `?jahre=5` shows two claims; reduced motion shows the 3D without auto-play;
  a forced no-WebGL run shows the stills; axe clean; CLS ≤ 0.01; first-quote timing unchanged.
- Measured: idle frame count is zero after transitions; bundle and asset budgets pass.
- Screenshots at three widths attached to the commit description for review.
