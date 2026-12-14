# 0011 "Das Haus": coverage as a place you can walk around

Status: proposed, after v1.0.0. Not started.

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
