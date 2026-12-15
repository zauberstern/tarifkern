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

The first slice shipped on main as a tinted box beside a 2D plan. The redesign (`docs/superpowers/specs/2026-12-14-das-haus-redesign-design.md`) replaced the view, and a second pass (`docs/superpowers/specs/2026-12-14-das-haus-street-design.md`) put euros into it and set it in a street. This is what exists now.

- **Batch endpoint:** `POST /api/v1/tariffs/verdicts:batch` (`AssessScenarios`) asks `AssessClaim` for every cell, so the rules engine and the citation check are the only deciders. Cells omit the full clause texts (quotes stay). Up to 24 tariffs × 7 claims; one bad cell fails the batch. A seeded property test checks that every cell equals the single verdict. About 150 ms for the full 24 × 7 on the laptop. Every house request sends `householdValueCents = living area × 650 €/m²`, so § 75 underinsurance can apply.
- **Places:** seven. The terrace is "Einbruch, Schmuck gestohlen" (valuables), because a plain burglary is covered by every tariff and would always be green. Places that differ across the 24 tariffs: Wohnzimmer, Küche, Keller, Flur.
- **Where it lives:** a switch at the top of the results, "Liste" or "Ihr Zuhause" (`?ansicht=haus`). One or the other, never both; choosing a tariff still happens in the list (§ 61 VVG). The house page's own UI is a lazy chunk, and its verdicts load only when the house view opens.
- **What you have:** three switches, "Fahrrad" (Flur), "Laptop unterwegs" (Café) and "Keller genutzt" (Keller), mirrored to `?hat=` (absent: all owned; empty: none). A room you don't have is dark grey and quiet: no note, no bike or laptop, and it leaves the tally and the comparison. The switches filter after the simulation, so a seed replays the same years. A "Wertsachen" switch was dropped: the ten years put burglary and broken glass in the same room, so it would have removed unrelated events.
- **The picture:** a cut-away Frankfurt Altbau at dusk in a street, plain three.js. Light is cover, and it scales with the square of what the tariff pays (AgX is close to logarithmic, so a linear half lamp still read as fully lit). A room paid in full is lit warm, whatever the deductible; the note names the deductible instead. "Kürzung möglich" is a fixed 60 % light and the note says "zahlt bis", never full payment. An underinsured room dims to what it pays, a cut room to its ceiling. An uninsured room stays dark with its damage showing (water in the cellar, a puddle in the bath, loose tiles, fire on the stove, no bicycle, no laptop). Each room's lamp is a shader term on that room's own materials, so light never leaks through a slab. Furniture is the Kenney Furniture Kit (CC0) in one GLB (`scripts/house-assets.mjs`); the sky light is Poly Haven's kloppenheim_06; walls, floors and roof take CC0 WebP textures loaded with `createImageBitmap` (credits in `public/house/CREDITS.md`). The outer faces are stone; the section cut, slab tops included, stays plain ink. The attic shows rafters, trusses and knee walls; the skylight was dropped because no slope window read as a window from the resting camera.
- **The street:** a lazy module added once the house is drawn: neighbour houses with a few lit windows, pavement, kerb, road, a street lamp, a tree and the café on the pavement with a shopfront and awning. If it fails to load, the house stands on its old ground; textures that fail leave flat colours. Neither switches to the stills.
- **Notes:** euros sit at the thing at risk, as DOM pinned to projected anchors (so they also work over the stills): "Starkregen 5.000 € · zahlt 0 €", and in compare mode the other tariff's payout and the yearly price gap. Example claims are called "Beispielschaden" in the legend. A note stands inside its own room where it can, else just outside it, else in the margin beside the house at its object's height with a horizontal leader (Küche, Wohnzimmer and Keller to the left, Flur and Bad to the right); always clear of every label, every other note, the café and the object it names. One that finds no spot is dropped (focusing the room still shows it). Wide screens show up to four: rooms not paid in full, or in compare mode the rooms that change, the largest sum first. At rest a compare note gives the other tariff's payout only ("Komfort: zahlt 5.000 €"); the yearly price gap joins it when the room is focused. Below the wide breakpoint only the focused room has a note. Measured at 1600 × 1000 (scene box about 700 px wide), Nordlicht Basis: three notes at rest (Keller and Flur in their rooms, Küche in the left margin); compared with Komfort: two (Keller, Küche); the e2e asserts at least two in both at 1440. A tariff that pays everything in full shows none at rest: the labels already say "bezahlt".
- **What a better tariff buys:** your tariff sits beside the cheapest one that pays at least as much in every room you have (`kernel/houseCompare.ts`), compared by euros in cents and, at equal payout, a cut counting worse than full cover. One sentence says what the difference costs and which rooms it lights ("+98 € im Jahr: Küche und Keller werden hell, Flur wird teilweise hell."); a caption under the scene puts ten years of extra premium against the largest gap it closes ("Zehn Jahre Aufpreis (981 €) gegen einen Kellerschaden (5.000 €)."). When nothing better exists for what you have, the line says "Für das, was Sie haben, zahlt … nicht mehr als …", the toggle is off and no caption shows; if the compared tariff is worse somewhere, the line adds "Dafür wird … dunkler." and the toggle stays on, so the worse picture can be seen. When the compared tariff goes away under the reader (a room switched off), the house returns to your tariff and an open room's proof is asked again for it.
- **A room:** tap it in the picture or its button; the camera moves in and the proof opens with the cited sentence. Each look is a `CLAUSE_VERDICT` on the advisory record. "Ganzes Haus" or Escape returns.
- **Ten years:** a slider walks the simulated decade (`#years-scrub`); passing a claim plays that room's 2.4 s scene. Events come from `simulate_years` in the Rust kernel; payouts from the batch endpoint, priced in calls of at most seven claims with both tariffs in each, so a decade with more than seven events is still fully priced. The seed is in the address (`?jahre=`). A ledger below adds up premiums, what the insurer paid and what the household carried for both tariffs; its sums equal the timeline's totals.
- **Long run:** mean and bad year (worst 5 %, stressed parameters) over 20,000 simulated years per tariff. Uncovered losses count in full; sub-limits and cuts are not modelled there, and the text says so.
- **Responsiveness:** frames are drawn only while something moves. The quality tier steps down after eight slow frames, and on a software renderer the scene starts on the lowest tier, which loads no normal maps and uses no transmission. Touch scrolls the page; only mouse tilts the house. Reduced motion keeps the house but stills every movement.
- **Without 3D:** no WebGL2, a failed furniture load or a lost context show painted stills of the same scene with the street (`scripts/house-stills.mjs`), the same labels and the same notes. The seven buttons carry everything in every case; pictures are `aria-hidden`.
- **Budgets** (gzip, checked after every build by `scripts/bundle-budget.mjs`): entry 110.0 kB (≤ 125), 3D chunk 174.2 kB (≤ 180), house page 16.4 kB (≤ 40), street 4.8 kB (≤ 30), model + sky 151.5 kB (≤ 600), stills 349.8 kB (≤ 400), textures 308.5 kB (≤ 450).
- **Measured** on the production build at 390 px (device pixel ratio 3, capped at 2) with the CPU throttled ×4 through the DevTools protocol, Apple M2 over Metal, 2026-12-15: no frame drawn in 10 s at rest (frame counter unchanged); three compare toggles drew 34 to 39 frames each at a median and 90th percentile of 16.7 ms. The tier ended at medium in all four runs (the same at the commit before the last fix) with the host's load average between 7 and 10; the earlier pass measured high. After the final fixes (2026-12-15, load 9–10): idle 43 → 43 frames in 10 s, three toggles 37 to 38 frames each at a median and 90th percentile of 16.7 ms, tier high. Throttling the CPU does not slow the GPU, so this says nothing about a weak phone GPU; the step-down covers that case.
- **Screenshots** (2× renders on the M2 over Metal, 1600 × 1000 viewport, scene box only, 2026-12-15, Nordlicht Basis at 80.000 € for 60 m² in Frankfurt):
  - [base-1600.webp](assets/0011/base-1600.webp): Basis alone, three notes.
  - [compare-1600.webp](assets/0011/compare-1600.webp): Basis compared with Komfort, two notes.
  - [compare-rival-1600.webp](assets/0011/compare-rival-1600.webp): the same pair, showing Komfort.
  - [underinsured-1600.webp](assets/0011/underinsured-1600.webp): Basis at 20.000 €, dimmed rooms, four notes (the busiest case).
  - [stills-compare-1600.webp](assets/0011/stills-compare-1600.webp): the stills without WebGL, Flur switched off, compared with Komfort.
