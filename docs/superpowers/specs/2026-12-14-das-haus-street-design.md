# "Das Haus", second pass: the house that does the sums

Date: 2026-12-14. Status: direction approved by Kartik ("Yes, write the spec") on the proposal
made after his review of the first redesign. Builds on
`2026-12-14-das-haus-redesign-design.md` (light is cover) on the same branch,
`das-haus-redesign`. Everything that spec settled stays unless this one changes it.

## Why

Kartik's verdict on the first redesign had four parts:

- **(a)** It says nothing about price.
- **(b)** It looks unfinished: a house floating on a black block, objects through each other, a
  flood that reads as a blue floor.
- **(c)** It does not do enough for the person using it.
- **(d)** It has no texture or detail.

The first spec answered "which rooms does the dearer tariff light up". This one answers the
questions that follow:

- What is each gap worth in euros?
- Do the gaps even apply to *my* household?
- Would the dearer tariff have paid for itself over ten years?

It does that with a model that looks built and placed with care.

## The idea in one sentence

The lit house stands in a Frankfurt street at dusk, with each room's stake written in euros next
to the thing at risk. The house counts only what you own and lights a room only as far as the
tariff would actually pay.

## What the user sees and does

### 1. Notes on the stake (a)

Each room has one short note anchored to the object at risk:

| Room | Anchored to |
| --- | --- |
| Bike | the bike |
| Keller | the waterline |
| Café | the laptop |
| Küche | the stove |
| Bad | the bath |
| Dach | the ridge |
| Wohnzimmer | the terrace door |

The note is built from the verdict for the tariff shown and the room's example claim. Examples:

- not covered: "Fahrrad 1.200 € · zahlt 0 €"
- limited: "Leitungswasser 4.000 € · zahlt 2.500 €"
- covered: "Starkregen 5.000 € · zahlt 5.000 €"; with a deductible, "zahlt 4.850 € nach 150 €
  Selbstbeteiligung". The payout is always the verdict's net figure.
- cut possible (REDUCTION_POSSIBLE): "Brand 6.000 € · zahlt bis 6.000 €, Kürzung möglich"; never
  a bare "zahlt 6.000 €".
- undetermined: "Brand 6.000 € · nicht entschieden".

**Pinned copy rules:**
- Amounts are whole euros, from a new `formatEuros` beside `formatCents` (which always prints
  cents and refuses negatives). `formatEuros` rounds half-even to whole euros and takes a sign.
- The peril names come from the existing claim text.
- At least once in the view, the claim is visibly called an example ("Beispielschaden" in the
  legend). A figure must never read as a promise.

**Notes in compare mode:**
- A note on a room the other tariff improves adds a second line: "Komfort: zahlt 5.000 € ·
  +31 € im Jahr".
- The "+31 €" is the whole tariff difference, never split per room, because the premium is not
  priced per room.
- A note on a room that gets worse shows the other tariff's payout in the same form.

**Caption.** One framed sentence below the scene, under the compare line. It weighs the price
difference against the largest gap it closes:

> "Zehn Jahre Aufpreis (310 €) gegen einen Kellerschaden (5.000 €)."

- If the rival is cheaper, the caption says what it saves over ten years.
- If nothing is closed, there is no caption.

**Density:**
- ≥ 1024 px: notes show for every room with something at stake, and in compare mode only for
  rooms that change. Never more than four at once; the rest are reached by focusing a room.
- Below 1024 px: only the focused room's note shows. With no room focused, there is no note, only
  the caption.
- Notes never cover each other. A note that would collide gives way upward or is dropped from
  the "at once" set, and stays reachable by focus.

### 2. What you own (c)

A short list beside the house (below it on phones) under the heading "Was Sie haben". Each
switch fades a room in or out:

| Switch | Room |
| --- | --- |
| "Fahrrad" | Flur |
| "Laptop unterwegs" | Café |
| "Keller genutzt" | Keller |

Küche, Bad and Dach are always in play; there is no switch for them.

