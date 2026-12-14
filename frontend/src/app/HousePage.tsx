import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { PLACES, type PlaceId, verdictWord } from "../kernel/house";
import { ALTBAU } from "../kernel/houseLayout";
import { ownedParam, parseOwned } from "../kernel/houseOwned";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { formatCents, formatEuros } from "../ui/format";
import { compareLine, HouseCompare } from "../ui/HouseCompare";
import { HouseLedger } from "../ui/HouseLedger";
import { HouseOwned } from "../ui/HouseOwned";
import { HouseStills } from "../ui/HouseStills";
import { type HousePlace, HouseView } from "../ui/HouseView";
import { HouseYears } from "../ui/HouseYears";
import { ledgerLine } from "../ui/houseLedgerLine";
import { SceneBoundary } from "../ui/SceneBoundary";
import { TIER } from "../ui/text";
import { OUTCOME } from "../ui/VerdictCard";
import stillsOutline from "./houseStills.json";
import { useHouse } from "./useHouse";
import { useHouseYears } from "./useHouseYears";

/** Its own chunk: three.js is fetched only when the house is shown in 3D. */
const HouseScene = lazy(() => import("../ui/HouseScene"));

/** "Ihr Zuhause": the cut-away house, the compare controls, the ten years and the stills fallback. */
export default function HousePage({
  risk,
  quotes,
  complete,
  calm,
  sceneOk,
}: {
  risk: RiskPayload;
  quotes: readonly Quote[];
  /** The comparison has finished streaming; the house waits for it. */
  complete: boolean;
  calm: boolean;
  sceneOk: boolean;
}) {
  const [params, setParams] = useSearchParams();
  // The switches answer at once; the address follows, so a reload or a shared link keeps them.
  const [owned, setOwnedState] = useState(() => parseOwned(params.get("hat")));
  const house = useHouse(risk, quotes, complete, owned);
  const setOwned = (id: string, on: boolean) => {
    const next = new Set(owned);
    if (on) {
      next.add(id as PlaceId);
    } else {
      next.delete(id as PlaceId);
    }
    setOwnedState(next);
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        const param = ownedParam(next);
        if (param === null) {
          updated.delete("hat");
        } else {
          updated.set("hat", param);
        }
        return updated;
      },
      { replace: true },
    );
  };
  const [scene, setScene] = useState(sceneOk);
  const shownQuote = quotes.find((q) => q.tariffId === house.tariffId);
  // Both tariffs in play are priced for every event: the shown one and the other one.
  const other = house.rival === null ? null : house.tariffId === house.rival ? house.base : house.rival;
  const years = useHouseYears(risk, shownQuote, other, house.enabled, calm, owned);
  const labels = Object.fromEntries(PLACES.map((p) => [p.id, p.label]));
  const tariffName = (id: string) => {
    const quote = quotes.find((q) => q.tariffId === id);
    return quote === undefined ? id : `${quote.carrierName} ${TIER[quote.tier] ?? quote.tier}`;
  };
  const tariffLabel = (id: string) => {
    const quote = quotes.find((q) => q.tariffId === id);
    return quote === undefined
      ? id
      : `${quote.carrierName} ${TIER[quote.tier] ?? quote.tier} · ${formatCents(quote.grossCents)}`;
  };
  // The ledger is for the last complete pair, base first; a new pair replaces it when it is in.
  const ledgerColumns = [...years.pair]
    .sort((x, y) => Number(y === house.base) - Number(x === house.base))
    .flatMap((id) => {
      const quote = quotes.find((q) => q.tariffId === id);
      const col = quote === undefined ? null : years.column(id, quote.grossCents);
      return quote === undefined || col === null ? [] : [{ label: tariffName(id), col }];
    });
  const places: HousePlace[] = PLACES.map((place) => {
    const painted = house.painted[place.id];
    if (!owned.has(place.id)) {
      return { ...place, tone: painted.tone, verdictText: "nicht genutzt", unused: true };
    }
    const title = painted.outcome === null ? null : (OUTCOME[painted.outcome]?.title ?? painted.outcome);
    const paid =
      painted.payoutCents !== null && (painted.tone === "good" || painted.tone === "wait")
        ? `, ${painted.outcome === "REDUCTION_POSSIBLE" ? "höchstens " : ""}${formatCents(painted.payoutCents)}`
        : "";
    return { ...place, tone: painted.tone, verdictText: title === null ? null : `${title}${paid}` };
  });
  const tones = Object.fromEntries(places.map((p) => [p.id, p.tone]));
  // In the picture each room says its verdict in a word, not only by colour.
  const words = Object.fromEntries(
    PLACES.map((p) => [p.id, owned.has(p.id) ? verdictWord(house.painted[p.id].outcome) : "nicht genutzt"]),
  );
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

  return (
    <HouseView
      status={!house.enabled ? "waiting" : house.failed ? "failed" : house.ready ? "ready" : "loading"}
      places={places}
      compare={
        <>
          <HouseOwned owned={owned} onChange={setOwned} />
          <HouseCompare
            tariffs={house.tariffIds.map((id) => ({ id, label: tariffLabel(id) }))}
            base={house.base}
            rival={house.rival}
            showing={house.showing}
            canShow={house.canShow}
            line={
              house.ready
                ? compareLine(house.compare, labels, formatEuros, {
                    base: tariffName(house.base ?? ""),
                    rival: tariffName(house.rival ?? ""),
                  })
                : ""
            }
            onBase={house.chooseBase}
            onRival={house.chooseRival}
            onToggle={house.toggle}
          />
        </>
      }
      selected={house.place}
      onSelect={openPlace}
      onClear={house.clear}
      verdict={house.verdict}
      asking={house.asking}
      problem={house.problem}
      after={
        <>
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
            landscape={years.landscape}
            onPlay={years.start}
            onScrub={years.scrub}
            onShowAll={years.showAll}
            onReroll={years.reroll}
          />
          {years.ready && ledgerColumns.length > 0 ? (
            <HouseLedger
              columns={ledgerColumns}
              line={ledgerLine(
                ledgerColumns[0] as (typeof ledgerColumns)[0],
                ledgerColumns[1] ?? null,
                years.shownYears,
              )}
              seed={years.seed.toString()}
            />
          ) : null}
        </>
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
  );
}
