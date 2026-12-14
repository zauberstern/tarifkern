import type { HouseClaim, PlaceId } from "./house";
import type { ClaimEvent } from "./kernel";
import { FLAT, type HouseholdFacts, hausratPerils, type ModelPeril } from "./lossModel";

/**
 * "Zehn Jahre": simulated claim events played back on the house.
 * The events come from the WASM kernel with a stated seed; what the insurer pays for
 * each of them comes from the tariff's rules on the server. Nothing is decided here.
 */

export const YEARS = 10;
/** The batch endpoint answers at most this many claims per call; a longer run is asked in chunks. */
export const BATCH_SIZE = 7;

/** Where in the house each cause of loss happens. */
export const PERIL_PLACE: Readonly<Record<string, PlaceId>> = {
  burglary: "terrasse",
  water: "bad",
  fire: "kueche",
  storm: "dach",
  natural_hazard: "keller",
  glass: "terrasse",
  bicycle: "flur",
};

const CLAIM: Readonly<Record<string, Omit<HouseClaim, "amountCents">>> = {
  burglary: { peril: "einbruchdiebstahl" },
  water: { peril: "leitungswasser" },
  fire: { peril: "brand" },
  storm: { peril: "sturm_hagel" },
  natural_hazard: { peril: "elementar" },
  glass: { peril: "glasbruch" },
  bicycle: { peril: "fahrraddiebstahl", itemClass: "fahrrad" },
};

/**
 * Every cause of loss the model knows, whether the tariff covers it or not: a flooded
 * cellar happens either way, and the tariff's rules then say who pays.
 */
export function houseYearPerils(facts: Omit<HouseholdFacts, "elementarCovered" | "features">): ModelPeril[] {
  return hausratPerils({
    ...facts,
    elementarCovered: true,
    features: Object.values(FLAT).map((f) => f.feature),
  });
}

/** One described claim per event (`e0` … `eN`), in the order they happen. */
export function eventClaims(events: readonly ClaimEvent[], perils: readonly ModelPeril[]): Record<string, HouseClaim> {
  const claims: Record<string, HouseClaim> = {};
  events.forEach((event, i) => {
    const code = perils[event.peril]?.code;
    const kind = code === undefined ? undefined : CLAIM[code];
    if (kind !== undefined) {
      claims[`e${i}`] = { ...kind, amountCents: event.claimCents };
    }
  });
  return claims;
}

/** Cuts entries into groups of at most `size`, each group an object, for the batch endpoint. */
export function chunk<T>(entries: readonly [string, T][], size = BATCH_SIZE): Record<string, T>[] {
  const groups: Record<string, T>[] = [];
  for (let i = 0; i < entries.length; i += size) {
    groups.push(Object.fromEntries(entries.slice(i, i + size)));
  }
  return groups;
}

export type SettledEvent = ClaimEvent & { householdCents: number; insurerCents: number; outcome: string | null };

/** Splits each event by the verdict for it; with no verdict, the household carries it. */
export function settle(
  events: readonly ClaimEvent[],
  verdicts: Readonly<Partial<Record<string, { outcome: string; payoutCents: number }>>>,
): SettledEvent[] {
  return events.map((event, i) => {
    const verdict = verdicts[`e${i}`];
    const insurerCents = verdict === undefined ? 0 : Math.max(0, Math.min(verdict.payoutCents, event.claimCents));
    return {
      ...event,
      insurerCents,
      householdCents: event.claimCents - insurerCents,
      outcome: verdict?.outcome ?? null,
    };
  });
}

export function totals(settled: readonly SettledEvent[]): {
  claimCents: number;
  householdCents: number;
  insurerCents: number;
} {
  return settled.reduce(
    (sum, e) => ({
      claimCents: sum.claimCents + e.claimCents,
      householdCents: sum.householdCents + e.householdCents,
      insurerCents: sum.insurerCents + e.insurerCents,
    }),
    { claimCents: 0, householdCents: 0, insurerCents: 0 },
  );
}

/** A seed from the address bar: a plain whole number the browser can hold exactly. */
export function parseSeed(text: string | null): bigint | null {
  if (text === null || !/^[0-9]{1,16}$/.test(text)) {
    return null;
  }
  const seed = BigInt(text);
  return seed <= BigInt(Number.MAX_SAFE_INTEGER) ? seed : null;
}

/**
 * What the household carries in each simulated year: the deductible (at most the claim)
 * for a covered claim, the whole claim for one the tariff does not cover. Limits and
 * cuts are not modelled here; the rooms show those, per claim, from the rules.
 */
export function retainedPerYear(
  events: readonly ClaimEvent[],
  perils: readonly { code: string }[],
  years: number,
  covered: (code: string) => boolean,
  deductibleCents: number,
): number[] {
  const kept = new Array<number>(Math.max(0, years)).fill(0);
  for (const event of events) {
    const code = perils[event.peril]?.code;
    if (code === undefined || event.year >= kept.length) {
      continue;
    }
    const own = covered(code) ? Math.min(event.claimCents, Math.max(0, deductibleCents)) : event.claimCents;
    kept[event.year] = (kept[event.year] ?? 0) + own;
  }
  return kept;
}

/** Mean, and the mean of the worst 5 % of years, rounded to whole cents. */
export function summarise(years: readonly number[]): { meanCents: number; worst5Cents: number } {
  if (years.length === 0) {
    return { meanCents: 0, worst5Cents: 0 };
  }
  const sorted = [...years].sort((a, b) => a - b);
  const tail = sorted.slice(Math.min(sorted.length - 1, Math.floor((sorted.length * 95) / 100)));
  const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  return { meanCents: Math.round(mean(sorted)), worst5Cents: Math.round(mean(tail)) };
}
