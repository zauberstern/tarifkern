import { formatEuros } from "./format";

/** The money of a run for one tariff (structural: ui does not import the kernel). */
export type LedgerCol = { premiumsCents: number; insurerCents: number; householdCents: number; unsureCents: number };
type Side = { label: string; col: LedgerCol };

/** Premiums plus what the household carried itself: lower is better. */
const outlay = (c: LedgerCol) => c.premiumsCents + c.householdCents;

export function ledgerLine(a: Side, b: Side | null, years: number): string {
  if (b === null) {
    return `Über ${years} Jahre: ${formatEuros(a.col.premiumsCents)} Beiträge, ${formatEuros(a.col.insurerCents)} von der Versicherung, ${formatEuros(a.col.householdCents)} selbst getragen.`;
  }
  const diff = outlay(a.col) - outlay(b.col);
  if (diff === 0) {
    return `Über ${years} Jahre stand der Haushalt mit beiden gleich da.`;
  }
  const better = diff > 0 ? b : a;
  return `Über ${years} Jahre stand der Haushalt mit ${better.label} um ${formatEuros(Math.abs(diff))} besser da.`;
}
