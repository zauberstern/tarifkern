import type { PlaceId } from "./house";
import { PERIL_PLACE } from "./houseYears";
import type { ClaimEvent } from "./kernel";

/** What ten simulated years cost one tariff, in cents. */
export type LedgerColumn = {
  premiumsCents: number;
  insurerCents: number;
  householdCents: number;
  /** The insurer's share of events whose outcome is a possible reduction or undetermined. */
  unsureCents: number;
};

const UNSURE = new Set(["REDUCTION_POSSIBLE", "UNDETERMINED"]);

/**
 * The money of the first `upToYear` years under one tariff: premiums, what the insurer paid
 * per the verdicts, what the household carried. Events in a room the household does not
 * have are left out after the run was simulated, so the seed's events never change.
 * An event with no verdict is carried by the household.
 */
export function ledger(
  events: readonly ClaimEvent[],
  perils: readonly { code: string }[],
  verdicts: Readonly<Partial<Record<string, { outcome: string; payoutCents: number }>>>,
  grossCents: number,
  upToYear: number,
  owned: ReadonlySet<PlaceId>,
): LedgerColumn {
  const col: LedgerColumn = {
    premiumsCents: grossCents * Math.max(0, upToYear),
    insurerCents: 0,
    householdCents: 0,
    unsureCents: 0,
  };
  events.forEach((event, i) => {
    const place = PERIL_PLACE[perils[event.peril]?.code ?? ""];
    if (event.year >= upToYear || (place !== undefined && !owned.has(place))) {
      return;
    }
    const verdict = verdicts[`e${i}`];
    const insurer = verdict === undefined ? 0 : Math.max(0, Math.min(verdict.payoutCents, event.claimCents));
    col.insurerCents += insurer;
    col.householdCents += event.claimCents - insurer;
    if (verdict !== undefined && UNSURE.has(verdict.outcome)) {
      col.unsureCents += insurer;
    }
  });
  return col;
}