- **Defaults:** all on, so first sight equals today's view.
- **A room switched off** goes dark grey and quiet: no hazard, no note, label "nicht genutzt".
- **What a switched-off room drops out of:**
  - the tally;
  - the dominance test that picks the default rival (`defaultRival` takes the owned set);
  - the compare line;
  - the caption;
  - the ten-year ledger.
- **Example:** with no bike and no basement, the dearer tariff may close nothing you own. The
  compare line then says "Für das, was Sie haben, zahlt Komfort nicht mehr als Basis." and the toggle
  is disabled.
- "Laptop unterwegs" has no simulated peril, so it changes notes, light, compare and caption but
  not the ledger. Switching it off says nothing false: the ledger never contained it.
- The ledger drops a switched-off room's events after simulating, so a `?jahre=` seed plays the
  same events whatever is switched.
- **State lives in the URL** (`?hat=fahrrad,keller` lists the owned switched rooms; absent means
  all). The view can be shared and replayed. Nothing is sent to the server, and the advisory
  record is untouched.

### 3. Light follows the payout (c)

Each room's light level is `payoutCents / max(amountCents − deductibleCents, 1)` of its example
claim, clamped 0..1. The deductible never dims a room; only the tariff paying less does.
- **Covered in full:** full light.
- **Underinsured (§ 75 VVG):** the room is lit to that fraction, e.g. 70 % for a payout ratio
  of 7000 bp. The rules engine cuts only when it is told the household's value, and the house
  sends none today. From now on every house request, the proof panel's single verdict included,
  sends `householdValueCents = livingAreaSqm × 650 €`: the common estimate the intake hint already
  uses. The proof panel and the note therefore always agree, and the advisory record shows the
  value used.
- **NOT_COVERED:** dark.
- **REDUCTION_POSSIBLE:** fixed 60 % light, the "wait" tone; the cut is a possibility, not a figure.
- **UNDETERMINED:** dark grey, "offen", as in the first spec.
- **The tone stays for colour and label:** good, wait, bad, none.

The legend gains one line when any room is below full: "Gedämpftes Licht: der Tarif zahlt nur
einen Teil".

When the intake's sum is below the waiver line, the existing UNDERINSURANCE warning text appears
under the caption with its figures. The house is then the visible form of that warning: every
room is dimmed by the same ratio at once.

### 4. Ten years in money (c)

The timeline from the first spec keeps its slider. Under it, a running ledger for the years up
to the slider, for the tariff shown and, in compare mode, the other one:

| | Basis | Komfort |
| --- | --- | --- |
| Beiträge | 1.840 € | 2.150 € |
| Von der Versicherung bezahlt | 600 € | 5.600 € |
| Selbst getragen | 5.200 € | 200 € |

- **Bottom line:** one sentence on which tariff left the household better off over those years,
  and by how much.
- **Same simulated events for both tariffs**, settled with `settle`/`totals`. The batch endpoint
  takes at most seven claims, so the events go in chunks of seven, both tariffs per call. No event
  is left unpriced.
- **Cut-possible and undetermined events** count as paid in the table, with a row "davon
  unsicher" listing what a cut or an open question could take away.
- **Honesty rules:**
  - The ledger says "eine simulierte Folge von zehn Jahren, Seed …".
  - A link to the assumptions page sits beside it.
  - Owned switches apply here too.

### 5. The street (b)

The house becomes the middle building of a short Gründerzeit row:

- **Neighbours:** two simple facades left and right with a few warm windows, cornices and window
  frames, plus a dark silhouette row behind.
- **Street:** a cobbled pavement in front with a kerb and a strip of road, a street lamp, two
  street trees with real trunks and canopies, and a bike stand.
- **Skyline:** a soft, generic high-rise silhouette far behind against the dusk sky. Generic shapes
  only, no recognisable real building.

**Rules:**
- The neighbours are never brighter or more detailed than the house; the cut-away house stays the
  subject.
- The café table stands on the pavement in front of the right neighbour, not on a slab.
- No black void: the ground continues to the frame edge in every camera pose the scene uses,
  including the focus fly-ins and the phone framing.

### 6. Placement and the look of each room (b)

