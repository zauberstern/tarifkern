# Ticket 0011, third pass (Frankfurt evening): decision ledger

Exported from the execution workspace when the pass finished. Plan: docs/superpowers/plans/2026-12-15-das-haus-evening.md; spec: docs/superpowers/specs/2026-12-15-das-haus-evening-design.md.

Spec: docs/superpowers/specs/2026-12-15-das-haus-evening-design.md. Branch das-haus-redesign. Plan commit afb8a34.

## Pre-flight
| Tasks | Produces / consumes | Finding |
|---|---|---|
| T1→T2 | projectedHouseHeight(aspect) | ok; lives in a test util (tests/support/…), not src |
| T1→T4,T8 | light baseline in fixture | wall rects are camera-bound; R1 |
| T2→T3 | FAR_BANK_Z, HORIZON_Y | ok |
| T2 own | "horizon ≤ 0.6 from top, i.e. ≥40 % above" self-contradicts | R2 |
| T5→T6 | DrainPath | type must not pull street code into the 3D chunk; R3 |
| T3,T5,T7 | all edit street.ts | sequential, ok |
| T1 own | notes guard "base ≥3 / compare ≥2 at 1600" vs existing e2e at 1440 (≥2/≥2) | R4 |
| T8 own | ok |

- Ruling R1: light baseline is taken with tools/wall.mjs on today's camera; after a camera change each measurement re-picks the same wall patches and names its rects — the ±10 % band absorbs patch choice — cost: a few % of measurement noise.
- Ruling R2: T2's test asserts the canvas share above the projected far-bank top lies in [0.33, 0.50] at 1600×1000 (spec: "about 40 %", house size wins) — cost if wrong: skyline a bit smaller than pictured.
- Ruling R3: `DrainPath` type is declared in `frontend/src/ui/house3d/types.ts`; section.ts builds it, vignettes.ts imports only the type — cost: none.
- Ruling R4: T1's notes guard runs inside the desktop project with viewport set to 1600×1000 (base ≥3, compare ≥2, none overlapping labels/notes); the existing 1440 test stays — cost: none.

