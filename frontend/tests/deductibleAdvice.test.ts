import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  breakEvenYears,
  recommend,
  totalCostCents,
  type ValuedOption,
  valueMenu,
} from "../src/kernel/deductibleAdvice";
import { loadKernelFromBytes, simulateMenu } from "../src/kernel/kernel";
import { hausratPerils, STRESS_PERCENT, stressed } from "../src/kernel/lossModel";

beforeAll(() => {
  loadKernelFromBytes(readFileSync(new URL("../../rust-kernel/pkg/tarifkern_core_bg.wasm", import.meta.url)));
});

const household = {
  sumInsuredCents: 3_900_000,
  rainClass: 2,
  burglariesPer100k: 176,
  elementarCovered: true,
  features: ["glasbruch"],
} as const;
const option = (
  deductibleCents: number,
  grossCents: number,
  expectedCents: number,
  badYearCents: number,
): ValuedOption => ({
  deductibleCents,
  grossCents,
  expectedCents,
  badYearCents,
});

describe("loss model for Hausrat", () => {
  it("derives the burglary rate from the district's reported cases and two persons per household", () => {
    const burglary = hausratPerils(household).find((p) => p.code === "burglary");
    expect(burglary?.claimsPerYear).toBeCloseTo((176 / 100_000) * 2, 12);
    expect(hausratPerils({ ...household, burglariesPer100k: 0 }).some((p) => p.code === "burglary")).toBe(false);
  });

  it("scales property perils with the sum insured and keeps small-claim perils flat", () => {
    const small = hausratPerils(household);
    const large = hausratPerils({ ...household, sumInsuredCents: 7_800_000 });
    const mean = (perils: typeof small, code: string) => perils.find((p) => p.code === code)?.meanClaimCents ?? 0;
    expect(mean(large, "water")).toBe(2 * mean(small, "water"));
    expect(mean(large, "fire")).toBe(2 * mean(small, "fire"));
    expect(mean(large, "glass")).toBe(mean(small, "glass"));
  });

  it("counts natural hazards only when covered, more often in a wetter rain class", () => {
    const rate = (rainClass: 1 | 2 | 3 | 4) =>
      hausratPerils({ ...household, rainClass }).find((p) => p.code === "natural_hazard")?.claimsPerYear ?? 0;
    expect(rate(1)).toBeLessThan(rate(2));
    expect(rate(3)).toBeLessThan(rate(4));
    expect(hausratPerils({ ...household, elementarCovered: false }).some((p) => p.code === "natural_hazard")).toBe(
      false,
    );
  });

  it("counts glass and bicycle theft only where the tariff covers them", () => {
    const codes = (features: string[]) => hausratPerils({ ...household, features }).map((p) => p.code);
    expect(codes([])).not.toContain("glass");
    expect(codes(["glasbruch"])).toContain("glass");
    expect(codes(["fahrraddiebstahl"])).toContain("bicycle");
    expect(codes(["glasbruch"])).not.toContain("bicycle");
  });

  it("stresses frequency and claim size together and leaves the shape", () => {
    const [before] = hausratPerils(household);
    const [after] = stressed(hausratPerils(household));
    expect(STRESS_PERCENT).toBe(25);
    expect(after?.claimsPerYear).toBeCloseTo((before?.claimsPerYear ?? 0) * 1.25, 12);
    expect(after?.meanClaimCents).toBeCloseTo((before?.meanClaimCents ?? 0) * 1.25, 6);
    expect(after?.shape).toBe(before?.shape);
  });
});

describe("valuing a deductible menu", () => {
  const menu = [
    { deductibleCents: 0, grossCents: 11_567 },
    { deductibleCents: 15_000, grossCents: 10_758 },
    { deductibleCents: 30_000, grossCents: 10_179 },
  ];
  const run = () =>
    valueMenu((perils, deductibles) => simulateMenu(7n, perils, deductibles, 20_000), hausratPerils(household), menu);

  it("keeps prices and order, and retains nothing without a deductible", () => {
    const valued = run();
    expect(valued.map((o) => [o.deductibleCents, o.grossCents])).toEqual(
      menu.map((o) => [o.deductibleCents, o.grossCents]),
    );
    expect(valued[0]).toMatchObject({ expectedCents: 0, badYearCents: 0 });
  });

  it("retains more with a higher deductible, and the bad year is never milder than the average one", () => {
    const valued = run();
    for (const [i, current] of valued.entries()) {
      const previous = valued[i - 1];
      expect(current.badYearCents).toBeGreaterThanOrEqual(current.expectedCents);
      if (previous !== undefined) {
        expect(current.expectedCents).toBeGreaterThan(previous.expectedCents);
        expect(current.badYearCents).toBeGreaterThanOrEqual(previous.badYearCents);
      }
    }
  });

  it("takes the bad year from the stressed scenario", () => {
    const perils = hausratPerils(household);
    const stressedRun = simulateMenu(7n, stressed(perils), [15_000], 20_000)[0];
    const centralRun = simulateMenu(7n, perils, [15_000], 20_000)[0];
    expect(run()[1]).toMatchObject({ expectedCents: centralRun?.meanCents, badYearCents: stressedRun?.cvar95Cents });
  });

  it("is the same every time", () => {
    expect(run()).toEqual(run());
  });
});

describe("choosing among valued options", () => {
  const options = [option(0, 12_000, 0, 0), option(15_000, 11_000, 600, 15_000), option(50_000, 9_000, 1_500, 50_000)];

  it("adds premium and retained loss, weighted between the average and the bad year", () => {
    const [, middle] = options;
    expect(totalCostCents(middle as ValuedOption, 0)).toBe(11_600);
    expect(totalCostCents(middle as ValuedOption, 100)).toBe(26_000);
    expect(totalCostCents(middle as ValuedOption, 50)).toBe(11_000 + 7_800);
    expect(totalCostCents(middle as ValuedOption, 33)).toBe(11_000 + Math.round((67 * 600 + 33 * 15_000) / 100));
  });

  it("clamps caution to 0–100", () => {
    const [, middle] = options;
    expect(totalCostCents(middle as ValuedOption, -20)).toBe(11_600);
    expect(totalCostCents(middle as ValuedOption, 250)).toBe(26_000);
  });

  it("recommends the cheapest total: a high deductible for someone with reserves, none for someone without", () => {
    expect(recommend(options, 0)?.deductibleCents).toBe(50_000);
    expect(recommend(options, 100)?.deductibleCents).toBe(0);
  });

  it("prefers the lower deductible on a tie and has no advice for an empty menu", () => {
    expect(recommend([option(0, 10_000, 0, 0), option(15_000, 9_400, 600, 600)], 0)?.deductibleCents).toBe(0);
    expect(recommend([option(15_000, 9_400, 600, 600), option(0, 10_000, 0, 0)], 0)?.deductibleCents).toBe(0);
    expect(recommend([], 50)).toBeNull();
  });

  it("states after how many claim-free years the higher deductible has paid for itself", () => {
    // 150 EUR more deductible for 10 EUR less premium: 15 years.
    expect(breakEvenYears(option(0, 12_000, 0, 0), option(15_000, 11_000, 0, 0))).toBe(15);
    // 350 EUR for 20 EUR: 17.5, so 18 full years.
    expect(breakEvenYears(option(15_000, 11_000, 0, 0), option(50_000, 9_000, 0, 0))).toBe(18);
    expect(breakEvenYears(option(0, 12_000, 0, 0), option(15_000, 12_000, 0, 0))).toBeNull();
    expect(breakEvenYears(option(0, 12_000, 0, 0), option(15_000, 12_500, 0, 0))).toBeNull();
  });
});
