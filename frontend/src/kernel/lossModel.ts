import type { Peril } from "./kernel";

/**
 * The loss model behind the deductible advice. Every number here is an
 * ASSUMPTION unless marked as data: there is no public German claims data
 * per household to calibrate against. docs/assumptions.md gives the
 * reasoning; the page /annahmen shows this table to the customer.
 */
export type ModelPeril = Peril & { code: string };

export type HouseholdFacts = {
  sumInsuredCents: number;
  /** DWD KOSTRA-2020 rank of the postal code, 1 (driest quarter) to 4. */
  rainClass: number;
  /** BKA PKS: reported domestic burglaries per 100,000 inhabitants and year in the district. */
  burglariesPer100k: number;
  elementarCovered: boolean;
  features: readonly string[];
};

/** Assumption: the average household has two persons, which turns a rate per inhabitant into one per household. */
export const PERSONS_PER_HOUSEHOLD = 2;

/** Perils whose claim grows with the household's belongings: yearly rate, mean claim as a share of the sum insured, Gamma shape. */
export const SCALED = {
  burglary: { sharePermille: 100, shape: 0.7 },
  water: { claimsPerYear: 0.03, sharePermille: 60, shape: 0.8 },
  fire: { claimsPerYear: 0.004, sharePermille: 200, shape: 0.4 },
  storm: { claimsPerYear: 0.008, sharePermille: 30, shape: 1 },
  natural_hazard: { claimsPerYearByRainClass: [0.002, 0.004, 0.008, 0.015], sharePermille: 150, shape: 0.5 },
} as const;

/** Small, frequent claims of a fixed typical size; counted only where the tariff covers them. */
export const FLAT = {
  glass: { feature: "glasbruch", claimsPerYear: 0.03, meanClaimCents: 45_000, shape: 2 },
  bicycle: { feature: "fahrraddiebstahl", claimsPerYear: 0.03, meanClaimCents: 70_000, shape: 2 },
} as const;

/** Simulated years per scenario, and the fixed seed that makes every device give the same answer. */
export const PATHS = 20_000;
export const SEED = 20_261_213n;

/** The bad year is taken from a scenario with frequency and mean claim both raised by this much. */
export const STRESS_PERCENT = 25;

export function hausratPerils(facts: HouseholdFacts): ModelPeril[] {
  const share = (permille: number): number => (facts.sumInsuredCents * permille) / 1000;
  const rainIndex = Math.min(4, Math.max(1, Math.round(facts.rainClass))) - 1;

  const perils: ModelPeril[] = [
    {
      code: "burglary",
      claimsPerYear: (facts.burglariesPer100k / 100_000) * PERSONS_PER_HOUSEHOLD,
      meanClaimCents: share(SCALED.burglary.sharePermille),
      shape: SCALED.burglary.shape,
    },
    {
      code: "water",
      claimsPerYear: SCALED.water.claimsPerYear,
      meanClaimCents: share(SCALED.water.sharePermille),
      shape: SCALED.water.shape,
    },
    {
      code: "fire",
      claimsPerYear: SCALED.fire.claimsPerYear,
      meanClaimCents: share(SCALED.fire.sharePermille),
      shape: SCALED.fire.shape,
    },
    {
      code: "storm",
      claimsPerYear: SCALED.storm.claimsPerYear,
      meanClaimCents: share(SCALED.storm.sharePermille),
      shape: SCALED.storm.shape,
    },
  ];
  if (facts.elementarCovered) {
    perils.push({
      code: "natural_hazard",
      claimsPerYear: SCALED.natural_hazard.claimsPerYearByRainClass[rainIndex] ?? 0,
      meanClaimCents: share(SCALED.natural_hazard.sharePermille),
      shape: SCALED.natural_hazard.shape,
    });
  }
  for (const [code, flat] of Object.entries(FLAT)) {
    if (facts.features.includes(flat.feature)) {
      perils.push({ code, claimsPerYear: flat.claimsPerYear, meanClaimCents: flat.meanClaimCents, shape: flat.shape });
    }
  }
  return perils.filter((p) => p.claimsPerYear > 0 && p.meanClaimCents > 0);
}

/**
 * The worst corner of the box "frequency and mean claim each within
 * ±STRESS_PERCENT": retained loss rises with both, so no other point of the
 * box is worse.
 */
export function stressed<T extends Peril>(perils: readonly T[]): T[] {
  const factor = 1 + STRESS_PERCENT / 100;
  return perils.map((p) => ({
    ...p,
    claimsPerYear: p.claimsPerYear * factor,
    meanClaimCents: p.meanClaimCents * factor,
  }));
}
