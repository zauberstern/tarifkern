import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HOUSE_CLAIMS, PLACES } from "../src/kernel/house";
import {
  chunk,
  eventClaims,
  houseYearPerils,
  PERIL_PLACE,
  parseSeed,
  retainedPerYear,
  type SettledEvent,
  settle,
  summarise,
  totals,
} from "../src/kernel/houseYears";

const FACTS = { sumInsuredCents: 3_900_000, rainClass: 3, burglariesPer100k: 180 };

describe("Perils of the played years", () => {
  it("include every cause of loss, covered or not: what is paid is the tariff's business", () => {
    const codes = houseYearPerils(FACTS).map((p) => p.code);
    expect(codes).toEqual(
      expect.arrayContaining(["burglary", "water", "fire", "storm", "natural_hazard", "glass", "bicycle"]),
    );
    for (const code of codes) {
      expect(PLACES.map((p) => p.id)).toContain(PERIL_PLACE[code]);
    }
  });
});

describe("Claims sent for the events", () => {
  const perils = houseYearPerils(FACTS);
  const index = (code: string) => perils.findIndex((p) => p.code === code);

  it("describe every event with its own amount, named in order, however many there are", () => {
    const events = Array.from({ length: 12 }, (_, i) => ({
      year: i,
      day: 10,
      peril: index("water"),
      claimCents: 1_000 * (i + 1),
    }));
    const claims = eventClaims(events, perils);
    expect(Object.keys(claims)).toEqual(Array.from({ length: 12 }, (_, i) => `e${i}`));
    expect(claims.e2).toEqual({ peril: "leitungswasser", amountCents: 3_000 });
  });

  it("use the same kind of claim as the place, so the colour and the event agree", () => {
    const fire = eventClaims([{ year: 0, day: 1, peril: index("fire"), claimCents: 50_000 }], perils).e0;
    expect(fire?.peril).toBe(HOUSE_CLAIMS.kueche.peril);
    const bike = eventClaims([{ year: 0, day: 1, peril: index("bicycle"), claimCents: 50_000 }], perils).e0;
    expect(bike).toEqual({ peril: "fahrraddiebstahl", amountCents: 50_000, itemClass: "fahrrad" });
  });
});

describe("Chunks for the batch endpoint", () => {
  it("cut twelve entries into seven and five, keeping every key", () => {
    const entries: [string, number][] = Array.from({ length: 12 }, (_, i) => [`e${i}`, i]);
    const parts = chunk(entries);
    expect(parts.map((p) => Object.keys(p).length)).toEqual([7, 5]);
    expect(Object.assign({}, ...parts)).toEqual(Object.fromEntries(entries));
    expect(chunk([])).toEqual([]);
  });
});

describe("Who pays", () => {
  it("splits each claim between the household and the insurer, never more than the claim", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5_000_000 }), fc.integer({ min: 0, max: 6_000_000 }), (claim, payout) => {
        const [settled] = settle([{ year: 0, day: 0, peril: 0, claimCents: claim }], {
          e0: { outcome: "COVERED", payoutCents: payout },
        });
        return (
          settled !== undefined &&
          settled.insurerCents === Math.min(payout, claim) &&
          settled.householdCents + settled.insurerCents === claim
        );
      }),
    );
  });

  it("leaves an event without a verdict to the household, marked as open", () => {
    const [settled] = settle([{ year: 2, day: 40, peril: 1, claimCents: 80_000 }], {});
    expect(settled).toMatchObject({ householdCents: 80_000, insurerCents: 0, outcome: null });
  });

  it("adds up what each side paid", () => {
    const settled: SettledEvent[] = [
      { year: 0, day: 1, peril: 0, claimCents: 100, householdCents: 30, insurerCents: 70, outcome: "COVERED" },
      { year: 3, day: 9, peril: 1, claimCents: 50, householdCents: 50, insurerCents: 0, outcome: "NOT_COVERED" },
    ];
    expect(totals(settled)).toEqual({ claimCents: 150, householdCents: 80, insurerCents: 70 });
  });
});

describe("Seed in the address", () => {
  it("accepts whole numbers up to 2^53 and nothing else", () => {
    expect(parseSeed("20261214")).toBe(20_261_214n);
    for (const bad of [null, "", "-1", "1.5", "0x10", "9007199254740993", "abc", " 7"]) {
      expect(parseSeed(bad)).toBeNull();
    }
  });
});

describe("The long run", () => {
  const perils = [
    { code: "water", claimsPerYear: 0.1, meanClaimCents: 100_000, shape: 1 },
    { code: "natural_hazard", claimsPerYear: 0.05, meanClaimCents: 500_000, shape: 1 },
  ];
  const ev = (year: number, peril: number, claimCents: number) => ({ year, day: 0, peril, claimCents });

  it("charges the deductible for covered claims and the whole claim for uncovered ones, per year", () => {
    const events = [ev(0, 0, 80_000), ev(0, 1, 300_000), ev(2, 0, 10_000)];
    const covered = (code: string) => code !== "natural_hazard";
    expect(retainedPerYear(events, perils, 4, covered, 15_000)).toEqual([315_000, 0, 10_000, 0]);
  });

  it("averages over all years and takes the bad year as the mean of the worst 5 %", () => {
    const years = Array.from({ length: 100 }, (_, i) => (i < 95 ? 0 : 1_000 * (i - 94)));
    expect(summarise(years)).toEqual({ meanCents: 150, worst5Cents: 3_000 });
    expect(summarise([])).toEqual({ meanCents: 0, worst5Cents: 0 });
  });

  it("never charges more than the claims or less than nothing", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.integer({ min: 0, max: 9 }),
            fc.integer({ min: 0, max: 1 }),
            fc.integer({ min: 1, max: 900_000 }),
          ),
        ),
        fc.integer({ min: 0, max: 100_000 }),
        fc.boolean(),
        (rows, deductible, elementar) => {
          const events = rows.map(([y, p, c]) => ev(y, p, c));
          const kept = retainedPerYear(
            events,
            perils,
            10,
            (code) => elementar || code !== "natural_hazard",
            deductible,
          );
          const claims = rows.reduce((s, [, , c]) => s + c, 0);
          const total = kept.reduce((s, x) => s + x, 0);
          return kept.every((x) => x >= 0) && total <= claims;
        },
      ),
    );
  });
});
