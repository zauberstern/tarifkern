import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { OUTCOMES, PLACES, type PlaceId, paint } from "../src/kernel/house";
import { defaultRival, diff, dominates, score, type TariffCover } from "../src/kernel/houseCompare";

const cover = (id: string, grossCents: number, outcomes: Partial<Record<PlaceId, string>>): TariffCover => ({
  id,
  grossCents,
  places: paint(
    Object.fromEntries(
      PLACES.map(({ id: place }) => [place, { outcome: outcomes[place] ?? "COVERED", payoutCents: 0 }]),
    ),
  ),
});

const basis = cover("nordlicht-hausrat-basis", 8317, {
  keller: "NOT_COVERED",
  flur: "NOT_COVERED",
  kueche: "REDUCTION_POSSIBLE",
  terrasse: "LIMITED",
});
const komfort = cover("nordlicht-hausrat-komfort", 11_437, { flur: "LIMITED", terrasse: "LIMITED" });

describe("score", () => {
  it.each([
    ["COVERED", 2],
    ["LIMITED", 1],
    ["REDUCTION_POSSIBLE", 1],
    ["NOT_COVERED", 0],
    ["UNDETERMINED", 0],
    [null, 0],
  ] as const)("%s scores %d", (outcome, expected) => {
    expect(score(outcome)).toBe(expected);
  });
});

describe("dominates", () => {
  it("is false for equal cover", () => {
    expect(dominates(komfort, { ...komfort, id: "other" })).toBe(false);
  });

  it("is false for a trade-off", () => {
    const a = cover("a", 1, { kueche: "NOT_COVERED" });
    const b = cover("b", 1, { keller: "NOT_COVERED" });
    expect(dominates(a, b)).toBe(false);
    expect(dominates(b, a)).toBe(false);
  });

  it("is true when at least as good everywhere and better somewhere", () => {
    expect(dominates(komfort, basis)).toBe(true);
    expect(dominates(basis, komfort)).toBe(false);
  });
});

describe("defaultRival", () => {
  it("picks the cheapest tariff that dominates", () => {
    const premium = cover("z-premium", 20_000, {});
    expect(defaultRival(basis.id, [basis, komfort, premium])).toBe(komfort.id);
  });

  it("breaks a price tie by total score, then by id", () => {
    const a = cover("b-tie", 9000, { flur: "LIMITED" });
    const b = cover("a-tie", 9000, { flur: "LIMITED", terrasse: "LIMITED" });
    const c = cover("c-tie", 9000, {});
    expect(defaultRival(basis.id, [basis, a, b, c])).toBe("c-tie");
    expect(defaultRival(basis.id, [basis, a, b])).toBe("b-tie");
    const d = cover("a-same", 9000, { flur: "LIMITED" });
    expect(defaultRival(basis.id, [basis, a, d])).toBe("a-same");
  });

  it("is null when the base is already the best", () => {
    const best = cover("best", 30_000, {});
    expect(defaultRival(best.id, [basis, komfort, best])).toBeNull();
  });

  it("is null when nothing dominates", () => {
    const other = cover("other", 5000, { cafe: "NOT_COVERED" });
    const only = cover("only", 4000, { keller: "NOT_COVERED" });
    expect(defaultRival(only.id, [only, other])).toBeNull();
  });

  it("is null for an unknown base", () => {
    expect(defaultRival("missing", [basis, komfort])).toBeNull();
  });
});

describe("diff", () => {
  it("names the rooms that improve, in house order, and the price difference", () => {
    expect(diff(basis, komfort)).toEqual({
      improved: ["kueche", "flur", "keller"],
      full: ["kueche", "keller"],
      worsened: [],
      deltaCents: 3120,
    });
  });

  it("names the rooms that get worse", () => {
    expect(diff(komfort, basis)).toEqual({
      improved: [],
      full: [],
      worsened: ["kueche", "flur", "keller"],
      deltaCents: -3120,
    });
  });
});

const arbitraryCover = fc
  .record({
    id: fc.string({ minLength: 1, maxLength: 6 }),
    grossCents: fc.integer({ min: 0, max: 100_000 }),
    outcomes: fc.tuple(...PLACES.map(() => fc.constantFrom(...OUTCOMES))),
  })
  .map(({ id, grossCents, outcomes }) =>
    cover(id, grossCents, Object.fromEntries(PLACES.map(({ id: place }, i) => [place, outcomes[i]]))),
  );

describe("properties", () => {
  it("dominance is irreflexive and asymmetric", () => {
    fc.assert(
      fc.property(arbitraryCover, arbitraryCover, (a, b) => {
        expect(dominates(a, a)).toBe(false);
        expect(dominates(a, b) && dominates(b, a)).toBe(false);
      }),
    );
  });

  it("the default rival always dominates the base", () => {
    fc.assert(
      fc.property(fc.array(arbitraryCover, { minLength: 1, maxLength: 12 }), (raw) => {
        const tariffs = raw.map((t, i) => ({ ...t, id: `${t.id}-${i}` }));
        const base = tariffs[0] as TariffCover;
        const rival = defaultRival(base.id, tariffs);
        if (rival !== null) {
          expect(dominates(tariffs.find((t) => t.id === rival) as TariffCover, base)).toBe(true);
        }
      }),
    );
  });
});
