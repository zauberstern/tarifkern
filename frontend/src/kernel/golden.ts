import golden from "../../../rust-kernel/golden.json";
import { type RetainedLoss, simulate } from "./kernel";

export type GoldenCase = (typeof golden.cases)[number];
export const goldenCases: readonly GoldenCase[] = golden.cases;

export function runGoldenCase(c: GoldenCase): { got: RetainedLoss; matches: boolean } {
  const got = simulate(
    BigInt(c.seed),
    { claimsPerYear: c.claimsPerYear, meanClaimCents: c.meanClaimCents, deductibleCents: c.deductibleCents },
    c.paths,
  );
  const [mean, var95, cvar95] = c.expected;
  return {
    got,
    matches: got.meanCents === mean && got.var95Cents === var95 && got.cvar95Cents === cvar95,
  };
}
