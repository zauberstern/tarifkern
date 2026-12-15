import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { OUTCOMES, PLACES, type PlaceId, paint } from "../src/kernel/house";
import {
  canShowRival,
  cheaperEqual,
  defaultRival,
  diff,
  dominates,
  score,
  type TariffCover,
} from "../src/kernel/houseCompare";

const ALL = new Set<PlaceId>(PLACES.map((p) => p.id));
const PAID: Record<string, number> = { COVERED: 100_000, LIMITED: 50_000, REDUCTION_POSSIBLE: 50_000 };

const cover = (
  id: string,
  grossCents: number,
  outcomes: Partial<Record<PlaceId, string>>,
  payouts: Partial<Record<PlaceId, number>> = {},
): TariffCover => ({
  id,
  grossCents,
  places: paint(
    Object.fromEntries(
      PLACES.map(({ id: place }) => {
        const outcome = outcomes[place] ?? "COVERED";
        return [place, { outcome, payoutCents: payouts[place] ?? PAID[outcome] ?? 0 }];
      }),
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
    expect(dominates(komfort, { ...komfort, id: "other" }, ALL)).toBe(false);
  });

  it("is false for a trade-off", () => {
    const a = cover("a", 1, { kueche: "NOT_COVERED" });
    const b = cover("b", 1, { keller: "NOT_COVERED" });
    expect(dominates(a, b, ALL)).toBe(false);
    expect(dominates(b, a, ALL)).toBe(false);
  });

  it("is true when at least as good everywhere and better somewhere", () => {
    expect(dominates(komfort, basis, ALL)).toBe(true);
    expect(dominates(basis, komfort, ALL)).toBe(false);
  });
});

describe("defaultRival", () => {
  it("picks the cheapest tariff that dominates", () => {
    const premium = cover("z-premium", 20_000, {});
    expect(defaultRival(basis.id, [basis, komfort, premium], ALL)).toBe(komfort.id);
  });

  it("breaks a price tie by total score, then by id", () => {
    const a = cover("b-tie", 9000, { flur: "LIMITED" });
    const b = cover("a-tie", 9000, { flur: "LIMITED", terrasse: "LIMITED" });
    const c = cover("c-tie", 9000, {});
    expect(defaultRival(basis.id, [basis, a, b, c], ALL)).toBe("c-tie");
    expect(defaultRival(basis.id, [basis, a, b], ALL)).toBe("b-tie");
    const d = cover("a-same", 9000, { flur: "LIMITED" });
    expect(defaultRival(basis.id, [basis, a, d], ALL)).toBe("a-same");
  });

  it("is null when the base is already the best", () => {
    const best = cover("best", 30_000, {});
    expect(defaultRival(best.id, [basis, komfort, best], ALL)).toBeNull();
  });

  it("is null when nothing dominates", () => {
    const other = cover("other", 5000, { cafe: "NOT_COVERED" });
    const only = cover("only", 4000, { keller: "NOT_COVERED" });
    expect(defaultRival(only.id, [only, other], ALL)).toBeNull();
  });

  it("is null for an unknown base", () => {
    expect(defaultRival("missing", [basis, komfort], ALL)).toBeNull();
  });
});

describe("diff", () => {
  it("names the rooms that improve, in house order, and the price difference", () => {
    expect(diff(basis, komfort, ALL)).toEqual({
      improved: ["kueche", "flur", "keller"],
      full: ["kueche", "keller"],
      worsened: [],
      deltaCents: 3120,
      gapClosed: { place: "keller", amountCents: 100_000 },
      sameForLess: false,
    });
  });

  it("names the rooms that get worse", () => {
    expect(diff(komfort, basis, ALL)).toEqual({
      improved: [],
      full: [],
      worsened: ["kueche", "flur", "keller"],
      deltaCents: -3120,
      gapClosed: null,
      sameForLess: false,
    });
  });
});

const NO_FLUR = new Set<PlaceId>(PLACES.map((p) => p.id).filter((id) => id !== "flur"));
const NOTHING = new Set<PlaceId>();

