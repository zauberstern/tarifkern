import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { goldenCases, runGoldenCase } from "../src/kernel/golden";
import { loadKernelFromBytes, simulate } from "../src/kernel/kernel";

beforeAll(() => {
  loadKernelFromBytes(readFileSync(new URL("../../rust-kernel/pkg/tarifkern_core_bg.wasm", import.meta.url)));
});

describe("simulation kernel (wasm32)", () => {
  it("has golden cases to check", () => {
    expect(goldenCases.length).toBeGreaterThanOrEqual(3);
  });

  it.each(goldenCases)("matches the native golden value for seed $seed, deductible $deductibleCents", (c) => {
    const { got, matches } = runGoldenCase(c);
    expect([got.meanCents, got.var95Cents, got.cvar95Cents]).toEqual(c.expected);
    expect(matches).toBe(true);
  });

  it("is repeatable for the same seed and differs for another", () => {
    const household = { claimsPerYear: 0.3, meanClaimCents: 180_000, deductibleCents: 50_000 };
    expect(simulate(5n, household, 2_000)).toEqual(simulate(5n, household, 2_000));
    expect(simulate(5n, household, 2_000)).not.toEqual(simulate(6n, household, 2_000));
  });
});
