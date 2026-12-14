/**
 * What a better tariff buys, room by room. A tariff "dominates" another when it pays at
 * least as well in every place and better in one; the default comparison is the cheapest
 * such tariff. The verdicts themselves come from the server; this only compares them.
 */
import { type Painted, PLACES, type PlaceId } from "./house";

export type TariffCover = { id: string; grossCents: number; places: Record<PlaceId, Painted> };
/** improved: score rises; full: of those, the rival pays in full (score 2). */
export type CoverDiff = { improved: PlaceId[]; full: PlaceId[]; worsened: PlaceId[]; deltaCents: number };

/** Paid as claimed 2, paid with a limit or a possible cut 1, anything else 0. */
export function score(outcome: string | null): 0 | 1 | 2 {
  if (outcome === "COVERED") {
    return 2;
  }
  return outcome === "LIMITED" || outcome === "REDUCTION_POSSIBLE" ? 1 : 0;
}

const at = (t: TariffCover, place: PlaceId) => score(t.places[place].outcome);
const total = (t: TariffCover) => PLACES.reduce((sum, { id }) => sum + at(t, id), 0);

export function dominates(a: TariffCover, b: TariffCover): boolean {
  let better = false;
  for (const { id } of PLACES) {
    if (at(a, id) < at(b, id)) {
      return false;
    }
    better ||= at(a, id) > at(b, id);
  }
  return better;
}

export function defaultRival(base: string, tariffs: readonly TariffCover[]): string | null {
  const shown = tariffs.find((t) => t.id === base);
  if (shown === undefined) {
    return null;
  }
  const better = tariffs
    .filter((t) => t.id !== base && dominates(t, shown))
    .sort((x, y) => x.grossCents - y.grossCents || total(y) - total(x) || (x.id < y.id ? -1 : 1));
  return better[0]?.id ?? null;
}

export function diff(base: TariffCover, rival: TariffCover): CoverDiff {
  return {
    improved: PLACES.filter(({ id }) => at(rival, id) > at(base, id)).map(({ id }) => id),
    full: PLACES.filter(({ id }) => at(rival, id) > at(base, id) && at(rival, id) === 2).map(({ id }) => id),
    worsened: PLACES.filter(({ id }) => at(rival, id) < at(base, id)).map(({ id }) => id),
    deltaCents: rival.grossCents - base.grossCents,
  };
}
