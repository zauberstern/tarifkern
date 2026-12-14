import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { goldenCases, goldenYears, runGoldenCase, runGoldenYears } from "../src/kernel/golden";
import { loadKernelFromBytes, simulateMenu } from "../src/kernel/kernel";

beforeAll(() => {
  loadKernelFromBytes(readFileSync(new URL("../../rust-kernel/pkg/tarifkern_core_bg.wasm", import.meta.url)));
});

describe("simulation kernel (wasm32)", () => {
  it("has golden cases to check", () => {
    expect(goldenCases.length).toBeGreaterThanOrEqual(3);
  });

  it.each(goldenCases)("matches the native golden values for seed $seed", (c) => {
    const { got, matches } = runGoldenCase(c);
    expect(got.map((loss) => [loss.meanCents, loss.var95Cents, loss.cvar95Cents])).toEqual(c.expected);
    expect(matches).toBe(true);
  });

  it.each(goldenYears)("plays the same claim events as the native build for seed $seed", (c) => {
    expect(c.expected.length).toBeGreaterThan(0);
    expect(runGoldenYears(c)).toEqual(c.expected);
  });

  it("is repeatable for the same seed and differs for another", () => {
    const perils = [{ claimsPerYear: 0.3, meanClaimCents: 180_000, shape: 0.8 }];
    expect(simulateMenu(5n, perils, [50_000], 2_000)).toEqual(simulateMenu(5n, perils, [50_000], 2_000));
    expect(simulateMenu(5n, perils, [50_000], 2_000)).not.toEqual(simulateMenu(6n, perils, [50_000], 2_000));
  });

  it("answers once per deductible, also for an empty menu or no perils", () => {
    const perils = [{ claimsPerYear: 0.3, meanClaimCents: 180_000, shape: 0.8 }];
    expect(simulateMenu(5n, perils, [], 500)).toEqual([]);
    expect(simulateMenu(5n, [], [0, 15_000], 500)).toEqual([
      { meanCents: 0, var95Cents: 0, cvar95Cents: 0 },
      { meanCents: 0, var95Cents: 0, cvar95Cents: 0 },
    ]);
  });
});
