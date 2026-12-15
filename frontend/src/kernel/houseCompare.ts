/**
 * What a better tariff buys, room by room, in what it pays. A tariff "dominates" another
 * when it pays at least as much in every place the household owns and more in one; the
 * default comparison is the cheapest such tariff. The verdicts themselves come from the
 * server; this only compares them. Rooms not owned are left out of every comparison.
 */
import { type Painted, PLACES, type PlaceId } from "./house";

export type TariffCover = { id: string; grossCents: number; places: Record<PlaceId, Painted> };
/**
 * improved/worsened: the payout rises/falls, or at equal payout the score does; full: of the improved places, those where the
 * rival's outcome is covered; gapClosed: the improved place with the largest payout gain;
 * sameForLess: equal payout and score in every owned place and the rival is cheaper.
 */
export type CoverDiff = {
  improved: PlaceId[];
  full: PlaceId[];
  worsened: PlaceId[];
  deltaCents: number;
  gapClosed: { place: PlaceId; amountCents: number } | null;
  sameForLess: boolean;
};

/** Paid as claimed 2, paid with a limit or a possible cut 1, anything else 0. Tones only. */
export function score(outcome: string | null): 0 | 1 | 2 {
  if (outcome === "COVERED") {
    return 2;
  }
  return outcome === "LIMITED" || outcome === "REDUCTION_POSSIBLE" ? 1 : 0;
}

const paid = (t: TariffCover, place: PlaceId) => t.places[place].payoutCents ?? 0;

/**
 * How much better `a` is than `b` in one place: by payout cents first; at equal payout by
 * score, so a possible cut ("Kürzung möglich") is never the same as full payment.
 */
const better = (a: TariffCover, b: TariffCover, place: PlaceId): number =>
  paid(a, place) - paid(b, place) || score(a.places[place].outcome) - score(b.places[place].outcome);

const ownedIds = (owned: ReadonlySet<PlaceId>) => PLACES.map((p) => p.id).filter((id) => owned.has(id));
const total = (t: TariffCover, owned: ReadonlySet<PlaceId>) =>
  ownedIds(owned).reduce((sum, id) => sum + paid(t, id), 0);

export function dominates(a: TariffCover, b: TariffCover, owned: ReadonlySet<PlaceId>): boolean {
  let gained = false;
  for (const id of ownedIds(owned)) {
    const gain = better(a, b, id);
    if (gain < 0) {
      return false;
    }
    gained ||= gain > 0;
  }
  return gained;
}

export function defaultRival(
  base: string,
  tariffs: readonly TariffCover[],
  owned: ReadonlySet<PlaceId>,
): string | null {
  const shown = tariffs.find((t) => t.id === base);
  if (shown === undefined) {
    return null;
  }
  const better = tariffs
    .filter((t) => t.id !== base && dominates(t, shown, owned))
    .sort(
      (x, y) =>
        x.grossCents - y.grossCents || total(y, owned) - total(x, owned) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0),
    );
  return better[0]?.id ?? null;
}

export function diff(base: TariffCover, rival: TariffCover, owned: ReadonlySet<PlaceId>): CoverDiff {
  const mine = ownedIds(owned);
  const improved = mine.filter((id) => better(rival, base, id) > 0);
  const worsened = mine.filter((id) => better(rival, base, id) < 0);
  // The largest positive payout gain wins; a place improved only by score (equal cents) is
  // named, with 0, only when no place has a positive gap.
  const gaps = improved.map((place) => ({ place, amountCents: paid(rival, place) - paid(base, place) }));
  const positive = gaps.filter((g) => g.amountCents > 0).sort((x, y) => y.amountCents - x.amountCents);
  const gapClosed: CoverDiff["gapClosed"] = positive[0] ?? gaps[0] ?? null;
  const deltaCents = rival.grossCents - base.grossCents;
  return {
    improved,
    full: improved.filter((id) => rival.places[id].outcome === "COVERED"),
    worsened,
    deltaCents,
    gapClosed,
    sameForLess: improved.length === 0 && worsened.length === 0 && deltaCents < 0,
  };
}

/**
 * Whether the compared tariff is worth showing in the house: it lights a room up, pays the
 * same for less, or darkens a room (a worse rival is shown, never hidden behind its line).
 */
export function canShowRival(d: CoverDiff | null): boolean {
  return d !== null && (d.improved.length > 0 || d.sameForLess || d.worsened.length > 0);
}

/** The cheapest tariff that pays the same as `base` for what is owned, for less. */
export function cheaperEqual(
  base: string,
  tariffs: readonly TariffCover[],
  owned: ReadonlySet<PlaceId>,
): string | null {
  const shown = tariffs.find((t) => t.id === base);
  if (shown === undefined) {
    return null;
  }
  const same = tariffs
    .filter((t) => t.id !== base && diff(shown, t, owned).sameForLess)
    .sort((x, y) => x.grossCents - y.grossCents || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return same[0]?.id ?? null;
}
