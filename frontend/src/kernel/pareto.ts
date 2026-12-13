/**
 * Mirror of backend/src/Domain/Advisory/ParetoSkylineRanker.php (ADR 0011).
 * Objectives are "lower is better": price, −coverage, traps, deductible.
 */
export const OBJECTIVES = ["price", "coverage", "traps", "deductible"] as const;
export type Objective = (typeof OBJECTIVES)[number];
export type Vector = readonly [number, number, number, number];
export type Entry = { readonly id: string; readonly v: Vector };
export type Dominance = { readonly tariffId: string; readonly by: string; readonly betterOn: Objective[] };
export type Skyline = { readonly frontier: string[]; readonly dominated: Dominance[] };

/** Byte order for ASCII ids, like PHP's strcmp. */
const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function betterOn(a: Vector, b: Vector): Objective[] | null {
  const better: Objective[] = [];
  for (const [i, name] of OBJECTIVES.entries()) {
    const x = a[i] as number;
    const y = b[i] as number;
    if (x > y) {
      return null;
    }
    if (x < y) {
      better.push(name);
    }
  }
  return better;
}

function firstDominator(entry: Entry, candidates: readonly Entry[]): Dominance | null {
  for (const other of candidates) {
    const better = betterOn(other.v, entry.v);
    if (better !== null && (better.length > 0 || compareIds(other.id, entry.id) < 0)) {
      return { tariffId: entry.id, by: other.id, betterOn: better };
    }
  }
  return null;
}

export function rankVectors(entries: readonly Entry[]): Skyline {
  const sorted = [...entries].sort((a, b) => compareIds(a.id, b.id));
  const frontier = sorted.filter((entry) => firstDominator(entry, sorted) === null);
  const dominated: Dominance[] = [];
  for (const entry of sorted) {
    const loss = firstDominator(entry, frontier);
    if (loss !== null) {
      dominated.push(loss);
    }
  }
  return { frontier: frontier.map((entry) => entry.id), dominated };
}
