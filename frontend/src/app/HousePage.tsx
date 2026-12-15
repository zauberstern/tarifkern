import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "react-router";
import { HOUSE_CLAIMS, PLACES, type PlaceId, verdictWord } from "../kernel/house";
import { ALTBAU } from "../kernel/houseLayout";
import { type NoteCandidate, notesToShow, placeNotes } from "../kernel/houseNotes";
import { ownedParam, parseOwned } from "../kernel/houseOwned";
import { sceneLevel, stake } from "../kernel/houseStake";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { formatCents, formatEuros } from "../ui/format";
import { compareLine, HouseCompare } from "../ui/HouseCompare";
import { HouseLedger } from "../ui/HouseLedger";
import { type HouseNote, HouseNotes } from "../ui/HouseNotes";
import { HouseOwned } from "../ui/HouseOwned";
import type { NoteAnchors } from "../ui/HouseScene";
import { HouseStills } from "../ui/HouseStills";
import { type HousePlace, HouseView } from "../ui/HouseView";
import { HouseYears } from "../ui/HouseYears";
import { ledgerLine } from "../ui/houseLedgerLine";
import { captionText, otherNoteLine, placeNoteLines } from "../ui/houseNote";
import { SceneBoundary } from "../ui/SceneBoundary";
import { TIER, trapBody } from "../ui/text";
import { OUTCOME } from "../ui/VerdictCard";
import stillsOutline from "./houseStills.json";
import { useHouse } from "./useHouse";
import { useHouseYears } from "./useHouseYears";

/** Its own chunk: three.js is fetched only when the house is shown in 3D. */
const HouseScene = lazy(() => import("../ui/HouseScene"));

