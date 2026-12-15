import { fieldInput } from "./Shell";

/** What changes from the tariff shown first to the one compared with it (see kernel/houseCompare). */
export type CompareDiff = {
  improved: readonly string[];
  /** Of the improved places, those the compared tariff pays in full. */
  full: readonly string[];
  worsened: readonly string[];
  deltaCents: number;
  /** The improved place with the largest payout gain, and that gain. */
  gapClosed: { place: string; amountCents: number } | null;
  /** The same payout everywhere owned, for less. */
  sameForLess: boolean;
};

const join = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} und ${names.at(-1)}`;
const verb = (count: number): string => (count === 1 ? "wird" : "werden");

/**
 * One sentence: what the other tariff costs and which rooms it lights up or darkens.
 * null: no tariff pays at least as much everywhere; "off": the person chose no comparison.
 * Only what the household owns is compared; `names` are the two tariffs by carrier and tier.
 */
export function compareLine(
  diff: CompareDiff | null | "off",
  labels: Readonly<Record<string, string>>,
  format: (cents: number) => string,
  names: { base: string; rival: string },
): string {
  if (diff === "off") {
    return "Kein Vergleich gewählt.";
  }
  if (diff === null) {
    return "Kein anderer Tarif deckt mehr ab, ohne woanders weniger zu zahlen.";
  }
  const rooms = (ids: readonly string[]) => join(ids.map((id) => labels[id] ?? id));
  const loss = diff.worsened.length > 0 ? ` Dafür ${verb(diff.worsened.length)} ${rooms(diff.worsened)} dunkler.` : "";
  if (diff.improved.length === 0) {
    return diff.sameForLess
      ? `${names.rival} zahlt für das, was Sie haben, genauso viel und kostet ${format(-diff.deltaCents)} weniger im Jahr.`
      : `Für das, was Sie haben, zahlt ${names.rival} nicht mehr als ${names.base}.${loss}`;
  }
  const full = diff.improved.filter((id) => diff.full.includes(id));
  const partial = diff.improved.filter((id) => !diff.full.includes(id));
  const gains = [
    ...(full.length > 0 ? [`${rooms(full)} ${verb(full.length)} hell`] : []),
    ...(partial.length > 0 ? [`${rooms(partial)} ${verb(partial.length)} teilweise hell`] : []),
  ];
  const gain = gains.length > 0 ? gains.join(", ") : "kein Raum wird heller";
  const price =
    diff.deltaCents > 0
      ? `+${format(diff.deltaCents)} im Jahr: ${gain}`
      : diff.deltaCents < 0
        ? `${format(-diff.deltaCents)} günstiger im Jahr, und ${gain}`
        : `Gleicher Preis, und ${gain}`;
  return `${price}.${loss}`;
}

export type CompareTariff = { id: string; label: string };

type Props = {
  tariffs: readonly CompareTariff[];
  base: string | null;
  rival: string | null;
  showing: "base" | "rival";
  /** False when the compared tariff would change nothing the household owns, nor cost less for the same. */
  canShow: boolean;
  line: string;
  onBase: (id: string) => void;
  onRival: (id: string | null) => void;
  onToggle: () => void;
};

/** Your tariff, the one it is compared with, one sentence on the difference, and a switch to see it. */
export function HouseCompare({ tariffs, base, rival, showing, canShow, line, onBase, onRival, onToggle }: Props) {
  return (
    <div data-testid="house-compare" className="mt-5 grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor="house-base" className="text-sm font-medium">
          Ihr Tarif
        </label>
        <select
          id="house-base"
          value={base ?? ""}
          onChange={(e) => onBase(e.target.value)}
          className={`${fieldInput} mt-1`}
        >
          {tariffs.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="house-rival" className="text-sm font-medium">
          Im Vergleich
        </label>
        <select
          id="house-rival"
          value={rival ?? ""}
          onChange={(e) => onRival(e.target.value === "" ? null : e.target.value)}
          className={`${fieldInput} mt-1`}
        >
          <option value="">Kein Vergleich</option>
          {tariffs
            .filter((t) => t.id !== base)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
        </select>
      </div>
      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
        <button
          type="button"
          data-testid="compare-toggle"
          aria-pressed={showing === "rival"}
          disabled={rival === null || (!canShow && showing === "base")}
          onClick={onToggle}
          className="min-h-11 shrink-0 rounded-md border border-ink px-4 text-sm font-medium hover:bg-ink hover:text-paper disabled:border-line disabled:text-muted disabled:hover:bg-transparent aria-pressed:bg-ink aria-pressed:text-paper"
        >
          {showing === "rival" ? "Wieder Ihr Tarif" : "Vergleich ansehen"}
        </button>
        <p data-testid="compare-line" aria-live="polite" className="text-sm">
          {line}
        </p>
      </div>
    </div>
  );
}
