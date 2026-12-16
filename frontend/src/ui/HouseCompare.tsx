import { t } from "../i18n";
import { fieldInput } from "./Shell";

/** What changes from the tariff shown first to the one compared with it (see kernel/houseCompare). */
type CompareDiff = {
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
  names.length <= 1
    ? (names[0] ?? "")
    : t("{first} und {last}", { first: names.slice(0, -1).join(", "), last: names.at(-1) ?? "" });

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
    return t("Kein Vergleich gewählt.");
  }
  if (diff === null) {
    return t("Kein anderer Tarif deckt mehr ab, ohne woanders weniger zu zahlen.");
  }
  const rooms = (ids: readonly string[]) => join(ids.map((id) => labels[id] ?? id));
  const darker = rooms(diff.worsened);
  const loss =
    diff.worsened.length === 0
      ? ""
      : ` ${diff.worsened.length === 1 ? t("Dafür wird {rooms} dunkler.", { rooms: darker }) : t("Dafür werden {rooms} dunkler.", { rooms: darker })}`;
  if (diff.improved.length === 0) {
    return diff.sameForLess
      ? t("{rival} zahlt für das, was Sie haben, genauso viel und kostet {amount} weniger im Jahr.", {
          rival: names.rival,
          amount: format(-diff.deltaCents),
        })
      : t("Für das, was Sie haben, zahlt {rival} nicht mehr als {base}.{loss}", {
          rival: names.rival,
          base: names.base,
          loss,
        });
  }
  const full = diff.improved.filter((id) => diff.full.includes(id));
  const partial = diff.improved.filter((id) => !diff.full.includes(id));
  const gains = [
    ...(full.length === 0
      ? []
      : [
          full.length === 1
            ? t("{rooms} wird hell", { rooms: rooms(full) })
            : t("{rooms} werden hell", { rooms: rooms(full) }),
        ]),
    ...(partial.length === 0
      ? []
      : [
          partial.length === 1
            ? t("{rooms} wird teilweise hell", { rooms: rooms(partial) })
            : t("{rooms} werden teilweise hell", { rooms: rooms(partial) }),
        ]),
  ];
  const gain = gains.length > 0 ? gains.join(", ") : t("kein Raum wird heller");
  const price =
    diff.deltaCents > 0
      ? t("+{amount} im Jahr: {gain}", { amount: format(diff.deltaCents), gain })
      : diff.deltaCents < 0
        ? t("{amount} günstiger im Jahr, und {gain}", { amount: format(-diff.deltaCents), gain })
        : t("Gleicher Preis, und {gain}", { gain });
  return `${price}.${loss}`;
}

type CompareTariff = { id: string; label: string };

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
          {t("Ihr Tarif")}
        </label>
        <select
          id="house-base"
          value={base ?? ""}
          onChange={(e) => onBase(e.target.value)}
          className={`${fieldInput} mt-1`}
        >
          {tariffs.map((tariff) => (
            <option key={tariff.id} value={tariff.id}>
              {tariff.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="house-rival" className="text-sm font-medium">
          {t("Im Vergleich")}
        </label>
        <select
          id="house-rival"
          value={rival ?? ""}
          onChange={(e) => onRival(e.target.value === "" ? null : e.target.value)}
          className={`${fieldInput} mt-1`}
        >
          <option value="">{t("Kein Vergleich")}</option>
          {tariffs
            .filter((tariff) => tariff.id !== base)
            .map((tariff) => (
              <option key={tariff.id} value={tariff.id}>
                {tariff.label}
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
          {showing === "rival" ? t("Wieder Ihr Tarif") : t("Vergleich ansehen")}
        </button>
        <p data-testid="compare-line" aria-live="polite" className="text-sm">
          {line}
        </p>
      </div>
    </div>
  );
}
