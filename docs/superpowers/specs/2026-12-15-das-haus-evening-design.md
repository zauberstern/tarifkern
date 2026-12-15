# Das Haus, third pass: an ordered section, a Frankfurt evening, a Frankfurt street

Date: 2026-12-15. Branch: `das-haus-redesign` (builds on the second pass, ticket 0011).
Approved direction: Kartik, "B sounds good, but make sure that all of our features look graceful
and elegant and nothing gets fucked because of this change."

## Why

This is the last pass before the branch goes to `main`. Today the 3D house is correct and explains
the prices, but the picture around it still lets it down in three places:

- **Under the cellar it looks patched together.**
  - The earth below the house is a tapered column with slanted sides.
  - The street beside it is cut at different depths, so cobbles show at the bottom of the frame
    next to brown earth, and a teal yard sliver pokes out on the left.
  - Two soft soil bands line up with nothing.
- **The skyline is a few flat blue blocks**, mostly hidden behind neighbours that fill the top half
  of the frame. The sky is a generic dusk.
- **Nothing says Frankfurt.** The neighbours are generic grey render with brick trim.

The goal is a picture someone would screenshot: a cut-away Altbau in Sachsenhausen on an evening,
the lit skyline across the Main behind it, the section below drawn as cleanly as an architect's
plan. The house and its prices stay the subject.

## Goals

1. **An ordered section (a).** Everything below ground reads as one technical drawing.
   - Every cut face is an axis-aligned plane.
   - Strata are even, horizontal bands at the same heights on every face, with thin ink lines
     between bands.
   - The section stops at one depth with a crisp bottom edge.
   - No cobbles, yard or stray material shows below ground level anywhere in the frame.
   - Under the street: the sewer (Mischwasserkanal) and the water main in section, and the house
     connection running from the cellar floor drain to the sewer, with a backflow valve
     (Rückstauklappe) drawn on it.
2. **Evening and a skyline worth looking at (b).**
   - The sky is the blue hour just after sunset: a warm afterglow low on the horizon, deep blue
     above.
   - The skyline across the Main is built from recognisable silhouettes: Commerzbank Tower, Main
     Tower, Messeturm, Westendturm, Opernturm, the twin towers of the ECB, the Europaturm at the
     edge, and the Kaiserdom spire lower and nearer.
   - The towers carry lit window grids and red aircraft-warning lights. The river reflects the
     city lights.
3. **Frankfurt character (c).** Small, true details:
   - red Main sandstone trim on the neighbours;
   - a blue street sign "Schweizer Straße";
   - a Wasserhäuschen kiosk;
   - an Apfelwein look for the café: a pine wreath over the door, a grey-blue Bembel and a
     gerippte glass on the table;
   - a tram stop with the Haltestelle sign, and tram rails set in the road.
4. **The camera, option B.** It pulls back a little and lowers its look so the skyline across the
   river fills about 40 % of the frame behind the house. The neighbours drop to three storeys, so
   they frame the skyline instead of hiding it.

## Non-goals

- No change to prices, verdicts, notes copy, labels, the compare line, the ledger, the owned
  switches or the proof panel.
- No new place or peril. The café stays the place "Café" with its laptop risk; the Apfelwein
  look is dressing only.
- No animated sky, twinkling lights or moving tram at rest. Render on demand stays.
- No deployment. There is no remote; "live" means merged to `main` with `make verify` green.

## Anti-goals: what would make this a failure even if it technically works

- Any current feature getting worse. This is binding, and the checks are listed under
  "Constraints".
- A skyline that pulls the eye away from the house: towers brighter than the lit rooms, or busy
  lights behind the notes.
- Logos, bank names, brand colours or signage of real companies on the towers. Silhouettes only.
- Kitsch: tourist-postcard clutter, a dozen Frankfurt clichés crammed in. Each detail must belong
  on a real Sachsenhausen street.
- Photo textures that clash with the low-poly warm style.

## Constraints (graceful, and nothing broken)

### Features, held to today's numbers

| Feature | Must stay |
|---|---|
| Notes at rest, 1600×1000 | Base shows ≥ 3 (Keller, Flur, Küche today); compare shows ≥ 2. None covers a label, another note or its object. |
| Notes on a phone | At 390 px, a focused room shows exactly one note, inside the scene box and clear of its label (existing e2e, all owned rooms). |
| Labels | Do not overlap each other, in 3D and in the stills. |
| House size | At rest, the house's on-screen height is ≥ 85 % of today's at 1600×1000, 800×1000 and 390×844. Labels and notes keep their CSS sizes. |
| Light | Lit-room wall luminance stays within ±10 % of today's (same masks as Task 6). A level-0.5 room still sits 35–65 % of the way from dark to lit. The evening must not wash rooms out or flatten them. |
| Sight-lines | The placement test's sight-line and overlap checks stay green, and cover every new piece (sign, kiosk, tram stop, towers, pipes). Nothing hides a room from the resting camera or any fly-in. |
| Flood scene | Still reads as water. The new drain path stays readable in the keller fly-in. |
| Stills fallback | Re-rendered with the new scene. Outline overlap test green. ≤ 400 kB. |
| Failure | If the street or skyline chunk 404s, the house stands on its plain ground with no console error and no stills. If textures 404, flat colours. |
| Performance | 0 frames at rest. Median frame ≤ 17 ms on the M2 at 390 px with CPU ×4. Quality tier measured on a quiet host. |
| Budgets | Entry ≤ 125 kB, 3D house ≤ 180 kB, house page ≤ 40 kB, street ≤ 30 kB (the skyline goes here or in its own lazy chunk ≤ 30 kB), textures ≤ 450 kB, stills ≤ 400 kB. |
| Layouts | 390, 768 and 1440 px; the full `make verify` green. |