**Fixes Kartik named or the close render showed:**
- **Café:** the umbrella pole stands in the table's centre hole, and the laptop sits beside it.
  Chairs are pulled out, not cut into the table.
- **Flur:** the bike stands fully inside the hallway.
- **Bad:** the toilet stands free of the wall.
- **Dach:**
  - The chimney rises from the roof slope and meets the roof.
  - Loose tiles stay on or slide along the roof surface; none float in the sky.
  - The attic gets rafters and a skylight, not a blank triangle.

**Keller water.** The flood is water, not a slab:
- translucent;
- slightly reflective;
- a gentle surface ripple, which stays still at rest under render-on-demand: the ripple runs only
  while a scene plays;
- ankle height (≈ 0.25 m);
- the machines standing in it, two boxes floating.

**Light.** Lit rooms glow warm and keep their colours: sofa red, oak brown and tile white stay
readable. No lit room's average turns into a uniform cream.

### 7. Textures (d)

Real materials on the surfaces that read at this scale:

- **Wood:** oak floorboards in Wohnzimmer and Flur, the same oak on tables.
- **Walls:** plaster on the interior walls.
- **Tiles:** white tiles in the Bad and as the kitchen backsplash.
- **Outside:**
  - a sandstone or brick facade on the cut edges and the neighbours;
  - clay tiles on the roof;
  - cobbles on the pavement;
  - concrete in the Keller.

All are CC0, from Poly Haven or ambientCG, listed in `public/house/CREDITS.md`.

## Constraints

- **Layering:**
  - Kernel code holds the pure logic (notes, ledger, owned filter, light level, overlap check)
    with unit tests.
  - `src/ui` stays props-only.
  - `src/app` wires state.
- **Language and widths:** German copy; works at 390, 768 and 1440 px.
- **Money:** integer cents end to end; euros only at formatting.
- **Assets:** CC0 only, credited. Downloads go to their own directory and are inspected before
  packing.
- **Budgets:**
  - entry ≤ 125 kB;
  - 3D chunk ≤ 180 kB;
  - model + sky ≤ 600 kB;
  - stills ≤ 400 kB;
  - new line "house textures" ≤ 450 kB gzip.
  - All in `scripts/bundle-budget.mjs`; approving this spec is the opt-in for adding the new line.
  - The low tier skips normal maps.
- **Performance:**
  - Render on demand stays: no frames at rest.
  - The quality governor stays, including starting low on software renderers.
  - The animated median frame gap on the M2 at 390 px with CPU ×4 stays ≤ 17 ms.
- **Chunks:** the entry has about 7 kB left and the 3D chunk about 10 kB. The house page's own
  UI (notes, switches, ledger, caption) moves into a lazy chunk with its own budget line
  (≤ 40 kB), in a box reserved before it loads so nothing shifts. The street is its own lazy module
  (≤ 30 kB), added to the scene once the house is ready; without it the house still stands, on
  the old ground.
- **Fallback:**
  - The stills fallback is re-rendered with the new street and textures.
  - Notes and the caption are DOM, so they work over the stills too. `houseStills.json` gains
    note anchors.
- **Accessibility:**
  - Every note's text is also in the room's button or proof panel.
  - Switches are real checkboxes in a fieldset.
  - The ledger is a table with headers.
  - axe clean in light and dark.
- **No new backend endpoints:** the batch verdict endpoint already takes several tariffs.

## Goals, non-goals, anti-goals

- **Goals:** every euro on screen traceable to a verdict, the example claim or the premium; a
  picture with no visible defect at 2x zoom; the decision "is the dearer tariff worth it for
  me" answered in under ten seconds.
- **Non-goals:**
  - per-room premium attribution (the price is not per room);
  - editing the example claim amounts;
  - real addresses or street view;
  - WebGPU;
  - new carriers;
  - changing the list view.
- **Anti-goals (failure even if it works):**
  - notes that read like an advert or a promise;
  - figures without "Beispielschaden" context;
  - a cluttered picture where notes fight;
  - scenery that upstages the house;
  - any frame drawn at rest;
  - a figure that contradicts the proof panel.

## Approaches considered

