import golden from "../../../rust-kernel/golden.json";
import { type RetainedLoss, simulateMenu, simulateYears } from "./kernel";

export type GoldenCase = {
  seed: number;
  perils: number[][];
  deductibles: number[];
  paths: number;
  expected: number[][];
};
export const goldenCases: readonly GoldenCase[] = golden.cases;

/** Runs a case in this build and says whether every figure equals the native one. */
export function runGoldenCase(c: GoldenCase): { got: RetainedLoss[]; matches: boolean } {
  const got = simulateMenu(
    BigInt(c.seed),
    c.perils.map(([claimsPerYear = 0, meanClaimCents = 0, shape = 0]) => ({ claimsPerYear, meanClaimCents, shape })),
    c.deductibles,
    c.paths,
  );
  const matches =
    got.length === c.expected.length &&
    got.every((loss, i) => {
      const [mean, var95, cvar95] = c.expected[i] ?? [];
      return loss.meanCents === mean && loss.var95Cents === var95 && loss.cvar95Cents === cvar95;
    });
  return { got, matches };
}

export type GoldenYears = { seed: number; perils: number[][]; years: number; expected: number[][] };
export const goldenYears: readonly GoldenYears[] = golden.years;

/** The claim events of a golden case in this build, as `[year, day, peril, cents]` rows. */
export function runGoldenYears(c: GoldenYears): number[][] {
  return simulateYears(
    BigInt(c.seed),
    c.perils.map(([claimsPerYear = 0, meanClaimCents = 0, shape = 0]) => ({ claimsPerYear, meanClaimCents, shape })),
    c.years,
  ).map((e) => [e.year, e.day, e.peril, e.claimCents]);
}
