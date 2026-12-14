# 0011 "Das Haus": coverage as a place you can walk around

Status: done (first slice, Hausrat). See "As built" at the end.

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

- **Batch endpoint:** `POST /api/v1/tariffs/verdicts:batch` (`AssessScenarios`) asks `AssessClaim` for every cell, so the rules engine and the citation check are the only deciders. Cells omit the full clause texts (quotes stay). Up to 24 tariffs × 7 claims; one bad cell fails the batch. A seeded property test checks that every cell equals the single verdict. About 150 ms for the full 24 × 7 on the laptop.
- **Places:** seven, as planned. The terrace became "Einbruch, Schmuck gestohlen" (valuables), because a plain burglary is covered by every tariff and would always be green. Places that differ across the 24 tariffs: Wohnzimmer, Küche, Keller, Flur.
- **3D:** plain three.js (named imports), not react-three-fiber with drei. With r3f the lazy chunk measured 243 KB gzip; with three.js alone it is 140 KB. `frontend/scripts/bundle-budget.mjs` runs after every build in `make e2e`: entry ≤ 125 KB, 3D chunk ≤ 180 KB, and three.js must not be in the entry chunk.
- **Fallback:** with reduced motion, without WebGL2, or if the scene throws, the 2D SVG plan stands in. The seven buttons are the interface in every case; the drawings are `aria-hidden`. A pointer on a room in 3D does what the room's button does.
- **Played years:** ten years instead of one. At the model's rates a household has about one claim every nine years, so a single year is almost always empty. Events come from the new `simulate_years` in the Rust kernel, which has golden values that native and WASM must match. Each event's payout comes from the batch endpoint for the tariff shown; at most seven events per run are priced, and any others are counted as the household's and said so. The seed is in the address (`?jahre=`).
- **Long run:** mean and bad year (worst 5 %, stressed parameters) over 20,000 simulated years per tariff. Uncovered losses count in full; sub-limits and cuts are not modelled there, and the text says so.
- **Not done:** room labels inside the 3D model (the buttons carry them); the street scene, price tower and breakable chain stay follow-ups.