describe("over what you own", () => {
  const plain = cover("plain", 8000, { flur: "NOT_COVERED" });
  const bike = cover("bike", 9000, {});

  it("does not dominate when the only gain is in a room not owned", () => {
    expect(dominates(bike, plain, ALL)).toBe(true);
    expect(dominates(bike, plain, NO_FLUR)).toBe(false);
    expect(defaultRival(plain.id, [plain, bike], NO_FLUR)).toBeNull();
    expect(defaultRival(plain.id, [plain, bike], ALL)).toBe("bike");
  });

  it("leaves unowned rooms out of the diff", () => {
    const d = diff(plain, bike, NO_FLUR);
    expect(d.improved).toEqual([]);
    expect(d.gapClosed).toBeNull();
    expect(diff(plain, bike, NOTHING).improved).toEqual([]);
  });

  it("compares payout cents: two LIMITED rooms with different payouts", () => {
    const low = cover("low", 5000, { dach: "LIMITED" }, { dach: 250_000 });
    const high = cover("high", 6000, { dach: "LIMITED" }, { dach: 400_000 });
    expect(diff(low, high, ALL)).toEqual({
      improved: ["dach"],
      full: [],
      worsened: [],
      deltaCents: 1000,
      gapClosed: { place: "dach", amountCents: 150_000 },
      sameForLess: false,
    });
  });

  it("R6: at equal payout, a cut possible is worse than covered", () => {
    const cut = cover("cut", 5000, { kueche: "REDUCTION_POSSIBLE" }, { kueche: 100_000 });
    const full = cover("full", 6000, { kueche: "COVERED" }, { kueche: 100_000 });
    expect(dominates(full, cut, ALL)).toBe(true);
    expect(dominates(cut, full, ALL)).toBe(false);
    expect(diff(cut, full, ALL)).toEqual({
      improved: ["kueche"],
      full: ["kueche"],
      worsened: [],
      deltaCents: 1000,
      gapClosed: { place: "kueche", amountCents: 0 },
      sameForLess: false,
    });
    expect(diff(full, cut, ALL).worsened).toEqual(["kueche"]);
    const cheapCut = { ...cut, grossCents: 4000 };
    expect(diff(full, cheapCut, ALL).sameForLess).toBe(false);
  });

  it("names the positive payout gap, not an earlier equal-cents room", () => {
    // dach (first in house order) improves by score only; keller later by 50 000 cents.
    const base = cover("b", 5000, { dach: "REDUCTION_POSSIBLE", keller: "NOT_COVERED" }, { dach: 100_000 });
    const rival = cover("r", 6000, { dach: "COVERED" }, { dach: 100_000, keller: 50_000 });
    const d = diff(base, rival, ALL);
    expect(d.improved).toEqual(["dach", "keller"]);
    expect(d.gapClosed).toEqual({ place: "keller", amountCents: 50_000 });
  });

  it("counts a missing payout as zero", () => {
    const open = cover("open", 5000, { dach: "UNDETERMINED" });
    const paid = cover("paid", 5000, {});
    expect(diff(open, paid, ALL).improved).toContain("dach");
    expect(diff(open, paid, ALL).full).toContain("dach");
  });

  it("is sameForLess when the payouts are equal everywhere owned and the rival is cheaper", () => {
    const dear = cover("dear", 12_050, {});
    const cheap = cover("cheap", 8000, {});
    expect(diff(dear, cheap, ALL)).toMatchObject({ improved: [], worsened: [], deltaCents: -4050, sameForLess: true });
    expect(diff(cheap, dear, ALL).sameForLess).toBe(false);
    expect(diff(dear, { ...cheap, grossCents: 12_050 }, ALL).sameForLess).toBe(false);
  });

  it("picks the cheapest tariff that pays the same for less", () => {
    const dear = cover("dear", 12_000, {});
    const a = cover("a", 9000, {});
    const b = cover("b", 8000, {});
    const worse = cover("worse", 5000, { dach: "NOT_COVERED" });
    expect(cheaperEqual(dear.id, [dear, a, b, worse], ALL)).toBe("b");
    expect(cheaperEqual(dear.id, [dear, worse], ALL)).toBeNull();
    expect(cheaperEqual(dear.id, [dear, worse], new Set<PlaceId>(["kueche"]))).toBe("worse");
    expect(cheaperEqual("missing", [dear, a], ALL)).toBeNull();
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
        expect(dominates(a, a, ALL)).toBe(false);
        expect(dominates(a, b, ALL) && dominates(b, a, ALL)).toBe(false);
      }),
    );
  });

  it("the default rival always dominates the base, over any owned set", () => {
    const ownedSet = fc.subarray(PLACES.map((p) => p.id)).map((ids) => new Set<PlaceId>(ids));
    fc.assert(
      fc.property(fc.array(arbitraryCover, { minLength: 1, maxLength: 12 }), ownedSet, (raw, owned) => {
        const tariffs = raw.map((t, i) => ({ ...t, id: `${t.id}-${i}` }));
        const base = tariffs[0] as TariffCover;
        const rival = defaultRival(base.id, tariffs, owned);
        if (rival !== null) {
          expect(dominates(tariffs.find((t) => t.id === rival) as TariffCover, base, owned)).toBe(true);
          expect(diff(base, tariffs.find((t) => t.id === rival) as TariffCover, owned).improved.length).toBeGreaterThan(
            0,
          );
        }
      }),
    );
  });
});

describe("canShowRival", () => {
  const d = (over: Partial<Parameters<typeof canShowRival>[0] & object>) => ({
    improved: [],
    full: [],
    worsened: [],
    deltaCents: 0,
    gapClosed: null,
    sameForLess: false,
    ...over,
  });
  it("a rival that lights more, or the same for less, or darkens a room can be viewed", () => {
    expect(canShowRival(d({ improved: ["keller"] }))).toBe(true);
    expect(canShowRival(d({ sameForLess: true, deltaCents: -100 }))).toBe(true);
    expect(canShowRival(d({ worsened: ["keller"] }))).toBe(true);
  });
  it("a rival that changes nothing, or no comparison, cannot", () => {
    expect(canShowRival(d({ deltaCents: 500 }))).toBe(false);
    expect(canShowRival(null)).toBe(false);
  });
});
