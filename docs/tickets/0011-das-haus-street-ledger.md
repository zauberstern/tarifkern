# Das Haus, second pass: rulings and deferred minors

Extracted from the execution ledger of docs/superpowers/plans/2026-12-14-das-haus-street.md when the run closed (2026-12-15). Each ruling names what it costs if wrong.

## Rulings

- Pre-flight: Ruling R1: CoverDiff.full = improved places where the rival's outcome is COVERED — diff() has no claim or deductible, and COVERED is what "paid" means apart from the deductible — cost if wrong: an underinsured COVERED room listed as "hell" in the compare line.
- Pre-flight: Ruling R2: the caption's amount is gapClosed.amountCents, the payout difference (what the extra premium buys); for a 0→full gap it equals the claim — spec frames the caption as the gap closed — cost if wrong: a limited→full room shows the difference, not the damage.
- Pre-flight: Ruling R3: T6 adds `levels` as optional (missing place → 1 for good/wait, 0 otherwise); T9 wires real levels — keeps each task shippable — cost if wrong: none beyond one default.
- Pre-flight: Ruling R4: loadTextures takes an injectable decode (default createImageBitmap) so the unit test runs in Node — cost: one extra parameter.
- Pre-flight: Ruling R5: T6's unit test pins linear scaling and zero at level 0; the luminance target (≤ 0.8, sofa visibly red) is measured on a 2x render and recorded in the report, not self-asserted in a unit test — cost: the ceiling is enforced by review, not CI.
- T1: Ruling: HousePage takes a fifth prop `complete` — useHouse needs the streaming state and the brief's four props cannot carry it — cost if wrong: one prop of API surface.
- T1: Ruling: `complete` prop finding — accepted as built; plan's T1 interface line amended to include it (plan text only, uncommitted doc edit rides with the next docs commit) — cost if wrong: none.
- T3: Ruling R6: a REDUCTION_POSSIBLE room paying the same cents as a COVERED one is still worse — compare by payout cents first, then by score (cut < covered) at equal payout; kueche Basis(cut)→Komfort(covered) counts as improved — spec: "Kürzung möglich" is never shown as full payment, and waiving the cut is what the dearer tariff buys — cost if wrong: a room listed as improved whose payout figure does not change (the note says "bis …, Kürzung möglich" vs "zahlt …", so the difference stays visible).
- T4: Ruling R7: ledgerLine copy — singular "Über 1 Jahr", no line at 0 years, and a gap under 1 € (rounds to 0 €) counts as "gleich da" — the brief's verbatim copy produced "Über 1 Jahre" and "um 0 € besser" — cost if wrong: none; wording only.
- T5: Ruling R8: buildHouse(layout) kept with furnitureFrom split out — headless requirement met, the brief's extra params were not needed — cost: none.
- T5: Ruling R9: drop the roof skylight — from the resting camera no slope window can read as a window; the attic is made legible by symmetric rafters instead — cost if wrong: one less detail in the attic.
- Ruling: R5 amended — light scales with level², not linearly (lamp, glow, shade, fill) — AgX is near-logarithmic, so linear half-lamp read as fully lit — cost if wrong: partial rooms read darker than "half"; change LIGHT_CURVE.
- Ruling: "cut edges" = stone on outer faces, gable, chimney; the ink section-cut faces stay plain ink — the section style reads as a drawing cut — cost if wrong: one material swap in building.ts.
- Ruling: re-graded to Important and sent into fix round 1: laptop reads tangent to the parasol pole (the owner's original complaint), plant reads stuck under table, café has nothing saying café (plot to the kerb), white sliver on house right wall in café fly-in (find cause), neighbour warm windows read as flat orange panels — each is what the owner sees — cost if wrong: one extra fix round.
- Ruling: T9 e2e "underinsurance dims the rooms" uses an intake sum BELOW 60 m² × 650 € (e.g. 20 000 €), not the plan's 1 000 000 — §75 underinsurance means sum < value; 1 000 000 is overinsured and could never dim — cost if wrong: none, the plan value was a typo-level defect.
- Ruling: REDUCTION_POSSIBLE / wait rooms get level 1 in `levels`; the wait look itself is the spec's "fixed 60 % light" — avoids the double dim T6 flagged — cost if wrong: wait rooms read slightly brighter/darker than 60 %; one constant.
- Ruling: refinement of (c) — an underinsured REDUCTION_POSSIBLE room dims to what its ceiling pays (otherwise the cut room is the brightest in an underinsured house) — cost if wrong: one rule in sceneLevel.
- Ruling: placeNotes side candidates + 16 px rise cap stand (spec: "gives way upward or is dropped"); trap text follows the shown tariff; café head "Laptop"; no caption at equal price; stills WebP 0.76 — all accepted per review.
- Ruling: an unowned Flur shows no bike (and an unowned café no laptop) in 3D and stills — spec "dark grey and quiet"; showing the thing you said you don't own contradicts the switch — cost if wrong: re-add a mesh.
- Ruling: sent into T9 fix round 1 too (visible to the owner): Küche note box covers half the kitchen in w-basis; double space before "·" in room labels; nbsp between "zahlt" and amount; REDUCTION_POSSIBLE with null payout → level 1.
- Ruling: T10's doc findings go into the final fix wave instead of a T10 fix round — the final wave will change notes-at-rest behaviour (only the Keller note shows at rest at 1440, which undercuts the owner's ask (a)) and must rewrite the same As built lines anyway — cost if wrong: none; the same edits land one step later.
- Final: Ruling: T9 "16 px rise cap stands" amended — add a margin tier beside the house so 2–4 notes show at rest — the cap alone left one note — cost if wrong: notes over the neighbour facade.
- Final: Ruling: all-good tariff shows no notes at rest (spec says "every room with something at stake") — kept: a fully lit house with "zahlt X" in every room repeats the labels — cost if wrong: no euro figure in the all-good picture; one filter line.

