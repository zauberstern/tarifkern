# 0011 "Das Haus": coverage as a place you can walk around

Status: done (Hausrat; redesigned 2026-12-14). See "As built" at the end.

## Why

Comparison sites show coverage as a table. People don't think in tables; they think "what if the pipe in the bathroom bursts?" TarifKern already has every piece needed to answer that in place: the rules engine with verified citations (ADR 0013), the seeded loss simulation in WASM (ADR 0012), the PLZ rain class, the explain tree and the advisory chain. This ticket puts them into one scene: the user's home as a cut-open 3D house, where each room shows what the chosen tariff pays when something happens there.

The game is finding gaps, never buying faster. There are no timers, streaks or rewards tied to a purchase (§ 61 VVG documentation duty; the advice must stay advice).

## Scope of the first slice (Hausrat only)

1. **The house.** A low-poly cutaway built from the intake: living area sets the floor plan size, the build-year class only the style. Six rooms or places, each bound to rule slugs that already exist:

   | Place | Scenario | Rule slugs |
   |---|---|---|
   | Bad | Rohrbruch | leitungswasser, reinigungswasser |
   | Terrassentür | Einbruch | einbruch, kein-einbruch, offenes-fenster |
   | Dach | Sturm | sturm |
   | Küche | Brand | brand, grob-verzicht / grob-kuerzung |
   | Keller | Starkregen | elementar (water height from the PLZ rain class) |
   | Flur | Fahrrad gestohlen | fahrrad-grenze |
   | Café (outside) | Laptop gestohlen | unterwegs |

2. **Colour = verdict.** A new endpoint evaluates one canonical claim per place against every Hausrat tariff in the search: `POST /api/v1/tariffs/verdicts:batch` → `{tariffId: {place: {outcome, payout, citations}}}`. Same `RuleEvaluator` and `VerdictVerifier`; nothing new decides coverage. Green = covered, amber = limited, red = not covered, grey = undetermined. Switching tariffs repaints the house.

3. **Tap a place → the proof.** The verdict panel with the verbatim, highlighted quote (the existing `ClauseProver` view). Each look is a `CLAUSE_VERDICT` on the advisory record, so exploring the house becomes documented advice.

4. **"Ein Jahr in 30 Sekunden".** One seeded simulated year plays on the house: events appear in their rooms, the deductible leaves the wallet, the insurer pays the rest. Then the 10,000 paths as a cost landscape (mean and the bad year). The seed is shown and in the URL, so a run replays exactly (INV-04).

## Out of scope for the slice

Wohngebäude and Haftpflicht scenes (a street scene for liability), the price tower, the breakable chain on the receipt. Each is a small follow-up once the scene exists.

## Constraints

- **Progressive enhancement.** `react-three-fiber` + `drei`, lazy-loaded only after `quote_complete`, its own chunk with a size budget (target ≤ 180 KB gzip) checked in the build. The first-quote time and CLS targets must not move.
- **No WebGL, `prefers-reduced-motion`, or a screen reader:** the same data as a 2D SVG floor plan with the same buttons. The 3D canvas is decoration over an accessible DOM; every place is a real `<button>` (≥ 44 px at 390 px) with the verdict in its name. axe stays at zero serious violations.
- **Layers.** The scene is `ui` (props only). Placing rooms and mapping verdicts to colours is pure code in `kernel`, tested with Vitest. The batch call lives in `transport`.
- **Determinism.** The colours come only from verified verdicts; the simulation only from the WASM kernel with a stated seed.

## Done when

- Vitest: place → scenario → expected outcome for a fixed tariff fixture; colour mapping total over all four outcomes.
- PHPUnit: the batch endpoint returns exactly what N single verdicts return (property test), and refuses more than 24 tariffs × 7 places.
- Playwright at 390 / 768 / 1440: tap Bad on a Basis tariff and a Komfort tariff, see different colours and the cited sentence; the 2D fallback with reduced motion; axe clean; CLS ≤ 0.01; first-quote time unchanged.
- `make verify` green.

## As built

The first slice shipped on main as a tinted box beside a 2D plan. The redesign (`docs/superpowers/specs/2026-12-14-das-haus-redesign-design.md`) replaced the view; this is what exists now.

