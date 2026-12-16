import { t } from "../i18n";
import { formatCents } from "./format";

export type ProverStep = {
  ruleId: string;
  type: string;
  figure: string | null;
  beforeCents: number;
  afterCents: number;
};
export type ProverCitation = {
  ruleId: string;
  clauseId: string;
  document: string;
  sectionRef: string;
  quote: string;
  text: string;
};
export type ProverVerdict = {
  outcome: string;
  claimedCents: number;
  payoutCents: number;
  deductibleAppliedCents: number;
  reductions: readonly ProverStep[];
  citations: readonly ProverCitation[];
};

export const OUTCOME: Record<string, { title: string; tone: string }> = {
  COVERED: { title: t("Versichert"), tone: "border-good/40 bg-good/8" },
  LIMITED: { title: t("Versichert, aber begrenzt"), tone: "border-wait/40 bg-wait/8" },
  REDUCTION_POSSIBLE: { title: t("Versichert, Kürzung möglich"), tone: "border-wait/40 bg-wait/8" },
  NOT_COVERED: { title: t("Nicht versichert"), tone: "border-bad/40 bg-bad/8" },
  UNDETERMINED: { title: t("Dazu sagen die Bedingungen nichts Eindeutiges"), tone: "border-line bg-card" },
};
const STEP: Record<string, string> = {
  cap_cents: t("Höchstbetrag"),
  cap_percent_of_sum: t("Grenze in Prozent der Versicherungssumme"),
  proportional: t("Kürzung wegen Unterversicherung"),
  open: t("Der Versicherer darf je nach Verschulden kürzen"),
  waived: t("Auf diese Kürzung verzichtet der Tarif"),
};

/** The clause text with the quoted sentence marked; the quote is a verbatim piece of it. */
function Marked({ text, quote }: { text: string; quote: string }) {
  const at = text.indexOf(quote);
  if (at < 0) {
    return <>{text}</>;
  }
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-wait/25 px-0.5 text-ink">{quote}</mark>
      {text.slice(at + quote.length)}
    </>
  );
}

/** What a tariff pays for one described claim, and the sentences of the wording it rests on. */
export function VerdictCard({ verdict }: { verdict: ProverVerdict }) {
  return (
    <div
      data-testid="verdict"
      data-outcome={verdict.outcome}
      className={`rounded-lg border px-4 py-4 ${OUTCOME[verdict.outcome]?.tone ?? ""}`}
    >
      <p className="font-semibold">{OUTCOME[verdict.outcome]?.title ?? verdict.outcome}</p>
      {verdict.outcome === "NOT_COVERED" || verdict.outcome === "UNDETERMINED" ? null : (
        <p className="mt-1 text-sm" data-testid="payout">
          {verdict.outcome === "REDUCTION_POSSIBLE"
            ? t("Höchstens {payout} von {claimed}", {
                payout: formatCents(verdict.payoutCents),
                claimed: formatCents(verdict.claimedCents),
              })
            : t("{payout} von {claimed}", {
                payout: formatCents(verdict.payoutCents),
                claimed: formatCents(verdict.claimedCents),
              })}
          {verdict.deductibleAppliedCents > 0
            ? t(", nach {amount} Selbstbeteiligung", { amount: formatCents(verdict.deductibleAppliedCents) })
            : ""}
        </p>
      )}
      {verdict.reductions.length === 0 ? null : (
        <ol className="mt-3 space-y-1 text-sm">
          {verdict.reductions.map((step) => (
            <li key={step.ruleId}>
              {STEP[step.type] ?? step.type}
              {step.figure === null ? "" : ` (${step.figure})`}
              {step.afterCents < step.beforeCents
                ? `: ${formatCents(step.beforeCents)} → ${formatCents(step.afterCents)}`
                : ""}
            </li>
          ))}
        </ol>
      )}
      {verdict.citations.length === 0 ? null : (
        <ul className="mt-4 space-y-2" aria-label={t("Zitierte Bedingungen")}>
          {verdict.citations.map((citation) => (
            <li
              key={`${citation.ruleId}|${citation.clauseId}`}
              data-testid="citation"
              className="rounded-md bg-card px-3 py-2 text-sm"
            >
              <p className="text-xs text-muted">
                {citation.document} · {citation.sectionRef}
              </p>
              <blockquote className="mt-1">„{citation.quote}“</blockquote>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-muted underline underline-offset-4">
                  {t("Ganzen Abschnitt zeigen")}
                </summary>
                <p className="mt-2 text-xs leading-relaxed">
                  <Marked text={citation.text} quote={citation.quote} />
                </p>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
