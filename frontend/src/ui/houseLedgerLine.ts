import { formatEuros } from "./format";

/** The money of a run for one tariff (structural: ui does not import the kernel). */
export type LedgerCol = { premiumsCents: number; insurerCents: number; householdCents: number; unsureCents: number };
type Side = { label: string; col: LedgerCol };

/** Premiums plus what the household carried itself: lower is better. */
const outlay = (c: LedgerCol) => c.premiumsCents + c.householdCents;

/** Nothing to say before the first year; "Jahr" for one. */
export function ledgerLine(a: Side, b: Side | null, years: number): string {
  if (years <= 0) {
    return "";
  }
  const span = `${years} ${years === 1 ? "Jahr" : "Jahre"}`;
  if (b === null) {
    return `Über ${span}: ${formatEuros(a.col.premiumsCents)} Beiträge, ${formatEuros(a.col.insurerCents)} von der Versicherung, ${formatEuros(a.col.householdCents)} selbst getragen.`;
  }
  const diff = outlay(a.col) - outlay(b.col);
  // A gap that rounds to "0 €" is no gap.
  if (formatEuros(Math.abs(diff)) === formatEuros(0)) {
    return `Über ${span} stand der Haushalt mit beiden gleich da.`;
  }
  const better = diff > 0 ? b : a;
  return `Über ${span} stand der Haushalt mit ${better.label} um ${formatEuros(Math.abs(diff))} besser da.`;
}
