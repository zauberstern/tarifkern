import type { HouseClaim, Painted } from "./house";

export type StakeKind = "paid" | "partial" | "cut" | "none" | "open";

/** What one room has at stake on its example claim, and what the tariff pays of it. */
export type Stake = {
  amountCents: number;
  payoutCents: number | null;
  deductibleCents: number;
  kind: StakeKind;
};

/** Household contents are valued at 650 euros per square metre of living area. */
export const HOUSEHOLD_VALUE_PER_SQM_CENTS = 65_000;

export function householdValueCents(areaSqm: number): number {
  return areaSqm * HOUSEHOLD_VALUE_PER_SQM_CENTS;
}

/** The most a covered claim can pay once the deductible is taken off. */
function bound(amountCents: number, deductibleCents: number): number {
  return Math.max(amountCents - deductibleCents, 0);
}

export function stake(claim: HouseClaim, painted: Painted, deductibleCents: number): Stake {
  const { amountCents } = claim;
  const { outcome, payoutCents } = painted;
  const base = { amountCents, payoutCents, deductibleCents };
  switch (outcome) {
    case "COVERED":
      return {
        ...base,
        kind: payoutCents !== null && payoutCents >= bound(amountCents, deductibleCents) ? "paid" : "partial",
      };
    case "LIMITED":
      return { ...base, kind: "partial" };
    case "REDUCTION_POSSIBLE":
      return { ...base, kind: "cut" };
    case "NOT_COVERED":
      return { ...base, kind: "none" };
    default:
      return { ...base, kind: "open" };
  }
}

/** How brightly a room is lit, 0..1: how far the tariff pays what the claim could get. */
export function lightLevel(s: Stake): number {
  switch (s.kind) {
    case "paid":
      return 1;
    case "partial": {
      const ratio = (s.payoutCents ?? 0) / Math.max(s.amountCents - s.deductibleCents, 1);
      return Math.min(Math.max(ratio, 0), 1);
    }
    case "cut":
      return 0.6;
    default:
      return 0;
  }
}

/**
 * The level the scene is lit to. A possible cut is lit as far as its ceiling reaches (in
 * full unless the sum is too low): the "wait" look itself stands for the cut, so it is not
 * dimmed twice. Everything else follows `lightLevel`.
 */
export function sceneLevel(s: Stake): number {
  if (s.kind !== "cut") {
    return lightLevel(s);
  }
  if (s.payoutCents === null) {
    return 1;
  }
  return lightLevel({
    ...s,
    kind: (s.payoutCents ?? 0) >= bound(s.amountCents, s.deductibleCents) ? "paid" : "partial",
  });
}