## Tasks
- Task 1 note: clean wall rects Flur [1550,1190,1596,1275], Terrasse [930,1221,1170,1258] (3200x2000); half=37.5 %, litWall 0.4935; base notes at 1600 exactly 3 (no margin).
Task 1: complete (commits afb8a34..f061529, review clean)
- T1 minor (deferred): stage.ts hard-codes fov 30 while houseFrame uses VIEW.fovDeg — carried to T2 dispatch.
- T1 minor (deferred): fixture-constant assertions in houseBaseline.test.ts:108-113 test no behaviour; light.half key is a fraction.
- T1 minor (deferred): new 1600 e2e duplicates ~15 lines of the 1440 test setup.
- Task 2: Ruling R5: neighbours become two storeys plus cornice (~6.3 m, top ≤ house eaves + 1 m) instead of three — at three storeys (~9.4 m) they cover the band across the river at 1600×1000, which defeats the spec's reason for lowering them (frame the skyline); the user-visible goal (skyline ~40 %, house the subject) wins over the storey count — cost if wrong: neighbours read lower than the "three storeys" promised in chat; to be named to the owner at the end.
- Task 2: Ruling R6: accept implementer's plan: tilt limits move into VIEW with the lower pitch limit at today's; ground extends ~2.5 km and far plane 3000 so near-horizontal rays from the highest tilt hit ground; placement tests use framing() for the resting pose — cost: larger depth range (check z-fighting on far geometry).
- Task 2: Ruling R7: implementer dropped the 6 % pull-back (side-wall sight-line fails at 0.8) and added a 0.2 m target lift; pitch 0.10 alone gives share 0.408 — cost: none (house stays today's size).
Task 2: complete (commits f061529..67a8b6a, review clean)
- T2 minor (deferred): far-plane test near-tautological; river asserts tied to constant definitions; share measured at one x; doc comment broken mid-sentence street.ts:430-433; upward tilt 0.29→0.24; faint colour step at the 2.5 km horizon; river hidden at rest by neighbours (owner-visible note).
- Task 3: Ruling R8: banking cluster stands right of the ridge (not centre-left as the dispatch said) — it is the only open sky all three formats share; west-to-east order kept; controller looked at all-good-1600 and the cluster crop: reads as Frankfurt — cost: less literal geography.
- Task 3: Ruling R9: window maps as a build-time pixel buffer (DataTexture) instead of <canvas> — tests run without a DOM and street.ts already does this — cost: none.
Task 3: complete (commits 67a8b6a..e51cf14, review clean)
- T3 minor → carried to T4: quiet-limit region must cover the whole cluster (x≈1600–1880 omitted) and be measured at 390 too; river streaks read as grey haze, retune with the evening light.
- T3 minor (deferred): no determinism test for window map; skyline opted out of clearance solids (safe via far-bank test); reflection quads 0.02 m above water (suggest 0.05); City.box reassigned per tower; skyline.ts 592 lines.
Task 4: complete (commits e51cf14..97dbd0e, review clean)
- T4 numbers: lit wall 0.5101 same-camera before/after (+3.4 % vs fixture); half 37.6 %; skyline/litwall 0.15–0.17. New wall rects in task-4-report.md.
- T4 minor (deferred): sky test checks constants only; 404-street render not taken (→ T8); all-bad skyline band 0.088 > dark wall 0.06 (→ T8 phone look); 3D chunk 174.6/180 kB (5.4 kB left).
- Task 5: Ruling R10: the sewer stays a ringed circle in the front face (spec call 2) although a real sewer runs along the street — the circle is the conventional, instantly read "pipe in section" mark and no viewer orients by it — cost: anatomical liberty an engineer might notice.
- Task 5: minor (deferred): END face has no ink lines (not seen today); dressHouse runs twice (idempotent); stills still old earth (→ T8).
Task 5: fix round 1/5 (5 addressed, 0 open — dark pit floor/cropped sewer, floor vs gravel, pipe colour, left step kept at -1.3 for 390 sight-line, side walls shaded; commits 83cec8b..791a68f)
Task 5: complete (commits 97dbd0e..791a68f, review clean after 1 fix round)
- T5 minor (deferred): slate base ~7 % of frame at 800; sewer-crop test excludes roof/Flur fly-ins at 390; passage faces shaded next to unshaded fill.
- Task 6: minor (deferred): fragile collinear valve detection (partly folded into fix 1 as a test); story switch on a mid-scene tone change.
Task 6: fix round 1/5 (3 addressed, 0 open — glass rod → flat cut-face strip + filling bore, puck → spreading puddle, end pop → sink; commits 143e292..8c7c168)
Task 6: complete (commits 791a68f..8c7c168, review clean after 1 fix round)
- T6 minor (deferred): covered and uncovered look identical until p 0.32 — the valve no longer visibly stops the water (narrative weaker); valve-position test doesn't guard drawing; e2e/measure not rerun after fix (→ T8); drop climb small (~0.08 m); puddle faint through flood; `backflow` exported for tests.
- Task 7: Ruling R11: signs lettered from a built-in letter set into a pixel buffer (no canvas) so headless tests build — cost: slightly pixel-font look at close range.
- Task 7: Ruling R12: houseStreet "clear of the café" skips the café box only for bembel and glass (they belong on its table); covered by own tabletop/laptop-gap tests — cost: none.
- Task 7: minor (deferred): sign lettering monospace bitmap (close views only); Haltestelle disc slightly busy over a lit window; STOP_YELLOW cast `as unknown as Rgb`; no piece-to-label screen-gap assertion in general.
Task 7: fix round 1/5 (5 addressed, 0 open — tier: build 17–25→2–4 ms, interleaved A/B no worse; e2e clean 67/14; R12 pinned by name; wreath axis shared and raised; commits b506f67..4920c79)
Task 7: complete (commits 8c7c168..4920c79, review clean after 1 fix round)
- T7 minor (deferred): no low-tier test that all seven piece names exist; A/B sample small and noisy (host load 8–20 throughout the session); wreath iron not merged (one draw call).
Task 8: complete (commits 4920c79..c211d57, review clean)
- T8 numbers: make verify exit 0 first run (vitest 311, e2e 116/14); stills 371.4 kB (WebP q 0.70); light +3.4 %, half 38.5/36.8 %; skyline 0.145–0.173; 0 idle frames, 16.7 ms; tier high 9/10 at load 4.9–9.1 (quiet host not available).
- T8 minor (deferred): Küche note partly covers the street sign at 1600 compare (not in Known); As built "Measured" bullet stacks old tier history; house-size ratios carried from T2; doc figures 42 % / 1 m without report rows.
- Final: Ruling R13: whole-branch review covers this pass (afb8a34..HEAD); the earlier passes on the branch each had their own whole-branch review — cost: cross-pass interactions get only incidental review.
- Final review: With fixes. Important: (1) Küche note covers street sign at 1600 compare; (2) Review Focus 5 lacks low-tier renders. Re-graded Minor #1 (street-404 shows house on black block in orange void) to fix-wave: cheap, and a person on a failed chunk load sees it.
- Final: Ruling: "covered = valve holds, floor dry" story stands — plan prescribes it and at rest covered already meant dry — cost: an insurance purist might say cover pays rather than prevents.
- Final: Ruling: tower bearings/order, sewer-as-circle, sign letterforms, wreath over the right-hand door, Flur label in Bad on phone keller fly-in (pre-existing) stand as declined — spec silent or earlier rulings — cost: cosmetic.
- Final: Ruling: tier "high on a quiet host" stays unproven — host never quiet; reported honestly — cost: a phone may step down a tier during load.
- Final: minor (deferred): phone keller fly-in third is empty slate floor; snapshot test guards future drift only; 16.7 ms is the vsync floor (no headroom figure); depth range 0.1–3000 may flicker coplanar far faces under live orbit (unchecked); 3D chunk 4.9 kB headroom left.
Final: fix wave (commits c211d57..0e149f1): street sign clear of notes (test RED 0.1 px → GREEN), low-tier renders looked at (no defects), dusk ground below the horizon for the street-404 fallback; make verify exit 0; scoped re-review: all addressed.
- Final: minor (deferred): sign-clearance test hardcodes measured note/box sizes (update if note CSS changes); Wohnzimmer note excluded from it (14 px band gap).