## Deferred minors

- T1: minor (deferred): layout-shift observer installed in every test via compare(), read by one; add a comment.
- T1: minor (deferred): verdict batch no longer prefetched in the list view; first house paint waits for it.
- T1: minor (deferred): `const [sceneOk] = useState(canShowScene)` used as a one-time read.
- T1: minor (deferred): a search that fails after the house was opened unmounts HousePage; retry remounts with fresh state.
- T1: minor (deferred): round-trip e2e does not assert base/rival selects or timeline survive.
- T2: minor (deferred): NoteStake duplicates Stake by hand (no type-level guard).
- T2: minor (deferred): nb() helper in houseStake.test hides NBSP; write  .
- T2: minor (deferred): untested: unknown-peril fallback, cut note with null payout, formatEuros(-50) → "0 €".
- T3: minor (deferred): owned state seeded once from ?hat=, does not follow outside URL changes (back/forward).
- T3: minor (deferred): "nicht mehr als" line drops "Dafür wird … dunkler" when the rival is worse somewhere.
- T3: minor (deferred): defaultRival price tie uses payout total only, not score.
- T3: minor (deferred): setShowing called during render in useHouse.
- T3: minor (deferred): `id as PlaceId` casts in HousePage without a guard.
- T3: minor (deferred): HouseOwned repeats switch place ids from kernel/houseOwned.
- T3: minor (deferred): proof card keeps the rival's verdict if the rival disappears while a room is open.
- T4: minor (deferred): ledger re-implements settle's split instead of calling totals(settle(...)).
- T4: minor (deferred): e2e euros helper rounds half-up, formatEuros half-even.
- T4: minor (deferred): no end-to-end run with more than seven events (multi-chunk merge path untested outside units).
- T4: minor (deferred): `ledgerColumns[0] as …` cast in HousePage.
- T4: minor (deferred): "the ledger adds up" e2e written after the implementation (no RED seen).
- T4: minor (deferred): base/rival toggle now re-asks the batch for the same pair (tariffId in deps).
- T4: minor (deferred): no e2e assertion that labels match figures during the hold (holds by construction).
- T5: minor (deferred): bicycle() hard-codes place "flur".
- T5: minor (deferred): café plant pot tucked under the table edge (café moves in T8).
- T5: minor (deferred): rafter-foot-on-plate and left/right symmetry not asserted (hold by construction).
- T5: minor (deferred): covered() ignores walls as occluders; 10 % tolerance lenient.
- T6: minor (deferred): standing water hides the dark keller floor; recheck after T7, maybe opacity 0.6→0.45.
- T6: minor (deferred): lighting effect builds a key string and parses it back (casts tone).
- T6: minor (deferred): wait tone × level dims twice — T9 decides levels for wait rooms.
- T6: minor (deferred): at 0.5 the Flur side wall nearest the lamp stays brighter than the back wall.
- T7: minor (deferred): Keller walls read like stucco/felt; cooler/lower contrast would read as concrete.
- T7: minor (deferred): oak on rafters shows plank end-joints across beams.
- T7: minor (deferred): Bad floor reuses wall tile → fine mesh; side wall grout shimmer.
- T7: minor (deferred): plaster in the dark Dach looks faintly blotchy.
- T7: minor (deferred): ImageBitmap ignores flipY → normal-map green channel inverted (barely visible at scale 0.6).
- T7: minor (deferred): worldUv test restates the formula; two tests had no RED; worldUv runs on untextured boxes.
- T7: minor (deferred): furniture has no UVs, so no oak on tables (spec §7).
- T8: minor (deferred): bike stand and left tree cropped at 1600; mansards cropped at top.
- T8: minor (deferred): pale teal yard plane visible in house/neighbour gaps in café fly-in.
- T8: minor (deferred): batched meshes share one solids array (test labels); frame-edge test accepts any mesh hit.
- T8: minor (deferred): laptop/pole gap only ~6 px on phone at rest (small table).
- T8: minor (deferred): café shopfront glows in the all-bad state (neighbour's, by design).
- T9: minor (deferred): room buttons mix "6.000,00 €" (formatCents) with note "6.000 €".
- T9: minor (deferred): two placement tests never seen RED.
- T9: minor (deferred): notes may stand outside the house over the neighbour's facade (Flur, Bad at 1440).
- T9: minor (deferred): compare at 1440 drops the Flur note, so the scene shows only the Keller while the compare line names the Flur too.
- T9: minor (deferred): "none" stills render without bike/laptop, so an owned UNDETERMINED Flur in stills has no bike.
- T9: minor (deferred): HouseNotes keys by text; e2e for re-anchor and stills overlap never ran RED.
- Final: minor (deferred): Küche margin note overlaps the house's left wall frame ~19 px and hides the street lamp head.
- Final: minor (deferred): compare mode drops the Flur note (café blocks its margin); not in the ticket's Known list.
- Final: minor (deferred): underinsured view — Leitungswasser note touches the tub top, Einbruch note over the bookshelf top.
- Final: minor (deferred): 390 focused-note e2e can time out waiting for the batch under host load 11–13.
