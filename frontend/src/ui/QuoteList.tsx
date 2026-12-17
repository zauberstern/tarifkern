import type { CSSProperties } from "react";
import { Link } from "react-router";
import { t } from "../i18n";
import { formatCents } from "./format";
import { buttonPrimary, buttonQuiet } from "./Shell";
import { DEGRADED, tierName } from "./text";
import type { DegradedView, QuoteView } from "./types";

export type SortKey = "price" | "coverage";

type Props = {
  quotes: readonly QuoteView[];
  /** Rows to hold open while quotes are still arriving. */
  expected: number;
  streaming: boolean;
  degraded: readonly DegradedView[];
  sort: SortKey;
  onlyBest: boolean;
  onSort: (sort: SortKey) => void;
  onOnlyBest: (onlyBest: boolean) => void;
  onSelect: (tariffId: string) => void;
};

/**
 * Rows have one fixed height and are placed by transform, so quotes that
 * arrive, sort or disappear never push anything around (no layout shift).
 */
export function QuoteList({
  quotes,
  expected,
  streaming,
  degraded,
  sort,
  onlyBest,
  onSort,
  onOnlyBest,
  onSelect,
}: Props) {
  const placeholders = streaming ? Math.max(0, expected - quotes.length) : 0;
  const rows = quotes.length + placeholders;

  return (
    <section aria-labelledby="quotes-heading" className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="quotes-heading" className="text-lg font-semibold">
          {t("Angebote")}
        </h2>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex min-h-11 items-center gap-2">
            <span className="text-muted">{t("Sortieren")}</span>
            <select
              value={sort}
              onChange={(e) => onSort(e.target.value === "coverage" ? "coverage" : "price")}
              className="min-h-9 rounded-md border border-line bg-card px-2"
            >
              <option value="price">{t("Preis")}</option>
              <option value="coverage">{t("Leistung")}</option>
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={onlyBest}
              onChange={(e) => onOnlyBest(e.target.checked)}
              className="size-5 accent-ink"
            />
            {t("Nur beste Wahl")}
          </label>
        </div>
      </div>

      <p data-testid="how-to-read" className="mt-2 max-w-prose text-sm text-muted">
        {t(
          "„Leistung“ zeigt von 0 bis 100, wie viel ein Tarif abdeckt. „Beste Wahl“ heißt: Kein anderes Angebot ist bei Preis, Leistung, Hinweisen und Selbstbeteiligung zugleich besser. „Besser:“ nennt ein Angebot, das in jedem dieser Punkte mindestens gleich gut ist. Ein Hinweis zeigt eine Lücke in den Bedingungen.",
        )}
      </p>
      <p data-testid="quote-progress" aria-live="polite" className="mt-1 min-h-5 text-sm text-muted">
        {streaming
          ? t("{count} von {expected} Angeboten eingetroffen …", { count: quotes.length, expected })
          : `${quotes.length === 1 ? t("1 Angebot") : t("{count} Angebote", { count: quotes.length })}${onlyBest ? t(", von keinem anderen in allen Punkten übertroffen") : ""}`}
      </p>

      {/* Reserved whether or not a carrier failed, so the list below never jumps. */}
      <ul data-testid="degraded" className="mt-2 min-h-6 space-y-0.5 text-sm text-wait">
        {degraded.map((d) => (
          <li key={d.carrier}>
            {d.carrier} {DEGRADED[d.reason] ?? t("konnte nicht angefragt werden")}.
          </li>
        ))}
      </ul>

      <ol
        data-testid="quote-list"
        aria-busy={streaming}
        className="relative mt-3 h-[calc(var(--rows)*var(--row))] [--row:10.25rem] sm:[--row:6.75rem]"
        style={{ "--rows": rows } as CSSProperties}
      >
        {quotes.map((quote, index) => (
          <li
            key={quote.tariffId}
            data-testid="quote-row"
            data-tariff={quote.tariffId}
            data-best={quote.best}
            className="absolute inset-x-0 top-0 h-[var(--row)] translate-y-[calc(var(--i)*var(--row))] pb-2 transition-transform duration-300 motion-reduce:transition-none"
            style={{ "--i": index } as CSSProperties}
          >
            <QuoteRow quote={quote} onSelect={onSelect} />
          </li>
        ))}
        {Array.from({ length: placeholders }, (_, offset) => quotes.length + offset).map((slot) => (
          <li
            key={`slot-${slot}`}
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[var(--row)] translate-y-[calc(var(--i)*var(--row))] pb-2"
            style={{ "--i": slot } as CSSProperties}
          >
            <div className="h-full rounded-lg border border-dashed border-line" />
          </li>
        ))}
      </ol>
    </section>
  );
}

function QuoteRow({ quote, onSelect }: { quote: QuoteView; onSelect: (tariffId: string) => void }) {
  const tier = tierName(quote.tier);
  const name = `${quote.carrierName} ${tier}`;
  const hints = quote.warnings.length;

  return (
    <article className="grid h-full grid-cols-[1fr_auto] content-between gap-x-4 gap-y-1 rounded-lg border border-line bg-card px-4 py-3 sm:grid-cols-[1fr_auto_auto] sm:content-center">
      <div className="min-w-0">
        <h3 className="truncate font-medium">{quote.carrierName}</h3>
        <p className="truncate text-sm text-muted">
          {tier} · {t("Leistung {score} von 100", { score: quote.coverageScore })}
          {quote.deductibleCents > 0 ? t(" · {amount} SB", { amount: formatCents(quote.deductibleCents) }) : ""}
        </p>
      </div>

      <p className="text-right sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:self-center sm:px-2">
        <span data-testid="quote-price" className="block font-mono text-lg font-semibold tabular-nums">
          {formatCents(quote.grossCents)}
        </span>
        <span className="block text-xs text-muted">{t("im Jahr, inkl. Steuer")}</span>
      </p>

      <p className="col-span-2 flex min-w-0 items-center gap-2 text-sm sm:col-span-1 sm:col-start-1 sm:row-start-2">
        {quote.best ? (
          <span className="shrink-0 rounded-sm bg-good/12 px-1.5 py-0.5 font-medium text-good">{t("Beste Wahl")}</span>
        ) : null}
        {hints > 0 ? (
          <span className="shrink-0 text-wait">
            {hints === 1 ? t("1 Hinweis") : t("{count} Hinweise", { count: hints })}
          </span>
        ) : null}
        {quote.beatenBy !== null ? (
          <span className="truncate text-muted">
            {t("Besser: {name}", { name: `${quote.beatenBy.carrierName} ${tierName(quote.beatenBy.tier)}` })}
          </span>
        ) : null}
      </p>

      <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-1 sm:col-start-3 sm:row-span-2 sm:row-start-1">
        <Link
          to={`/tarif/${quote.tariffId}`}
          className={`${buttonQuiet} min-h-10`}
          aria-label={t("Details zu {name}", { name })}
        >
          {t("Details")}
        </Link>
        <button
          type="button"
          onClick={() => onSelect(quote.tariffId)}
          className={`${buttonPrimary} min-h-10`}
          aria-label={t("{name} wählen", { name })}
        >
          {t("Wählen")}
        </button>
      </div>
    </article>
  );
}