- **Batch endpoint:** `POST /api/v1/tariffs/verdicts:batch` (`AssessScenarios`) asks `AssessClaim` for every cell, so the rules engine and the citation check are the only deciders. Cells omit the full clause texts (quotes stay). Up to 24 tariffs × 7 claims; one bad cell fails the batch. A seeded property test checks that every cell equals the single verdict. About 150 ms for the full 24 × 7 on the laptop.
- **Places:** seven. The terrace is "Einbruch, Schmuck gestohlen" (valuables), because a plain burglary is covered by every tariff and would always be green. Places that differ across the 24 tariffs: Wohnzimmer, Küche, Keller, Flur.
- **Where it lives:** a switch at the top of the results, "Liste" or "Ihr Zuhause" (`?ansicht=haus`). One or the other, never both; choosing a tariff still happens in the list (§ 61 VVG).
- **The picture:** a cut-away Frankfurt Altbau at dusk, plain three.js. Light is cover: a room the tariff pays for is lit warm, a limited one dimly amber, an uninsured one stays dark with its damage showing (water in the cellar, a puddle in the bath, loose tiles, no bicycle, no laptop). Each room's lamp is a shader term on that room's own materials, so light never leaks through a slab into an uninsured room. Furniture is the Kenney Furniture Kit (CC0), recoloured and packed into one GLB by `scripts/house-assets.mjs`; the sky light is Poly Haven's kloppenheim_06 (CC0). Ambient occlusion, bloom, AgX tone mapping, soft shadows.
- **What a better tariff buys:** your tariff sits beside the cheapest one that pays at least as much in every room (`kernel/houseCompare.ts`). One sentence says what the difference costs and which rooms it lights ("+31,20 € im Jahr: Küche, Flur und Keller werden hell."); a toggle shows the house under it. When nothing better exists, it says so and the toggle is off.
- **A room:** tap it in the picture or its button; the camera moves in and the proof opens with the cited sentence. Each look is a `CLAUSE_VERDICT` on the advisory record. "Ganzes Haus" or Escape returns.
- **Ten years:** a slider walks the simulated decade (`#years-scrub`); passing a claim plays that room's 2.4 s scene. Events come from `simulate_years` in the Rust kernel (golden values match native and WASM); payouts from the batch endpoint for the tariff shown; the seed is in the address (`?jahre=`). Ten years instead of one because a household has about one claim every nine years.
- **Long run:** mean and bad year (worst 5 %, stressed parameters) over 20,000 simulated years per tariff. Uncovered losses count in full; sub-limits and cuts are not modelled there, and the text says so.
- **Responsiveness:** frames are drawn only while something moves. The quality tier steps down after eight slow frames, and on a software renderer (SwiftShader, llvmpipe: blocklisted GPUs, VMs, headless browsers) the scene starts on the lowest tier. Touch scrolls the page; only mouse tilts the house. Reduced motion keeps the house but stills every movement.
- **Without 3D:** no WebGL2, a failed asset load or a lost context show painted stills of the same scene (`scripts/house-stills.mjs`): a dark base with each insured room's lit still clipped to its outline, and the same labels. The seven buttons carry everything in every case; pictures are `aria-hidden`.
- **Budgets** (checked after every build by `scripts/bundle-budget.mjs`): entry 118.1 KB (≤ 125 KB), 3D chunk 169.4 KB (≤ 180 KB; a 60-line reader for our own GLB replaced GLTFLoader to stay under), model + sky 151.5 KB (≤ 600 KB), stills 195.7 KB (≤ 400 KB).
- **Measured** on the production build at 390 px (device pixel ratio 3, capped at 2) with the CPU throttled ×4 through the DevTools protocol, Apple M2 over Metal: no frame drawn in 10 s at rest; switching tariffs draws 38 frames at a median and 90th percentile of 16.7 ms, and the tier stays high. Throttling the CPU does not slow the GPU, so this says nothing about a weak phone GPU; the step-down covers that case.
- **Not done:** Wohngebäude and Haftpflicht scenes, the price tower and the breakable chain stay follow-ups.
