import { describe, expect, it } from "vitest";
import type { PlaceId } from "../src/kernel/house";
import { ledger } from "../src/kernel/houseLedger";
import { houseYearPerils, settle } from "../src/kernel/houseYears";
import { ledgerLine } from "../src/ui/houseLedgerLine";

const perils = houseYearPerils({ sumInsuredCents: 3_900_000, rainClass: 3, burglariesPer100k: 180 });
const at = (code: string) => perils.findIndex((p) => p.code === code);
const ALL: ReadonlySet<PlaceId> = new Set(["flur", "cafe", "keller", "bad", "kueche", "dach", "terrasse"] as PlaceId[]);
const paid = (payoutCents: number, outcome = "COVERED") => ({ outcome, payoutCents });

// Twelve events, one a year apart or so: more than one batch call can price.
const twelve = Array.from({ length: 12 }, (_, i) => ({
  year: Math.floor(i / 2) % 10,
  day: i,
  peril: at(i % 2 === 0 ? "water" : "natural_hazard"),
  claimCents: 100_000 + i * 1_000,
}));
const allVerdicts = Object.fromEntries(twelve.map((_, i) => [`e${i}`, paid(60_000 + i)]));

describe("The ledger", () => {
  it("prices every one of twelve events: the sides add up to the settled totals", () => {
    const col = ledger(twelve, perils, allVerdicts, 30_000, 10, ALL);
    const settled = settle(twelve, allVerdicts);
    const sum = (pick: (e: (typeof settled)[number]) => number) => settled.reduce((s, e) => s + pick(e), 0);
    expect(col.insurerCents).toBe(sum((e) => e.insurerCents));
    expect(col.householdCents).toBe(sum((e) => e.householdCents));
    expect(col.insurerCents + col.householdCents).toBe(sum((e) => e.claimCents));
    expect(col.premiumsCents).toBe(300_000);
  });

  it("keeps only the years before upToYear, and no premiums before the first year", () => {
    const col = ledger(twelve, perils, allVerdicts, 30_000, 5, ALL);
    const early = twelve.filter((e) => e.year < 5);
    expect(early.length).toBeGreaterThan(0);
    expect(early.length).toBeLessThan(twelve.length);
    expect(col.insurerCents + col.householdCents).toBe(early.reduce((s, e) => s + e.claimCents, 0));
    expect(col.premiumsCents).toBe(150_000);
    expect(ledger(twelve, perils, allVerdicts, 30_000, 0, ALL)).toEqual({
      premiumsCents: 0,
      insurerCents: 0,
      householdCents: 0,
      unsureCents: 0,
    });
  });

  it("drops what happens in a room the household does not have, and keeps the rest", () => {
    const events = [
      { year: 1, day: 3, peril: at("natural_hazard"), claimCents: 200_000 },
      { year: 2, day: 9, peril: at("burglary"), claimCents: 80_000 },
    ];
    const verdicts = { e0: paid(150_000), e1: paid(50_000) };
    const noKeller = new Set(ALL);
    noKeller.delete("keller");
    const col = ledger(events, perils, verdicts, 0, 10, noKeller);
    expect(col.insurerCents).toBe(50_000);
    expect(col.householdCents).toBe(30_000);
  });

  it("counts the insurer's share of a possible reduction or an undetermined outcome as unsure", () => {
    const events = [
      { year: 0, day: 1, peril: at("water"), claimCents: 100_000 },
      { year: 1, day: 1, peril: at("fire"), claimCents: 100_000 },
      { year: 2, day: 1, peril: at("storm"), claimCents: 100_000 },
    ];
    const verdicts = {
      e0: paid(70_000, "REDUCTION_POSSIBLE"),
      e1: paid(100_000),
      e2: paid(20_000, "UNDETERMINED"),
    };
    const col = ledger(events, perils, verdicts, 0, 10, ALL);
    expect(col.unsureCents).toBe(90_000);
    expect(col.insurerCents).toBe(190_000);
  });
});

describe("The ledger line", () => {
  const line = (...args: Parameters<typeof ledgerLine>) => ledgerLine(...args).replaceAll("\u00a0", " ");
  const col = (premiumsCents: number, householdCents: number) => ({
    premiumsCents,
    householdCents,
    insurerCents: 0,
    unsureCents: 0,
  });

  it("names the tariff with the better household position, in whole euros", () => {
    expect(line({ label: "Basis", col: col(50_000, 200_000) }, { label: "Komfort", col: col(80_000, 0) }, 10)).toBe(
      "Über 10 Jahre stand der Haushalt mit Komfort um 1.700 € besser da.",
    );
    expect(line({ label: "Basis", col: col(10_000, 0) }, { label: "Komfort", col: col(80_000, 0) }, 4)).toBe(
      "Über 4 Jahre stand der Haushalt mit Basis um 700 € besser da.",
    );
  });

  it("says so when both stand equal", () => {
    expect(line({ label: "A", col: col(100, 50) }, { label: "B", col: col(50, 100) }, 10)).toBe(
      "Über 10 Jahre stand der Haushalt mit beiden gleich da.",
    );
  });

  it("is singular for one year and silent for none", () => {
    expect(line({ label: "A", col: col(100, 0) }, { label: "B", col: col(900, 0) }, 1)).toBe(
      "Über 1 Jahr stand der Haushalt mit A um 8 € besser da.",
    );
    expect(line({ label: "A", col: col(100_00, 0) }, null, 1)).toMatch(/^Über 1 Jahr: /);
    expect(line({ label: "A", col: col(0, 0) }, { label: "B", col: col(900, 0) }, 0)).toBe("");
    expect(line({ label: "A", col: col(0, 0) }, null, 0)).toBe("");
  });

  it("calls a difference under one euro after rounding equal", () => {
    expect(line({ label: "A", col: col(10_000, 0) }, { label: "B", col: col(10_049, 0) }, 3)).toBe(
      "Über 3 Jahre stand der Haushalt mit beiden gleich da.",
    );
  });

  it("sums up a single tariff", () => {
    expect(
      line(
        { label: "A", col: { premiumsCents: 120_000, insurerCents: 340_000, householdCents: 15_000, unsureCents: 0 } },
        null,
        10,
      ),
    ).toBe("Über 10 Jahre: 1.200 € Beiträge, 3.400 € von der Versicherung, 150 € selbst getragen.");
  });
});
