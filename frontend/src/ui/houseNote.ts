import { t } from "../i18n";
import { formatEuros } from "./format";
import { PERIL_SHORT, PLACE_DAMAGE } from "./text";

/** Structurally the kernel's Stake; ui does not import the kernel. */
type NoteStake = {
  amountCents: number;
  payoutCents: number | null;
  deductibleCents: number;
  kind: "paid" | "partial" | "cut" | "none" | "open";
};

/**
 * Places whose example claim reads wrong under its peril's short name: a laptop snatched in
 * a café is insured as theft away from home, not as a break-in.
 */
const PLACE_HEAD: Readonly<Record<string, string>> = { cafe: t("Laptop") };

/** The note's lines for a place: its own name for the claim where the peril's would mislead. */
export function placeNoteLines(place: string, peril: string, s: NoteStake): string[] {
  return noteLines(peril, s, PLACE_HEAD[place]);
}

/** The line written at the thing at risk: what it is worth and what the shown tariff pays. */
export function noteLines(peril: string, s: NoteStake, name?: string): string[] {
  const head = `${name ?? PERIL_SHORT[peril] ?? peril} ${formatEuros(s.amountCents)}`;
  const pays = formatEuros(s.payoutCents ?? 0);
  // What the shown tariff pays, and the deductible it was taken off, when there is one.
  const paysAfter =
    s.deductibleCents > 0
      ? t("{head} · zahlt {pays} nach {deductible} Selbstbeteiligung", {
          head,
          pays,
          deductible: formatEuros(s.deductibleCents),
        })
      : t("{head} · zahlt {pays}", { head, pays });
  switch (s.kind) {
    case "paid":
    case "partial":
      return [paysAfter];
    case "cut":
      return [
        t("{head} · zahlt bis {max}, Kürzung möglich", { head, max: formatEuros(s.payoutCents ?? s.amountCents) }),
      ];
    case "none":
      return [t("{head} · zahlt {pays}", { head, pays: formatEuros(0) })];
    case "open":
      return [t("{head} · nicht entschieden", { head })];
  }
}

/** "+31 €", "−31 €", "0 €": the whole tariff difference, never split per room. */
const signed = (cents: number) => (cents > 0 ? `+${formatEuros(cents)}` : formatEuros(cents));

/**
 * The second line of a note in compare mode: what the other tariff pays for the same claim,
 * and what it costs more (or less) a year; `deltaCents` null leaves the price out (at rest the
 * compare line says it). A possible cut is never shown as full payment.
 */
export function otherNoteLine(name: string, payoutCents: number, cut: boolean, deltaCents: number | null): string {
  const pays = cut
    ? t("{name}: zahlt bis {amount}", { name, amount: formatEuros(payoutCents) })
    : t("{name}: zahlt {amount}", { name, amount: formatEuros(payoutCents) });
  return deltaCents === null ? pays : t("{pays} · {delta} im Jahr", { pays, delta: signed(deltaCents) });
}

/** Structurally the kernel's CoverDiff, as far as the caption reads it. */
type CaptionDiff = { deltaCents: number; gapClosed: { place: string; amountCents: number } | null };

/**
 * One sentence below the scene: ten years of the price difference against the largest gap
 * the compared tariff closes. null when nothing is closed, nothing is compared, or both
 * cost the same (the compare line says that already).
 */
export function captionText(diff: CaptionDiff | null | "off", rival: string): string | null {
  if (diff === null || diff === "off" || diff.gapClosed === null || diff.deltaCents === 0) {
    return null;
  }
  const { place, amountCents } = diff.gapClosed;
  if (diff.deltaCents > 0 && amountCents <= 0) {
    // Better by score alone (a possible cut waived at the same figure): no gap in euros to weigh.
    return null;
  }
  return diff.deltaCents > 0
    ? t("Zehn Jahre Aufpreis ({extra}) gegen einen {damage} ({amount}).", {
        extra: formatEuros(10 * diff.deltaCents),
        // In German the article is in the sentence ("einen"); in English it is part of the noun phrase.
        damage: PLACE_DAMAGE[place] ?? t("Schaden"),
        amount: formatEuros(amountCents),
      })
    : t("{rival} spart in zehn Jahren {amount}.", { rival, amount: formatEuros(-10 * diff.deltaCents) });
}
