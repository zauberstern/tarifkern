import { type FormEvent, useState } from "react";
import { formatCents } from "./format";
import { buttonPrimary, buttonQuiet, fieldInput } from "./Shell";

export type ProverFacts = {
  peril: string;
  amountCents: number;
  negligence: string;
  daysUnoccupied: number;
  location: string;
  itemClass: string;
  circumstance: string;
};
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
export type ProverHit = { clauseId: string; document: string; sectionRef: string; text: string };

type Props = {
  verdict: ProverVerdict | null;
  asking: boolean;
  problem: string | null;
  onAsk: (facts: ProverFacts) => void;
  hits: readonly ProverHit[] | null;
  onSearch: (query: string) => void;
};

const PERILS: [string, string][] = [
  ["brand", "Brand, Blitz, Explosion"],
  ["leitungswasser", "Leitungswasser"],
  ["einbruchdiebstahl", "Einbruchdiebstahl, Raub"],
  ["sturm_hagel", "Sturm, Hagel"],
  ["elementar", "Überschwemmung, Rückstau, Erdbeben"],
  ["fahrraddiebstahl", "Fahrraddiebstahl"],
  ["ueberspannung", "Überspannung"],
  ["glasbruch", "Glasbruch"],
];
const ITEMS: [string, string][] = [
  ["hausrat", "Hausrat"],
  ["wertsachen", "Schmuck, Wertsachen"],
  ["bargeld", "Bargeld"],
  ["fahrrad", "Fahrrad"],
];
const NEGLIGENCE: [string, string][] = [
  ["keine", "Nein"],
  ["einfach", "Leicht unachtsam"],
  ["grob", "Grob fahrlässig (z. B. Herd angelassen und gegangen)"],
];
const CIRCUMSTANCES: [string, string][] = [
  ["keine", "Nichts davon"],
  ["offenes_fenster", "Regen kam durch ein offenes Fenster"],
  ["reinigungswasser", "Wasser beim Putzen verschüttet"],
  ["ohne_einbruch", "Gestohlen, ohne dass eingebrochen wurde"],
  ["krieg", "Krieg oder innere Unruhen"],
];

export const OUTCOME: Record<string, { title: string; tone: string }> = {
  COVERED: { title: "Versichert", tone: "border-good/40 bg-good/8" },
  LIMITED: { title: "Versichert, aber begrenzt", tone: "border-wait/40 bg-wait/8" },
  REDUCTION_POSSIBLE: { title: "Versichert, Kürzung möglich", tone: "border-wait/40 bg-wait/8" },
  NOT_COVERED: { title: "Nicht versichert", tone: "border-bad/40 bg-bad/8" },
  UNDETERMINED: { title: "Dazu sagen die Bedingungen nichts Eindeutiges", tone: "border-line bg-card" },
};
const STEP: Record<string, string> = {
  cap_cents: "Höchstbetrag",
  cap_percent_of_sum: "Grenze in Prozent der Versicherungssumme",
  proportional: "Kürzung wegen Unterversicherung",
  open: "Der Versicherer darf je nach Verschulden kürzen",
  waived: "Auf diese Kürzung verzichtet der Tarif",
};

