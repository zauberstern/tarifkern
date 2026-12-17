import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { t } from "../i18n";
import { reportAdvisory } from "../transport/advisory";
import { ApiProblem } from "../transport/api";
import { type ChaosState, fetchChaos, setChaos } from "../transport/chaos";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { ChaosDrawer } from "../ui/ChaosDrawer";
import { QuoteList, type SortKey } from "../ui/QuoteList";
import { buttonQuiet, PageTitle } from "../ui/Shell";
import { CARRIER, problemText } from "../ui/text";
import { type View, ViewSwitch } from "../ui/ViewSwitch";
import { toQuoteViews } from "./quoteViews";
import { describeRisk } from "./riskText";
import { canShowScene, prefersCalm } from "./sceneSupport";
import { useQuoteSearch } from "./searchStore";
import { advisorySession, recallRisk, rememberSelection } from "./session";

/** Its own chunk: the house and, behind it, three.js load only when "Ihr Zuhause" is shown. */
const HousePage = lazy(() => import("./HousePage"));
const RERUN_AFTER_MS = 700;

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
  const [chaosError, setChaosError] = useState<string | null>(null);
  const rerun = useRef<ReturnType<typeof setTimeout>>(undefined);
  const search = useQuoteSearch(risk, attempt);
  const [sceneOk] = useState(canShowScene);
  const [calm] = useState(prefersCalm);
  const [params, setParams] = useSearchParams();
  const hasHouse = risk.line === "hausrat" && search.phase !== "failed";
  const view: View = hasHouse && params.get("ansicht") === "haus" ? "haus" : "liste";
  const [seenHouse, setSeenHouse] = useState(false);
  if (view === "haus" && !seenHouse) {
    setSeenHouse(true);
  }
  const houseOpened = hasHouse && seenHouse;
  const setView = (next: View) =>
    setParams((current) => {
      const updated = new URLSearchParams(current);
      if (next === "haus") {
        updated.set("ansicht", "haus");
      } else {
        updated.delete("ansicht");
      }
      return updated;
    });
  useEffect(() => {
    fetchChaos().then(setChaosState, () => undefined);
    return () => clearTimeout(rerun.current);
  }, []);
  // A changed switch shows its effect at once: the comparison starts again once the switches
  // have been still for a moment, so changing three of them costs one search, not three.
  const disturb = (carrier: string, mode: string) => {
    setChaos(carrier, mode).then(
      (next) => {
        setChaosState(next);
        setChaosError(null);
        clearTimeout(rerun.current);
        rerun.current = setTimeout(() => setAttempt((n) => n + 1), RERUN_AFTER_MS);
      },
      (error) => setChaosError(problemText(error instanceof ApiProblem ? error.errorCode : "NETWORK")),
    );
  };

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
        eyebrow={describeRisk(risk).eyebrow}
        title={search.phase === "failed" ? t("Der Vergleich ist gescheitert.") : t("Ihr Vergleich")}
        lead={describeRisk(risk).lead}
      />
      <p className="mt-3 flex flex-wrap gap-3 text-sm">
        <Link to="/" className="underline underline-offset-4">
          {t("Angaben ändern")}
        </Link>
        {search.phase !== "complete" || search.degraded.length === 0 ? null : (
          <button type="button" onClick={() => setAttempt(attempt + 1)} className="underline underline-offset-4">
            {t("Erneut anfragen")}
          </button>
        )}
      </p>

      {chaos === null ? null : (
        <ChaosDrawer
          carriers={Object.keys(CARRIER)}
          modes={chaos.modes}
          active={chaos.active}
          error={chaosError}
          onSet={disturb}
        />
      )}

      {hasHouse ? <ViewSwitch value={view} onChange={setView} /> : null}

      {search.phase === "failed" ? (
        <div role="alert" className="mt-8 rounded-lg border border-bad/40 bg-bad/8 px-4 py-3 text-sm">
          <p className="text-bad">{search.error ?? t("Unbekannter Fehler")}</p>
          <button type="button" onClick={() => setAttempt(attempt + 1)} className={`${buttonQuiet} mt-3`}>
            {t("Erneut versuchen")}
          </button>
        </div>
      ) : view === "haus" ? null : (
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

      {!houseOpened ? null : (
        // Kept mounted once opened, so the room, the compare choice, the ten years and the
        // 3D-or-stills decision survive a trip to the list; the idle scene draws nothing.
        <div hidden={view !== "haus"}>
          <Suspense fallback={<div className="mt-12 min-h-[34rem]" data-testid="house-loading" aria-hidden="true" />}>
            <HousePage
              risk={risk}
              quotes={search.quotes}
              complete={search.phase === "complete"}
              calm={calm}
              sceneOk={sceneOk}
            />
          </Suspense>
        </div>
      )}
    </>
  );
}
