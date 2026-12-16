import { t } from "../i18n";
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
  const span = years === 1 ? t("1 Jahr") : t("{years} Jahre", { years });
  if (b === null) {
    return t("Über {span}: {premiums} Beiträge, {insurer} von der Versicherung, {household} selbst getragen.", {
      span,
      premiums: formatEuros(a.col.premiumsCents),
      insurer: formatEuros(a.col.insurerCents),
      household: formatEuros(a.col.householdCents),
    });
  }
  const diff = outlay(a.col) - outlay(b.col);
  // A gap that rounds to "0 €" is no gap.
  if (formatEuros(Math.abs(diff)) === formatEuros(0)) {
    return t("Über {span} stand der Haushalt mit beiden gleich da.", { span });
  }
  const better = diff > 0 ? b : a;
  return t("Über {span} stand der Haushalt mit {label} um {amount} besser da.", {
    span,
    label: better.label,
    amount: formatEuros(Math.abs(diff)),
  });
}