- **Calls made after the builder check** (from the spec, all built as stated): household value = living area × 650 €/m² on every house verdict; the deductible never dims a room; "Kürzung möglich" is never shown as full payment; compare by euros, not by the 0/1/2 score, with equal cover at a lower price counting as better; the "Wertsachen" switch dropped; owned switches filter after simulating; batch calls in chunks of seven; house UI and street in lazy chunks with their own budget lines.
- **Not done:** Wohngebäude and Haftpflicht scenes, the price tower and the breakable chain stay follow-ups.
- **Known, left for later:**
  - Phone: the gap between the laptop and the parasol pole is only about 6 px at rest; at 1600 the bike stand and the left tree are cropped; the mansards are cropped at the top.
  - Textures: the Keller walls read like stucco; plank joints show on the rafters; the Bad floor reuses the wall tile (a fine mesh); the plaster looks faintly blotchy in a dark Dach; the normal maps' green channel is inverted (ImageBitmap flipY).
  - Light: at level 0.5 the side wall nearest the lamp stays brighter than the back wall; under host load 7–10 the quality tier measured medium (one later run: high).
  - Street: the yard between house and neighbours shows pale teal in the café fly-in; the café shopfront glows in the all-bad state.
  - Stills: the "none" stills are rendered without bike and laptop, so an owned Flur whose verdict is undetermined shows no bike there.
  - `?hat=` does not follow the browser's back and forward.
