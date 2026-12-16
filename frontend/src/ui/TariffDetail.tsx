import type { ReactNode } from "react";
import { t } from "../i18n";
import { formatCents } from "./format";
import { ExplainTree, PriceSummary } from "./PriceBreakdown";
import { buttonPrimary } from "./Shell";
import { FEATURE, OBJECTIVE, TRAP_TITLE, tierName, trapBody } from "./text";
import type { QuoteView } from "./types";

/** `advisor` is the deductible section, placed between the warnings and the cover list; `prover` follows the cover list. */
export function TariffDetail({
  quote,
  advisor,
  prover,
  onSelect,
}: {
  quote: QuoteView;
  advisor: ReactNode;
  prover: ReactNode;
  onSelect: () => void;
}) {
  return (
    <div className="mt-8 space-y-10">
      <section aria-labelledby="price-heading">
        <h2 id="price-heading" className="text-lg font-semibold">
          {t("Beitrag")}
        </h2>
        <div className="mt-3">
          <PriceSummary
            net={quote.netCents}
            insuranceTax={quote.insuranceTaxCents}
            fireTax={quote.fireTaxCents}
            gross={quote.grossCents}
          />
        </div>
        <p className="mt-2 text-sm text-muted">
          {quote.deductibleCents === 0
            ? t("Ohne Selbstbeteiligung.")
            : t("Selbstbeteiligung {amount} je Schaden.", { amount: formatCents(quote.deductibleCents) })}{" "}
          {quote.best
            ? t("Kein anderes Angebot ist in allen Punkten mindestens gleich gut.")
            : quote.beatenBy !== null
              ? t("{name} ist besser bei {objectives} und nirgends schlechter.", {
                  name: `${quote.beatenBy.carrierName} ${tierName(quote.beatenBy.tier)}`,
                  objectives: quote.beatenBy.betterOn.map((o) => OBJECTIVE[o] ?? o).join(", "),
                })
              : ""}
        </p>
      </section>

      {quote.warnings.length === 0 ? null : (
        <section aria-labelledby="warnings-heading">
          <h2 id="warnings-heading" className="text-lg font-semibold">
            {t("Hinweise")}
          </h2>
          <ul className="mt-3 space-y-3">
            {quote.warnings.map((warning) => (
              <li
                key={warning.code}
                data-testid="trap"
                data-code={warning.code}
                className="rounded-lg border border-wait/40 bg-wait/8 px-4 py-3"
              >
                <p className="font-medium">{TRAP_TITLE[warning.code] ?? warning.code}</p>
                <p className="mt-1 text-sm text-muted">{trapBody(warning.code, warning.figures)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {advisor}

      <section aria-labelledby="cover-heading">
        <h2 id="cover-heading" className="text-lg font-semibold">
          {t("Leistungen")}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t("Leistungswert {score} von 100 nach offengelegter Gewichtung.", { score: quote.coverageScore })}
        </p>
        <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {quote.features.map((feature) => (
            <li key={feature} className="flex gap-2">
              <span aria-hidden="true" className="text-good">
                ✓
              </span>
              {FEATURE[feature] ?? feature}
            </li>
          ))}
          {quote.exclusions.map((exclusion) => (
            <li key={exclusion} className="flex gap-2 text-muted">
              <span aria-hidden="true" className="text-bad">
                –
              </span>
              {exclusion}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="explain-heading">
        <h2 id="explain-heading" className="text-lg font-semibold">
          {t("So entsteht der Preis")}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted">
          {t(
            "Der Versicherer nennt Grundbeitrag und Faktoren. Wir rechnen jeden Schritt nach und berechnen die Steuer selbst; stimmt eine Zahl nicht, erscheint das Angebot nicht.",
          )}
        </p>
        <div className="mt-3">
          <ExplainTree node={quote.explain} />
        </div>
      </section>

      {prover}

      <button type="button" onClick={onSelect} className={`${buttonPrimary} w-full sm:w-auto`}>
        {t("Diesen Tarif abschließen")}
      </button>
    </div>
  );
}
