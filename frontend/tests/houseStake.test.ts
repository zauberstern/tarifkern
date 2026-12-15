import { describe, expect, it } from "vitest";
import type { HouseClaim, Painted } from "../src/kernel/house";
import { HOUSEHOLD_VALUE_PER_SQM_CENTS, householdValueCents, lightLevel, stake } from "../src/kernel/houseStake";
import { noteLines } from "../src/ui/houseNote";

const claim = (amountCents: number, peril = "brand"): HouseClaim => ({ peril, amountCents });
const painted = (outcome: string | null, payoutCents: number | null): Painted => ({
  tone: "none",
  outcome,
  payoutCents,
});

describe("stake and lightLevel", () => {
  it("paid: covered in full", () => {
    const s = stake(claim(500_000), painted("COVERED", 500_000), 0);
    expect(s.kind).toBe("paid");
    expect(lightLevel(s)).toBe(1);
  });

  it("paid: covered after a deductible is still fully lit", () => {
    const s = stake(claim(500_000), painted("COVERED", 485_000), 15_000);
    expect(s).toEqual({ amountCents: 500_000, payoutCents: 485_000, deductibleCents: 15_000, kind: "paid" });
    expect(lightLevel(s)).toBe(1);
  });

  it("paid: a deductible above the amount bounds at zero", () => {
    const s = stake(claim(10_000), painted("COVERED", 0), 15_000);
    expect(s.kind).toBe("paid");
    expect(lightLevel(s)).toBe(1);
  });

  it("partial: underinsured covered", () => {
    const s = stake(claim(500_000), painted("COVERED", 350_000), 0);
    expect(s.kind).toBe("partial");
    expect(lightLevel(s)).toBeCloseTo(0.7, 10);
  });

  it("partial: limited, measured against amount minus deductible", () => {
    const s = stake(claim(400_000, "leitungswasser"), painted("LIMITED", 100_000), 0);
    expect(s.kind).toBe("partial");
    expect(lightLevel(s)).toBe(0.25);
    const d = stake(claim(400_000), painted("LIMITED", 100_000), 200_000);
    expect(lightLevel(d)).toBe(0.5);
  });

  it("partial level is clamped and never divides by zero", () => {
    expect(lightLevel({ amountCents: 100, payoutCents: 500, deductibleCents: 0, kind: "partial" })).toBe(1);
    expect(lightLevel({ amountCents: 100, payoutCents: 0, deductibleCents: 500, kind: "partial" })).toBe(0);
    expect(lightLevel({ amountCents: 100, payoutCents: 5, deductibleCents: 500, kind: "partial" })).toBe(1);
    expect(lightLevel({ amountCents: 100, payoutCents: null, deductibleCents: 0, kind: "partial" })).toBe(0);
  });

  it("cut, none and open", () => {
    const cut = stake(claim(600_000), painted("REDUCTION_POSSIBLE", 600_000), 0);
    expect(cut.kind).toBe("cut");
    expect(lightLevel(cut)).toBe(0.6);
    const none = stake(claim(120_000, "fahrraddiebstahl"), painted("NOT_COVERED", 0), 0);
    expect(none.kind).toBe("none");
    expect(lightLevel(none)).toBe(0);
    for (const p of [painted("UNDETERMINED", null), painted(null, null)]) {
      const open = stake(claim(600_000), p, 0);
      expect(open.kind).toBe("open");
      expect(lightLevel(open)).toBe(0);
    }
  });
});

describe("household value", () => {
  it("is 650 euros per square metre, in cents", () => {
    expect(HOUSEHOLD_VALUE_PER_SQM_CENTS).toBe(65_000);
    expect(householdValueCents(60)).toBe(3_900_000);
  });
});

describe("noteLines", () => {
  const note = (c: HouseClaim, p: Painted, ded = 0) => noteLines(c.peril, stake(c, p, ded));
  const nb = (text: string) => text.replaceAll(" €", " €");

  it("paid, no deductible", () => {
    expect(note(claim(500_000, "elementar"), painted("COVERED", 500_000))).toEqual([
      nb("Starkregen 5.000 € · zahlt 5.000 €"),
    ]);
  });
  it("paid, with deductible", () => {
    expect(note(claim(500_000, "elementar"), painted("COVERED", 485_000), 15_000)).toEqual([
      nb("Starkregen 5.000 € · zahlt 4.850 € nach 150 € Selbstbeteiligung"),
    ]);
  });
  it("partial", () => {
    expect(note(claim(400_000, "leitungswasser"), painted("LIMITED", 250_000))).toEqual([
      nb("Leitungswasser 4.000 € · zahlt 2.500 €"),
    ]);
  });
  it("partial, covered but underinsured, with deductible: names it", () => {
    expect(note(claim(400_000, "leitungswasser"), painted("COVERED", 339_500), 15_000)).toEqual([
      nb("Leitungswasser 4.000 € · zahlt 3.395 € nach 150 € Selbstbeteiligung"),
    ]);
  });
  it("cut", () => {
    expect(note(claim(600_000), painted("REDUCTION_POSSIBLE", 600_000))).toEqual([
      nb("Brand 6.000 € · zahlt bis 6.000 €, Kürzung möglich"),
    ]);
  });
  it("none", () => {
    expect(note(claim(120_000, "fahrraddiebstahl"), painted("NOT_COVERED", 0))).toEqual([
      nb("Fahrrad 1.200 € · zahlt 0 €"),
    ]);
  });
  it("open", () => {
    expect(note(claim(600_000), painted("UNDETERMINED", null))).toEqual([nb("Brand 6.000 € · nicht entschieden")]);
  });
});
