import { formatCents } from "./format";

export type RenewalView = {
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
  return (
    <section aria-labelledby="renewal-heading" data-testid="renewal" data-state={state}>
      <h2 id="renewal-heading" className="text-lg font-semibold">
        Was kostet dieser Tarif im nächsten Jahr?
      </h2>
      {renewal === null ? (
        <p className="mt-2 min-h-16 text-sm text-muted">
          {state === "unavailable" ? "Die Anpassungsfaktoren liegen gerade nicht vor." : "Wird berechnet …"}
        </p>
      ) : (
        <>
          <p className="mt-2 min-h-16 text-sm">
            <span data-testid="renewed" className="font-mono text-base font-semibold tabular-nums">
              {formatCents(renewal.renewedCents)}
            </span>{" "}
            im Jahr {renewal.toYear} statt {formatCents(renewal.currentCents)} (
            {renewal.changeBasisPoints > 0 ? "+" : ""}
            {decimal(renewal.changeBasisPoints)} %). Der Anpassungsfaktor geht von {decimal(renewal.factorFrom)} auf{" "}
            {decimal(renewal.factorTo)}. Lehnen Sie die Anpassung ab, folgt die Deckung den Baukosten nicht mehr.
          </p>
          {renewal.sourceQuality === "primary" ? null : (
            <p className="mt-1 text-xs text-wait" data-testid="secondary-source">
              Sekundärquelle: Die Faktoren stammen nicht direkt vom GDV, sondern aus{" "}
              <a
                href={renewal.sourceUrl}
                className="underline underline-offset-4"
                rel="noreferrer noopener"
                target="_blank"
              >
                einer veröffentlichten Übersicht
              </a>
              .
            </p>
          )}
          <ul className="mt-3 space-y-2" aria-label="Zitierte Bedingungen">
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
