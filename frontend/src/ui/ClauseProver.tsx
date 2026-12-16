import { type FormEvent, useState } from "react";
import { t } from "../i18n";
import { buttonPrimary, buttonQuiet, fieldInput } from "./Shell";
import { type ProverVerdict, VerdictCard } from "./VerdictCard";

export type { ProverCitation, ProverStep, ProverVerdict } from "./VerdictCard";
export { OUTCOME } from "./VerdictCard";

export type ProverFacts = {
  peril: string;
  amountCents: number;
  negligence: string;
  daysUnoccupied: number;
  location: string;
  itemClass: string;
  circumstance: string;
};
type ProverHit = { clauseId: string; document: string; sectionRef: string; text: string };

type Props = {
  verdict: ProverVerdict | null;
  asking: boolean;
  problem: string | null;
  onAsk: (facts: ProverFacts) => void;
  hits: readonly ProverHit[] | null;
  onSearch: (query: string) => void;
};

const PERILS: [string, string][] = [
  ["brand", t("Brand, Blitz, Explosion")],
  ["leitungswasser", t("Leitungswasser")],
  ["einbruchdiebstahl", t("Einbruchdiebstahl, Raub")],
  ["sturm_hagel", t("Sturm, Hagel")],
  ["elementar", t("Überschwemmung, Rückstau, Erdbeben")],
  ["fahrraddiebstahl", t("Fahrraddiebstahl")],
  ["ueberspannung", t("Überspannung")],
  ["glasbruch", t("Glasbruch")],
];
const ITEMS: [string, string][] = [
  ["hausrat", t("Hausrat")],
  ["wertsachen", t("Schmuck, Wertsachen")],
  ["bargeld", t("Bargeld")],
  ["fahrrad", t("Fahrrad")],
];
const NEGLIGENCE: [string, string][] = [
  ["keine", t("Nein")],
  ["einfach", t("Leicht unachtsam")],
  ["grob", t("Grob fahrlässig (z. B. Herd angelassen und gegangen)")],
];
const CIRCUMSTANCES: [string, string][] = [
  ["keine", t("Nichts davon")],
  ["offenes_fenster", t("Regen kam durch ein offenes Fenster")],
  ["reinigungswasser", t("Wasser beim Putzen verschüttet")],
  ["ohne_einbruch", t("Gestohlen, ohne dass eingebrochen wurde")],
  ["krieg", t("Krieg oder innere Unruhen")],
];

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
        {t("Würde dieser Tarif zahlen?")}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted">
        {t(
          "Beschreiben Sie einen Schaden. Die Antwort folgt aus festen Regeln und zitiert die Bedingungen wörtlich; ohne Zitat gibt es keine Antwort. Verbindlich entscheidet der Versicherer im Schadenfall.",
        )}
      </p>

      <form onSubmit={ask} className="mt-4 grid gap-4 sm:grid-cols-2">
        <Select id="peril" label={t("Was ist passiert?")} value={peril} options={PERILS} onChange={setPeril} />
        <div>
          <label htmlFor="amount" className="text-sm font-medium">
            {t("Schadenhöhe in Euro")}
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
        <Select id="item" label={t("Was ist betroffen?")} value={itemClass} options={ITEMS} onChange={setItemClass} />
        <Select
          id="where"
          label={t("Wo?")}
          value={location}
          options={[
            ["wohnung", t("In der Wohnung")],
            ["unterwegs", t("Unterwegs, außerhalb der Wohnung")],
          ]}
          onChange={setLocation}
        />
        <Select
          id="negligence"
          label={t("Haben Sie den Schaden mitverursacht?")}
          value={negligence}
          options={NEGLIGENCE}
          onChange={setNegligence}
        />
        <Select
          id="circumstance"
          label={t("Trifft etwas davon zu?")}
          value={circumstance}
          options={CIRCUMSTANCES}
          onChange={setCircumstance}
        />
        <div>
          <label htmlFor="days" className="text-sm font-medium">
            {t("Tage, die die Wohnung vorher leer stand")}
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
            {asking ? t("Wird geprüft …") : t("Prüfen")}
          </button>
        </div>
      </form>

      <div aria-live="polite" className="mt-6">
        {problem === null ? null : <p className="text-sm text-bad">{problem}</p>}
        {verdict === null ? null : <VerdictCard verdict={verdict} />}
      </div>

      <search className="mt-8 block">
        <form onSubmit={look}>
          <label htmlFor="clause-search" className="text-sm font-medium">
            {t("In den Bedingungen suchen")}
          </label>
          <p className="text-xs text-muted">
            {t("Findet Textstellen. Ob gezahlt wird, beantwortet nur die Prüfung oben.")}
          </p>
          <div className="mt-2 flex gap-2">
            <input
              id="clause-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={fieldInput}
              placeholder={t("z. B. Rohrbruch im Winter")}
            />
            <button type="submit" className={buttonQuiet}>
              {t("Suchen")}
            </button>
          </div>
          {hits === null ? null : hits.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{t("Keine passende Stelle gefunden.")}</p>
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
