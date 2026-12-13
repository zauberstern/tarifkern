import type { Peril, RetainedLoss } from "./kernel";
import { stressed } from "./lossModel";

export type MenuPrice = { deductibleCents: number; grossCents: number };

export type ValuedOption = MenuPrice & {
  /** Average yearly amount the household pays itself, central scenario. */
  expectedCents: number;
  /** Mean of the worst 5 % of years (CVaR 95) in the stressed scenario. */
  badYearCents: number;
};

export type Simulate = (perils: readonly Peril[], deductiblesCents: readonly number[]) => RetainedLoss[];

/** Values every option on the same simulated years, once as assumed and once stressed. */
export function valueMenu(simulate: Simulate, perils: readonly Peril[], menu: readonly MenuPrice[]): ValuedOption[] {
  const deductibles = menu.map((option) => option.deductibleCents);
  const central = simulate(perils, deductibles);
  const adverse = simulate(stressed(perils), deductibles);
  return menu.map((option, i) => ({
    ...option,
    expectedCents: central[i]?.meanCents ?? 0,
    badYearCents: adverse[i]?.cvar95Cents ?? 0,
  }));
}

/**
 * Premium plus what the household pays itself. `cautionPercent` 0 counts
 * the average year (someone with reserves), 100 counts the bad year
 * (someone a claim would hit hard); in between, a weighted mix.
 */
export function totalCostCents(option: ValuedOption, cautionPercent: number): number {
  const caution = Math.min(100, Math.max(0, cautionPercent));
  return option.grossCents + Math.round(((100 - caution) * option.expectedCents + caution * option.badYearCents) / 100);
}

/** The option with the lowest total; on a tie, the lower deductible. */
export function recommend(options: readonly ValuedOption[], cautionPercent: number): ValuedOption | null {
  let best: ValuedOption | null = null;
  for (const option of options) {
    if (best === null) {
      best = option;
      continue;
    }
    const difference = totalCostCents(option, cautionPercent) - totalCostCents(best, cautionPercent);
    if (difference < 0 || (difference === 0 && option.deductibleCents < best.deductibleCents)) {
      best = option;
    }
  }
  return best;
}

/**
 * Full claim-free years until the premium saved by the higher deductible
 * equals the extra amount one claim would cost. `null` if it saves nothing.
 */
export function breakEvenYears(lower: MenuPrice, higher: MenuPrice): number | null {
  const saving = lower.grossCents - higher.grossCents;
  return saving > 0 ? Math.ceil((higher.deductibleCents - lower.deductibleCents) / saving) : null;
}