1. **Notes and use cases as a panel beside the house; the scene only gets the art pass.**
   - Cheapest.
   - But the picture still says nothing about money, which was point (a).
2. **Everything in the scene: notes, ledger and switches as 3D objects** (signs, a cash register).
   - Most "wow".
   - But it is unreadable on phones, inaccessible, and costly to keep in step with the stills.
3. **Chosen: notes are DOM pinned to projected 3D anchors (like today's labels); switches,
   caption and ledger are ordinary page controls around the scene; the art pass rebuilds the
   scene.**
   - Readable and accessible at every width.
   - Works the same over the stills.
   - Keeps the scene the place where money shows.

## Decided how

- **Notes and labels:** one DOM layer positioned from projected anchors.
  - Anchors are named points per room in `houseLayout`.
  - The stills script records their projected positions per size.
- **Furniture overlap test:** a unit test builds the scene graph headless (three's geometry runs
  in Node without WebGL): GLB furniture placed as `houseLayout` does, plus the code-built pieces
  (bike, parasol, chimney, roof tiles, water). It fails when:
  - two pieces in a room intersect by more than 2 cm on every axis, except pairs the layout
    declares as nested (a chair under a table, a laptop on a table);
  - a piece leaves its room's box.
- **Textures:**
  - 512 px colour maps;
  - 256 px normal maps for the high and medium tiers;
  - WebP, loaded with `createImageBitmap`, no KTX2 transcoder;
  - repeat-wrapped on world-scaled UVs.
- **Water:** a thin transparent mesh with a physical material (transmission is too dear on the
  low tier, so the low tier gets plain alpha). Box geometry is not acceptable.
- **Compare in euros:** a room "changes" when its payout in cents differs, not its 0/1/2 score.
  The default rival is the cheapest tariff that pays at least as much in every owned room and
  more in one. A tariff that pays the same everywhere you own and costs less also counts as
  better; it gets its own line ("zahlt für das, was Sie haben, genauso viel und kostet 40 € weniger
  im Jahr"). `dominates`, `defaultRival` and `diff` move to cents and take the owned set. The
  caption's "largest gap" is the room with the largest payout difference.
- **The street:**
  - Built procedurally in `building.ts`-style code from boxes, insets and textures.
  - Kenney models are used where they fit (lamp, bench, trees from the CC0 Nature Kit if it adds
    under 60 kB).
  - No paid or non-CC0 assets.

## Calls made after the builder check

A fresh reader checked this spec against the code. I settled the eight questions it raised
myself; these are the calls most worth a second look:

1. **Household value = living area × 650 €/m²**, sent on every house verdict (the proof panel's
   too). Without it the engine never applies § 75, so underinsurance could not show. Cost if wrong:
   rooms dim on an estimate, not on what the person owns.
2. **The deductible never dims a room**; notes show the net payout and name the deductible.
3. **"Kürzung möglich" is never shown as full payment**: 60 % light, "zahlt bis".
4. **Compare by euros, not by the 0/1/2 score**, and equal cover at a lower price counts as
   better.
5. **The "Wertsachen" switch is dropped.** The ten years map burglary and broken glass to the same
   room, so the switch would have deleted unrelated events. Three switches remain.
6. **Owned switches filter after simulating**, so shared seeds stay stable.
7. **Batch calls in chunks of seven** rather than leaving events unpriced.
8. **House UI and street move to lazy chunks with their own budget lines** instead of raising the
   125 kB and 180 kB limits.

## Left to the builder

- Exact camera framing with the street.
- Note typography within the existing tokens.
- Which neighbour windows glow.
- The ripple's look.
- How the attic's skylight and rafters are modelled.
- Whether the ten-year ledger collapses on phones.

## Done means

- `make verify` green.
- House e2e at three widths:
  - **owned switches** change the tally and the compare line;
  - **a note** shows the verdict payout;
  - **the ledger** sums match `totals`;
  - **underinsurance** dims the rooms;
  - **at rest** no frames.
- The furniture overlap test green.
- A 2x render of base, all-good and compare states checked room by room, with screenshots in the
  ticket's As built.
- The measurements rerun.
