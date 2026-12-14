import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { PLACES, type PlaceId, verdictWord } from "../kernel/house";
import { ALTBAU } from "../kernel/houseLayout";
import { reportAdvisory } from "../transport/advisory";
import { type ChaosState, fetchChaos, setChaos } from "../transport/chaos";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { ChaosDrawer } from "../ui/ChaosDrawer";
import { formatCents } from "../ui/format";
import { compareLine, HouseCompare } from "../ui/HouseCompare";
import { HouseStills } from "../ui/HouseStills";
import { type HousePlace, HouseView } from "../ui/HouseView";
import { HouseYears } from "../ui/HouseYears";
import { QuoteList, type SortKey } from "../ui/QuoteList";
import { SceneBoundary } from "../ui/SceneBoundary";
import { buttonQuiet, PageTitle } from "../ui/Shell";
import { CARRIER, TIER } from "../ui/text";
import { OUTCOME } from "../ui/VerdictCard";
import { type View, ViewSwitch } from "../ui/ViewSwitch";
import stillsOutline from "./houseStills.json";
import { toQuoteViews } from "./quoteViews";
import { describeRisk } from "./riskText";
import { canShowScene, prefersCalm } from "./sceneSupport";
import { useQuoteSearch } from "./searchStore";
import { advisorySession, recallRisk, rememberSelection } from "./session";
import { useHouse } from "./useHouse";
import { useHouseYears } from "./useHouseYears";

/** Its own chunk: three.js is fetched only when the house is shown in 3D. */
const HouseScene = lazy(() => import("../ui/HouseScene"));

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
  const house = useHouse(risk, search.quotes, search.phase === "complete");
  const [scene, setScene] = useState(canShowScene);
  const [calm] = useState(prefersCalm);
  const shownQuote = search.quotes.find((q) => q.tariffId === house.tariffId);
  const years = useHouseYears(risk, shownQuote, house.enabled, calm);
  const [params, setParams] = useSearchParams();
  const hasHouse = risk.line === "hausrat" && search.phase !== "failed";
  const view: View = hasHouse && params.get("ansicht") === "haus" ? "haus" : "liste";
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
  const labels = Object.fromEntries(PLACES.map((p) => [p.id, p.label]));
  const tariffLabel = (id: string) => {
    const quote = search.quotes.find((q) => q.tariffId === id);
    return quote === undefined
      ? id
      : `${quote.carrierName} ${TIER[quote.tier] ?? quote.tier} · ${formatCents(quote.grossCents)}`;
  };
  const places: HousePlace[] = PLACES.map((place) => {
    const painted = house.painted[place.id];
    const title = painted.outcome === null ? null : (OUTCOME[painted.outcome]?.title ?? painted.outcome);
    const paid =
      painted.payoutCents !== null && (painted.tone === "good" || painted.tone === "wait")
        ? `, ${painted.outcome === "REDUCTION_POSSIBLE" ? "höchstens " : ""}${formatCents(painted.payoutCents)}`
        : "";
    return { ...place, tone: painted.tone, verdictText: title === null ? null : `${title}${paid}` };
  });
  const tones = Object.fromEntries(places.map((p) => [p.id, p.tone]));
  // In the picture each room says its verdict in a word, not only by colour.
  const words = Object.fromEntries(PLACES.map((p) => [p.id, verdictWord(house.painted[p.id].outcome)]));
  const stills = <HouseStills outline={stillsOutline} tones={tones} names={labels} verdicts={words} />;
  // The scene to play: the room just opened, or the claim the timeline just passed; latest wins.
  const cues = useRef(0);
  const [cue, setCue] = useState<{ place: string; at: number } | null>(null);
  const timelinePlace = years.play?.place ?? null;
  const timelineAt = years.play?.at ?? null;
  useEffect(() => {
    if (timelinePlace !== null && timelineAt !== null) {
      cues.current += 1;
      setCue({ place: timelinePlace, at: cues.current });
    }
  }, [timelinePlace, timelineAt]);
  const openPlace = (id: string) => {
    const place = PLACES.find((p) => p.id === id);
    if (place !== undefined) {
      house.open(place.id);
      cues.current += 1;
      setCue({ place: place.id, at: cues.current });
    }
  };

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
        eyebrow={describeRisk(risk).eyebrow}
        title={search.phase === "failed" ? "Der Vergleich ist gescheitert." : "Ihr Vergleich"}
        lead={describeRisk(risk).lead}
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

      {hasHouse ? <ViewSwitch value={view} onChange={setView} /> : null}

      {search.phase === "failed" ? (
        <div role="alert" className="mt-8 rounded-lg border border-bad/40 bg-bad/8 px-4 py-3 text-sm">
          <p className="text-bad">{search.error ?? "Unbekannter Fehler"}</p>
          <button type="button" onClick={() => setAttempt(attempt + 1)} className={`${buttonQuiet} mt-3`}>
            Erneut versuchen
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

      {view !== "haus" ? null : (
        <HouseView
          status={!house.enabled ? "waiting" : house.failed ? "failed" : house.ready ? "ready" : "loading"}
          places={places}
          compare={
            <HouseCompare
              tariffs={house.tariffIds.map((id) => ({ id, label: tariffLabel(id) }))}
              base={house.base}
              rival={house.rival}
              showing={house.showing}
              line={house.ready ? compareLine(house.compare, labels, formatCents) : ""}
              onBase={house.chooseBase}
              onRival={house.chooseRival}
              onToggle={house.toggle}
            />
          }
          selected={house.place}
          onSelect={openPlace}
          onClear={house.clear}
          verdict={house.verdict}
          asking={house.asking}
          problem={house.problem}
          after={
            <HouseYears
              status={years.failed ? "failed" : years.ready ? "ready" : "loading"}
              seed={years.seed.toString()}
              years={years.years}
              shownYears={years.shownYears}
              playing={years.playing}
              allShown={years.allShown}
              events={years.events.map((e) => ({
                ...e,
                place: PLACES.find((p) => p.id === e.place)?.label ?? "Zuhause",
              }))}
              unpricedEvents={years.unpriced}
              premiumCents={shownQuote?.grossCents ?? 0}
              landscape={years.landscape}
              onPlay={years.start}
              onScrub={years.scrub}
              onShowAll={years.showAll}
              onReroll={years.reroll}
            />
          }
          scene={
            !house.ready ? null : scene ? (
              <SceneBoundary fallback={stills}>
                <Suspense fallback={null}>
                  <HouseScene
                    layout={ALTBAU}
                    order={PLACES.map((p) => p.id)}
                    tones={tones}
                    labels={labels}
                    verdicts={words}
                    focus={house.place}
                    play={cue}
                    calm={calm}
                    onSelect={(id) => openPlace(id as PlaceId)}
                    onFallback={() => setScene(false)}
                  />
                </Suspense>
              </SceneBoundary>
            ) : (
              stills
            )
          }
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
