import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  floorPlan,
  HOUSE_CLAIMS,
  OUTCOMES,
  PLACES,
  type PlaceId,
  paint,
  type Tone,
  tally,
  tone,
} from "../src/kernel/house";

const PERILS = [
  "brand",
  "leitungswasser",
  "einbruchdiebstahl",
  "sturm_hagel",
  "elementar",
  "fahrraddiebstahl",
  "ueberspannung",
  "glasbruch",
];

const cell = (outcome: string, payoutCents = 0) => ({ outcome, payoutCents, claimedCents: 100_000 });

describe("Places in the house", () => {
  it("are seven, the most the batch endpoint answers, each with a claim the server understands", () => {
    expect(PLACES).toHaveLength(7);
    expect(Object.keys(HOUSE_CLAIMS)).toEqual(PLACES.map((p) => p.id));
    for (const place of PLACES) {
      const claim = HOUSE_CLAIMS[place.id];
      expect(PERILS).toContain(claim.peril);
      expect(Number.isInteger(claim.amountCents) && claim.amountCents > 0).toBe(true);
      expect(place.id).toMatch(/^[a-z][a-z0-9_]{0,19}$/);
      expect(place.scenario).toMatch(/\d/); // the assumed loss is stated, not hidden
      expect(Object.keys(claim)).not.toContain("deductibleCents");
    }
  });

  it("keep the café outside the home and everything else inside", () => {
    expect(HOUSE_CLAIMS.cafe.location).toBe("unterwegs");
    for (const place of PLACES.filter((p) => p.id !== "cafe")) {
      expect(HOUSE_CLAIMS[place.id].location ?? "wohnung").toBe("wohnung");
    }
  });
});

describe("Colour for a verdict", () => {
  it("is defined for every outcome the server can give, and grey for anything else", () => {
    const expected: Record<string, Tone> = {
      COVERED: "good",
      LIMITED: "wait",
      REDUCTION_POSSIBLE: "wait",
      NOT_COVERED: "bad",
      UNDETERMINED: "none",
    };
    expect([...OUTCOMES].sort()).toEqual(Object.keys(expected).sort());
    for (const outcome of OUTCOMES) {
      expect(tone(outcome)).toBe(expected[outcome]);
    }
    fc.assert(
      fc.property(
        fc.string().filter((s) => !(OUTCOMES as readonly string[]).includes(s)),
        (s) => tone(s) === "none",
      ),
    );
  });

  it("paints every place, grey where no verdict has arrived", () => {
    const painted = paint({ keller: cell("NOT_COVERED"), kueche: cell("REDUCTION_POSSIBLE", 585_000) });
    expect(Object.keys(painted)).toEqual(PLACES.map((p) => p.id));
    expect(painted.keller).toEqual({ tone: "bad", outcome: "NOT_COVERED", payoutCents: 0 });
    expect(painted.kueche).toEqual({ tone: "wait", outcome: "REDUCTION_POSSIBLE", payoutCents: 585_000 });
    expect(painted.bad).toEqual({ tone: "none", outcome: null, payoutCents: null });
    expect(paint(undefined).dach.tone).toBe("none");
  });

  it("counts places per colour, always adding up to seven", () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.constantFrom(...PLACES.map((p) => p.id)), fc.constantFrom(...OUTCOMES, "SOMETHING_NEW")),
        (outcomes) => {
          const cells = Object.fromEntries(Object.entries(outcomes).map(([k, o]) => [k, cell(o)]));
          const counts = tally(paint(cells));
          return counts.good + counts.wait + counts.bad + counts.none === 7;
        },
      ),
    );
  });
});

describe("Floor plan", () => {
  const area = fc.integer({ min: 10, max: 1_000 });

  it("gives every place a box of positive size inside the drawing", () => {
    fc.assert(
      fc.property(area, (sqm) => {
        const plan = floorPlan(sqm);
        return PLACES.every(({ id }) => {
          const b = plan.rooms[id];
          return b.w > 0 && b.h > 0 && b.x >= 0 && b.y >= 0 && b.x + b.w <= plan.width && b.y + b.h <= plan.height;
        });
      }),
    );
  });

  it("never lets two places overlap", () => {
    fc.assert(
      fc.property(area, (sqm) => {
        const rooms = Object.values(floorPlan(sqm).rooms);
        return rooms.every((a, i) =>
          rooms
            .slice(i + 1)
            .every(
              (b) =>
                a.x + a.w <= b.x + 1e-9 ||
                b.x + b.w <= a.x + 1e-9 ||
                a.y + a.h <= b.y + 1e-9 ||
                b.y + b.h <= a.y + 1e-9,
            ),
        );
      }),
    );
  });

  it("grows with the living area and stacks roof over rooms over cellar", () => {
    fc.assert(fc.property(area, area, (a, b) => (a <= b ? floorPlan(a).width <= floorPlan(b).width : true)));
    const plan = floorPlan(60);
    const above = (upper: PlaceId, lower: PlaceId) =>
      plan.rooms[upper].y + plan.rooms[upper].h <= plan.rooms[lower].y + 1e-9;
    expect(above("dach", "kueche")).toBe(true);
    expect(above("bad", "keller")).toBe(true);
    expect(plan.rooms.cafe.x).toBeGreaterThanOrEqual(plan.houseWidth);
  });
});
