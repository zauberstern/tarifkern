import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { reportAdvisory } from "../transport/advisory";
import { type ChaosState, fetchChaos, setChaos } from "../transport/chaos";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { ChaosDrawer } from "../ui/ChaosDrawer";
import { formatCents } from "../ui/format";
import { QuoteList, type SortKey } from "../ui/QuoteList";
import { buttonQuiet, PageTitle } from "../ui/Shell";
import { CARRIER } from "../ui/text";
import { toQuoteViews } from "./quoteViews";
import { useQuoteSearch } from "./searchStore";
import { advisorySession, recallRisk, rememberSelection } from "./session";

/** Eight carriers, three tiers each. */
const EXPECTED_QUOTES = 24;

/**
 * Puts the chosen quote aside for checkout and notes on the record which
 * warnings came with it and, if the deductible advice was shown, what it said.
 */
export function choose(quote: Quote, risk: RiskPayload, recommendedDeductibleCents?: number): void {
  rememberSelection({ quote, risk });
  const session = advisorySession();
  for (const warning of quote.warnings) {
    reportAdvisory(session, "TRAP_WARNING_SHOWN", { tariffId: quote.tariffId, code: warning.code }).catch(
      () => undefined,
    );
  }
  if (recommendedDeductibleCents !== undefined) {
    reportAdvisory(session, "DEDUCTIBLE_ADVICE", {
      tariffId: quote.tariffId,
      chosenCents: quote.deductibleCents,
      recommendedCents: recommendedDeductibleCents,
    }).catch(() => undefined);
  }
}

export function ResultsScreen() {
  const risk = recallRisk();
  return risk === null ? <Navigate to="/" replace /> : <Results risk={risk} />;
}

function Results({ risk }: { risk: RiskPayload }) {
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [sort, setSort] = useState<SortKey>("price");
  const [onlyBest, setOnlyBest] = useState(false);
  const [chaos, setChaosState] = useState<ChaosState | null>(null);
  const search = useQuoteSearch(risk, attempt);

  useEffect(() => {
    fetchChaos().then(setChaosState, () => undefined);
  }, []);

  const select = (tariffId: string) => {
    const quote = search.quotes.find((q) => q.tariffId === tariffId);
    if (quote !== undefined) {
      choose(quote, risk);
      navigate("/abschluss");
    }
  };

  return (
    <>
      <PageTitle
        eyebrow={`Hausrat · ${risk.plz} · ${risk.area} m²`}
        title={search.phase === "failed" ? "Der Vergleich ist gescheitert." : "Ihr Vergleich"}
        lead={`Versicherungssumme ${formatCents(risk.sum)}${risk.deductible > 0 ? `, Selbstbeteiligung ${formatCents(risk.deductible)}` : ""}${risk.elementar ? ", mit Elementarschutz" : ", ohne Elementarschutz"}.`}
      />
      <p className="mt-3 flex flex-wrap gap-3 text-sm">
        <Link to="/" className="underline underline-offset-4">
          Angaben ändern
        </Link>
        {search.phase !== "complete" || search.degraded.length === 0 ? null : (
          <button type="button" onClick={() => setAttempt(attempt + 1)} className="underline underline-offset-4">
            Erneut anfragen
          </button>
        )}
      </p>

      {search.phase === "failed" ? (
        <div role="alert" className="mt-8 rounded-lg border border-bad/40 bg-bad/8 px-4 py-3 text-sm">
          <p className="text-bad">{search.error ?? "Unbekannter Fehler"}</p>
          <button type="button" onClick={() => setAttempt(attempt + 1)} className={`${buttonQuiet} mt-3`}>
            Erneut versuchen
          </button>
        </div>
      ) : (
        <QuoteList
          quotes={toQuoteViews(search.quotes, sort, onlyBest)}
          expected={EXPECTED_QUOTES}
          streaming={search.phase === "streaming"}
          degraded={search.degraded.map((d) => ({ carrier: CARRIER[d.carrier] ?? d.carrier, reason: d.reason }))}
          sort={sort}
          onlyBest={onlyBest}
          onSort={setSort}
          onOnlyBest={setOnlyBest}
          onSelect={select}
        />
      )}

      {chaos === null ? null : (
        <ChaosDrawer
          carriers={Object.keys(CARRIER)}
          modes={chaos.modes}
          active={chaos.active}
          onSet={(carrier, mode) => {
            setChaos(carrier, mode).then(setChaosState, () => undefined);
          }}
        />
      )}
    </>
  );
}