### Rules carried over

- Assets are CC0 or procedural.
- Downloads are untrusted: each goes into its own scratchpad directory.
- German UI copy stays unchanged; new in-scene signage is German.
- The `src/ui` layering rules hold.
- No suppressions; gate files untouched except new budget lines.

## Approaches considered

- **A. Keep the framing; lower the neighbours; skyline in a band above the roofs.** Cheapest, and
  the house stays at full size. The skyline gets about a fifth of the frame, which is not
  "impressive". Rejected by Kartik in favour of B.
- **B. Open the view behind the house across the Main, and pull back a little (chosen).** The
  skyline fills about 40 % of the frame. Costs up to 15 % of the house's on-screen size, which is
  bounded by the house-size constraint above. This is the view people know from Sachsenhausen.
- **C. A full-panorama backdrop image (a painted or photo skyline plane).** Detailed for little
  geometry. But it is a flat picture that breaks under orbit and focus fly-ins, needs a licensed
  image, and clashes with the low-poly style. Rejected.

## Decided, how

- **Skyline is procedural geometry.**
  - Towers are simple extrusions shaped to their silhouettes (stepped crown, pyramid cap, round
    shaft with a cap ring, twin offset slabs), merged into a few draw calls.
  - Window grids are emissive maps drawn on a canvas at runtime, so there are no downloads.
  - Lights are emissive points, with no real lights.
  - Towers stand far enough back that fly-ins never reach them.
- **The river** is a strip of water between the far bank and the house's back ground. It reflects
  with a cheap mirrored gradient or emissive streaks, not a real-time reflection pass.
- **The section is rebuilt as one cut.**
  - Axis-aligned trench faces with the strata continuous across them.
  - Thin ink lines between bands, and a section bottom edge at a single depth.
  - The pipes sit in the cut face with the same ink outlines as the house.
- **Evening** comes from the sky gradient, the fog and ambient colours, and the skyline glow.
  - Room light terms are re-balanced only as far as needed to keep the light constraint.
  - The image-based light (`sky.hdr`) may be dimmed or tinted but stays.
- **The neighbours** keep their builder but drop to three storeys. They gain red sandstone trim
  from the existing `sandstone` texture, tinted, with no new download.
- **The flood vignette** gains water rising from the floor drain, fed through the house
  connection, when the cellar is not covered. The existing flood timing stays. No new copy.

## Left to the builder

- Exact tower proportions and their placement order left to right. Keep them readable at phone
  size and keep the brightest ones off the house's silhouette.
- Exact camera numbers (distance, pitch, target height), inside the house-size constraint.
- Strata colours and count, and the hatch or line style, inside "regimented, not busy".
- How the river reflection is faked, inside the frame budget.
- Whether the skyline lives in the street chunk or its own lazy chunk.

## Done means

- Every constraint row is checked with evidence:
  - tests where a test can say it;
  - real-GPU renders at 1600×1000, 800×1000 and 390×844 (base, compare, all-bad, keller fly-in,
    café fly-in) where only a picture can.
- The ticket's As built section is updated with numbers and the renders in
  `docs/tickets/assets/0011/`.
- A whole-branch review judges the pictures as an art director and the features as a user.

## Calls made after the builder check

A fresh reader raised five questions. None changes what Kartik approved, so I settled them; these
are the ones most worth a second look.

1. **Where the section lives.** The ordered section, the pipes and the drain path live in the
   lazy street chunk, so the 3D chunk (174 of 180 kB) does not grow.
   - If the street chunk fails, the house keeps today's plain ground, and the flood plays as it
     does today, with water rising and no drain path. The drain path is an optional actor that
     the street hands to the vignette when it loads.
   - Cost if wrong: the fallback shows a less telling flood.
2. **How the pipes show.**
   - The ground in front of the house is cut back in one rectangular notch: axis-aligned faces,
     the floor at the depth of the cellar floor, and the front face a single plane across the
     whole width of the street.
   - The sewer runs along the street and shows as a circle in that front face, which is the
     correct section convention.
   - The house connection lies along the notch floor, from the cellar's floor drain to the
     sewer, half bedded in gravel, with ink outlines like the house. The Rückstauklappe is
     drawn on it just outside the cellar wall.
   - The water main shows as a smaller circle beside the sewer.
   - Cost if wrong: it reads as an open trench rather than solid earth. That is still one clean
     drawing.
3. **40 % against house size.**
   - "About 40 %" applies at 1600×1000, measured as the share of canvas height above the far
     bank.
   - On 800×1000 and phones, the skyline takes the sky the tall frame already has.
   - House size wins everywhere: ≥ 85 % of today's on-screen height is the hard limit, and the
     skyline share is the soft one.
4. **World depth.**
   - The river and the far bank replace today's hazy skyline plane and the dark row behind.
   - The world may extend past today's far edge.
   - The ground-to-every-edge test must still pass for every camera pose, including the orbit
     tilt range.
5. **A number for "the skyline stays quiet".**
   - Measured on renders and recorded, the mean luminance of the skyline region must be ≤ 0.6 ×
     the mean wall luminance of a lit room.
   - No tower window may be brighter than a lit room's window glow; this is a unit check on the
     emissive values.
   - Cost if wrong: the skyline reads a little dim; one constant.