/** From here up, notes stand in the picture unasked; below, only the focused room's. */
const WIDE = "(min-width: 64rem)";
const subscribeWide = (change: () => void) => {
  const query = globalThis.matchMedia?.(WIDE);
  query?.addEventListener("change", change);
  return () => query?.removeEventListener("change", change);
};
const isWide = () => globalThis.matchMedia?.(WIDE).matches === true;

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
  /** In a note: the tier alone when both tariffs are one carrier's, else the carrier's first word and the tier. */
  const shortName = (id: string, beside: string | null) => {
    const quote = quotes.find((q) => q.tariffId === id);
    const next = quotes.find((q) => q.tariffId === beside);
    if (quote === undefined) {
      return id;
    }
    const tier = TIER[quote.tier] ?? quote.tier;
    return next?.carrierName === quote.carrierName ? tier : `${quote.carrierName.split(" ")[0]} ${tier}`;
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
  // What each owned room has at stake under the tariff shown, and what the other one pays.
  const stakes = Object.fromEntries(
    PLACES.map(({ id }) => [id, stake(HOUSE_CLAIMS[id], house.painted[id], risk.deductible)]),
  ) as Record<PlaceId, ReturnType<typeof stake>>;
  const levels = Object.fromEntries(PLACES.map(({ id }) => [id, owned.has(id) ? sceneLevel(stakes[id]) : 0])) as Record<
    PlaceId,
    number
  >;
  const diff = typeof house.compare === "object" ? house.compare : null;
  const otherPays = house.otherPainted;
  const comparing = diff !== null && otherPays !== null && house.otherId !== null;
  const changed = new Set<PlaceId>(diff === null ? [] : [...diff.improved, ...diff.worsened]);
  const grossOf = (id: string | null) => quotes.find((q) => q.tariffId === id)?.grossCents ?? 0;
  const paidOf = (id: PlaceId) => house.painted[id].payoutCents ?? 0;
  const noteOf = (id: PlaceId): string[] => {
    const lines = placeNoteLines(id, HOUSE_CLAIMS[id].peril, stakes[id]);
    if (!comparing || !changed.has(id)) {
      return lines;
    }
    const theirs = otherPays[id];
    return [
      ...lines,
      otherNoteLine(
        shortName(house.otherId ?? "", house.tariffId),
        theirs.payoutCents ?? 0,
        theirs.outcome === "REDUCTION_POSSIBLE",
        grossOf(house.otherId) - grossOf(house.tariffId),
      ),
    ];
  };
  const candidates: NoteCandidate[] = PLACES.filter(({ id }) => owned.has(id)).map(({ id }) => {
    const s = stakes[id];
    const gap = Math.max(s.amountCents - s.deductibleCents, 0) - paidOf(id);
    return {
      place: id,
      paid: s.kind === "paid",
      weightCents: comparing ? Math.abs((otherPays[id].payoutCents ?? 0) - paidOf(id)) : Math.max(gap, 0),
    };
  });
  const wide = useSyncExternalStore(subscribeWide, isWide, () => false);
  const [anchors, setAnchors] = useState<NoteAnchors | null>(null);
  const shownNotes: HouseNote[] =
    anchors === null
      ? []
      : notesToShow(candidates, changed, comparing, house.place, wide).flatMap((id) => {
          const at = anchors.notes[id];
          return at === undefined ? [] : [{ place: id, lines: noteOf(id), at }];
        });
  const notesLayer =
    anchors === null || shownNotes.length === 0 ? null : (
      <HouseNotes
        notes={shownNotes}
        box={anchors.box}
        labels={anchors.labels}
        rooms={anchors.rooms}
        objects={anchors.objects}
        arrange={placeNotes}
      />
    );
  const caption = house.ready ? captionText(house.compare, tariffName(house.rival ?? "")) : null;
  const trap = shownQuote?.warnings.find((w) => w.code === "UNDERINSURANCE");
  const dimmed = PLACES.some(({ id }) => owned.has(id) && levels[id] > 0 && levels[id] < 1);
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
    return {
      ...place,
      tone: painted.tone,
      verdictText: title === null ? null : `${title}${paid}`,
      ...(painted.outcome === null ? {} : { note: noteOf(place.id) }),
    };
  });
  const tones = Object.fromEntries(places.map((p) => [p.id, p.tone]));
  // In the picture each room says its verdict in a word, not only by colour.
  const words = Object.fromEntries(
    PLACES.map((p) => [p.id, owned.has(p.id) ? verdictWord(house.painted[p.id].outcome) : "nicht genutzt"]),
  );
  const stills = (
    <HouseStills outline={stillsOutline} tones={tones} names={labels} verdicts={words} onAnchors={setAnchors} />
  );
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
      // A room the household does not have plays no scene: there is nothing of theirs to lose.
      if (owned.has(place.id)) {
        cues.current += 1;
        setCue({ place: place.id, at: cues.current });
      }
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
      caption={
        caption === null && trap === undefined ? null : (
          <div className="grid gap-1 text-sm">
            {caption === null ? null : (
              <p data-testid="compare-caption" className="font-medium">
                {caption}
              </p>
            )}
            {trap === undefined ? null : (
              <p data-testid="house-trap" className="text-wait">
                {trapBody(trap.code, trap.figures)}
              </p>
            )}
          </div>
        )
      }
      legendNotes={[
        "Beträge: Beispielschaden je Raum",
        ...(dimmed ? ["Gedämpftes Licht: der Tarif zahlt nur einen Teil"] : []),
      ]}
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
          <>
            <SceneBoundary fallback={stills}>
              <Suspense fallback={null}>
                <HouseScene
                  layout={ALTBAU}
                  order={PLACES.map((p) => p.id)}
                  tones={tones}
                  levels={levels}
                  unused={PLACES.filter((p) => !owned.has(p.id)).map((p) => p.id)}
                  labels={labels}
                  verdicts={words}
                  focus={house.place}
                  play={cue}
                  calm={calm}
                  onSelect={(id) => openPlace(id as PlaceId)}
                  onFallback={() => {
                    setAnchors(null);
                    setScene(false);
                  }}
                  onAnchors={setAnchors}
                />
              </Suspense>
            </SceneBoundary>
            {notesLayer}
          </>
        ) : (
          <>
            {stills}
            {notesLayer}
          </>
        )
      }
    />
  );
}
