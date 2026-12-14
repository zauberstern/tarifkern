import { formatEuros } from "./format";
import { PERIL_SHORT } from "./text";

/** Structurally the kernel's Stake; ui does not import the kernel. */
export type NoteStake = {
  amountCents: number;
  payoutCents: number | null;
  deductibleCents: number;
  kind: "paid" | "partial" | "cut" | "none" | "open";
};

/** The line written at the thing at risk: what it is worth and what the shown tariff pays. */
export function noteLines(peril: string, s: NoteStake): string[] {
  const head = `${PERIL_SHORT[peril] ?? peril} ${formatEuros(s.amountCents)}`;
  const pays = formatEuros(s.payoutCents ?? 0);
  switch (s.kind) {
    case "paid":
      return [
        s.deductibleCents > 0
          ? `${head} · zahlt ${pays} nach ${formatEuros(s.deductibleCents)} Selbstbeteiligung`
          : `${head} · zahlt ${pays}`,
      ];
    case "partial":
      return [`${head} · zahlt ${pays}`];
    case "cut":
      return [`${head} · zahlt bis ${formatEuros(s.payoutCents ?? s.amountCents)}, Kürzung möglich`];
    case "none":
      return [`${head} · zahlt ${formatEuros(0)}`];
    case "open":
      return [`${head} · nicht entschieden`];
  }
}
