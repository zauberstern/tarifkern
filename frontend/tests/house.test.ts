import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HOUSE_CLAIMS, OUTCOMES, PLACES, paint, type Tone, tally, tone, verdictWord } from "../src/kernel/house";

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

describe("verdictWord", () => {
  it("puts each outcome into one or two words for the label in the picture", () => {
    expect(verdictWord("COVERED")).toBe("bezahlt");
    expect(verdictWord("LIMITED")).toBe("Grenze");
    expect(verdictWord("REDUCTION_POSSIBLE")).toBe("Kürzung");
    expect(verdictWord("NOT_COVERED")).toBe("nicht versichert");
    expect(verdictWord("UNDETERMINED")).toBe("offen");
    expect(verdictWord(null)).toBe("offen");
  });
});