function Select({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${fieldInput} mt-1`}>
        {options.map(([code, text]) => (
          <option key={code} value={code}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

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

export function ClauseProver({ verdict, asking, problem, onAsk, hits, onSearch }: Props) {
  const [peril, setPeril] = useState("leitungswasser");
  const [euro, setEuro] = useState("2000");
  const [itemClass, setItemClass] = useState("hausrat");
  const [location, setLocation] = useState("wohnung");
  const [negligence, setNegligence] = useState("keine");
  const [circumstance, setCircumstance] = useState("keine");
  const [days, setDays] = useState("0");
  const [query, setQuery] = useState("");

  const amountCents = Math.round(Number(euro.replace(",", ".")) * 100);
  const valid = Number.isFinite(amountCents) && amountCents >= 1 && amountCents <= 1_000_000_000;

  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (valid) {
      onAsk({
        peril,
        amountCents,
        negligence,
        daysUnoccupied: Math.max(0, Math.min(3650, Number(days) || 0)),
        location,
        itemClass,
        circumstance,
      });
    }
  };
  const look = (e: FormEvent) => {
    e.preventDefault();
    if (query.trim().length >= 2) {
      onSearch(query.trim());
    }
  };

  return (
    <section aria-labelledby="prover-heading" data-testid="prover">
      <h2 id="prover-heading" className="text-lg font-semibold">
        Würde dieser Tarif zahlen?
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted">
        Beschreiben Sie einen Schaden. Die Antwort folgt aus festen Regeln und zitiert die Bedingungen wörtlich; ohne
        Zitat gibt es keine Antwort. Verbindlich entscheidet der Versicherer im Schadenfall.
      </p>

      <form onSubmit={ask} className="mt-4 grid gap-4 sm:grid-cols-2">
        <Select id="peril" label="Was ist passiert?" value={peril} options={PERILS} onChange={setPeril} />
        <div>
          <label htmlFor="amount" className="text-sm font-medium">
            Schadenhöhe in Euro
          </label>
          <input
            id="amount"
            inputMode="decimal"
            value={euro}
            onChange={(e) => setEuro(e.target.value)}
            className={`${fieldInput} mt-1`}
            aria-invalid={!valid}
          />
        </div>
        <Select id="item" label="Was ist betroffen?" value={itemClass} options={ITEMS} onChange={setItemClass} />
        <Select
          id="where"
          label="Wo?"
          value={location}
          options={[
            ["wohnung", "In der Wohnung"],
            ["unterwegs", "Unterwegs, außerhalb der Wohnung"],
          ]}
          onChange={setLocation}
        />
        <Select
          id="negligence"
          label="Haben Sie den Schaden mitverursacht?"
          value={negligence}
          options={NEGLIGENCE}
          onChange={setNegligence}
        />
        <Select
          id="circumstance"
          label="Trifft etwas davon zu?"
          value={circumstance}
          options={CIRCUMSTANCES}
          onChange={setCircumstance}
        />
        <div>
          <label htmlFor="days" className="text-sm font-medium">
            Tage, die die Wohnung vorher leer stand
          </label>
          <input
            id="days"
            inputMode="numeric"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className={`${fieldInput} mt-1`}
          />
        </div>
        <div className="flex items-end">
          <button type="submit" className={buttonPrimary} disabled={!valid || asking}>
            {asking ? "Wird geprüft …" : "Prüfen"}
          </button>
        </div>
      </form>

      <div aria-live="polite" className="mt-6">
        {problem === null ? null : <p className="text-sm text-bad">{problem}</p>}
        {verdict === null ? null : (
          <div
            data-testid="verdict"
            data-outcome={verdict.outcome}
            className={`rounded-lg border px-4 py-4 ${OUTCOME[verdict.outcome]?.tone ?? ""}`}
          >
            <p className="font-semibold">{OUTCOME[verdict.outcome]?.title ?? verdict.outcome}</p>
            {verdict.outcome === "NOT_COVERED" || verdict.outcome === "UNDETERMINED" ? null : (
              <p className="mt-1 text-sm" data-testid="payout">
                {verdict.outcome === "REDUCTION_POSSIBLE" ? "Höchstens " : ""}
                {formatCents(verdict.payoutCents)} von {formatCents(verdict.claimedCents)}
                {verdict.deductibleAppliedCents > 0
                  ? `, nach ${formatCents(verdict.deductibleAppliedCents)} Selbstbeteiligung`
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
              <ul className="mt-4 space-y-2" aria-label="Zitierte Bedingungen">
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
                        Ganzen Abschnitt zeigen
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
        )}
      </div>

      <search className="mt-8 block">
        <form onSubmit={look}>
          <label htmlFor="clause-search" className="text-sm font-medium">
            In den Bedingungen suchen
          </label>
          <p className="text-xs text-muted">Findet Textstellen. Ob gezahlt wird, beantwortet nur die Prüfung oben.</p>
          <div className="mt-2 flex gap-2">
            <input
              id="clause-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={fieldInput}
              placeholder="z. B. Rohrbruch im Winter"
            />
            <button type="submit" className={buttonQuiet}>
              Suchen
            </button>
          </div>
          {hits === null ? null : hits.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Keine passende Stelle gefunden.</p>
          ) : (
            <ol className="mt-3 space-y-2" data-testid="clause-hits">
              {hits.map((hit) => (
                <li key={hit.clauseId} className="rounded-md border border-line px-3 py-2 text-sm">
                  <p className="text-xs text-muted">
                    {hit.document} · {hit.sectionRef}
                  </p>
                  <p className="mt-1 line-clamp-3">{hit.text}</p>
                </li>
              ))}
            </ol>
          )}
        </form>
      </search>
    </section>
  );
}
