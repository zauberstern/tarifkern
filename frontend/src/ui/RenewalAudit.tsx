import { t } from "../i18n";
import { formatCents } from "./format";

type RenewalView = {
  currentCents: number;
  renewedCents: number;
  changeBasisPoints: number;
  toYear: number;
  factorFrom: number;
  factorTo: number;
  sourceQuality: string;
  sourceUrl: string;
  citations: readonly { clauseId: string; document: string; sectionRef: string; quote: string }[];
};

const decimal = (hundredths: number): string =>
  (hundredths / 100).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Next year's premium of a building policy, with the wording that makes it change. */
export function RenewalAudit({
  renewal,
  state,
}: {
  renewal: RenewalView | null;
  state: "loading" | "ready" | "unavailable";
}) {
  const [renewedFirst, renewedRest] =
    renewal === null
      ? ["", ""]
      : t(
          "{renewed} im Jahr {year} statt {current} ({change} %). Der Anpassungsfaktor geht von {from} auf {to}. Lehnen Sie die Anpassung ab, folgt die Deckung den Baukosten nicht mehr.",
          {
            renewed: "{renewed}",
            year: renewal.toYear,
            current: formatCents(renewal.currentCents),
            change: `${renewal.changeBasisPoints > 0 ? "+" : ""}${decimal(renewal.changeBasisPoints)}`,
            from: decimal(renewal.factorFrom),
            to: decimal(renewal.factorTo),
          },
        ).split("{renewed}");
  const [sourceBefore, sourceAfter] = t(
    "Sekundärquelle: Die Faktoren stammen nicht direkt vom GDV, sondern aus {link}.",
    { link: "{link}" },
  ).split("{link}");
  return (
    <section aria-labelledby="renewal-heading" data-testid="renewal" data-state={state}>
      <h2 id="renewal-heading" className="text-lg font-semibold">
        {t("Was kostet dieser Tarif im nächsten Jahr?")}
      </h2>
      {renewal === null ? (
        <p className="mt-2 min-h-16 text-sm text-muted">
          {state === "unavailable" ? t("Die Anpassungsfaktoren liegen gerade nicht vor.") : t("Wird berechnet …")}
        </p>
      ) : (
        <>
          <p className="mt-2 min-h-16 text-sm">
            {renewedFirst}
            <span data-testid="renewed" className="font-mono text-base font-semibold tabular-nums">
              {formatCents(renewal.renewedCents)}
            </span>
            {renewedRest}
          </p>
          {renewal.sourceQuality === "primary" ? null : (
            <p className="mt-1 text-xs text-wait" data-testid="secondary-source">
              {sourceBefore}
              <a
                href={renewal.sourceUrl}
                className="underline underline-offset-4"
                rel="noreferrer noopener"
                target="_blank"
              >
                {t("einer veröffentlichten Übersicht")}
              </a>
              {sourceAfter}
            </p>
          )}
          <ul className="mt-3 space-y-2" aria-label={t("Zitierte Bedingungen")}>
            {renewal.citations.map((citation) => (
              <li
                key={`${citation.clauseId}|${citation.quote}`}
                data-testid="renewal-citation"
                className="rounded-md bg-card px-3 py-2 text-sm"
              >
                <p className="text-xs text-muted">
                  {citation.document} · {citation.sectionRef}
                </p>
                <blockquote className="mt-1">„{citation.quote}“</blockquote>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
