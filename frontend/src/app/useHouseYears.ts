import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import type { PlaceId } from "../kernel/house";
import { type LedgerColumn, ledger } from "../kernel/houseLedger";
import { householdValueCents } from "../kernel/houseStake";
import {
  chunk,
  eventClaims,
  houseYearPerils,
  PERIL_PLACE,
  parseSeed,
  retainedPerYear,
  type SettledEvent,
  settle,
  summarise,
  YEARS,
} from "../kernel/houseYears";
import { type ClaimEvent, loadKernel, simulateYears } from "../kernel/kernel";
import { FLAT, type ModelPeril, PATHS, SEED, stressed } from "../kernel/lossModel";
import { assessScenarios, type ScenarioClaim, type ScenarioVerdict } from "../transport/clauses";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { fetchPlzFacts } from "../transport/reference";
import { latestOnly } from "./latestOnly";

/** Shown and used when the address names no seed. */
export const DEFAULT_SEED = 20_261_214n;
const YEAR_MS = 3_000;

type Verdicts = Record<string, { outcome: string; payoutCents: number }>;
type Run = { perils: ModelPeril[]; events: ClaimEvent[]; central: ClaimEvent[]; stressed: ClaimEvent[] };

/**
 * Ten simulated years for this household, played back on the house for the tariff shown.
 * The seed lives in the address (`?jahre=`), so a run can be shared and replays exactly.
 * Every event is priced for the shown tariff `quote` and for `rival` (the other tariff in
 * play, or null), in batches of seven. Events in rooms the household does not own are left out.
 */
export function useHouseYears(
  risk: RiskPayload,
  quote: Quote | undefined,
  rival: string | null,
  enabled: boolean,
  calm: boolean,
  owned: ReadonlySet<PlaceId>,
) {
  const [params, setParams] = useSearchParams();
  const seed = parseSeed(params.get("jahre")) ?? DEFAULT_SEED;
  const [run, setRun] = useState<Run | null>(null);
  /** The last complete answer: the tariffs it covers, and the one that was shown when it was asked. */
  const [answered, setAnswered] = useState<{ shown: string; byTariff: Record<string, Verdicts> } | null>(null);
  const asked = useRef(latestOnly()).current;
  const [failed, setFailed] = useState(false);
  const [shownYears, setShownYears] = useState(0);
  const [playing, setPlaying] = useState(false);
  const { plz, sum, area, deductible } = risk;

  // The events depend on the household and the seed only, never on the tariff.
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let live = true;
    setRun(null);
    // Other events: answers for the old ones would not fit.
    setAnswered(null);
    setShownYears(0);
    setPlaying(false);
    Promise.all([fetchPlzFacts(plz), loadKernel()])
      .then(([facts]) => {
        const perils = houseYearPerils({
          sumInsuredCents: sum,
          rainClass: facts.rainClass,
          burglariesPer100k: facts.burglariesPer100k,
        });
        // The long run uses the advisor's fixed seed and path count, so it is the same on every device.
        return {
          perils,
          events: simulateYears(seed, perils, YEARS),
          central: simulateYears(SEED, perils, PATHS),
          stressed: simulateYears(SEED, stressed(perils), PATHS),
        };
      })
      .then(
        (next) => live && setRun(next),
        () => live && setFailed(true),
      );
    return () => {
      live = false;
    };
  }, [enabled, plz, sum, seed]);

  const tariffId = quote?.tariffId ?? null;
  const claims = useMemo(() => (run === null ? {} : eventClaims(run.events, run.perils)), [run]);
  // The same pair, shown either way round, is asked once.
  const idKey = tariffId === null ? "" : [...new Set([tariffId, rival ?? tariffId])].sort().join(",");

  // What each tariff pays for each event: the rules decide, as for the rooms.
  useEffect(() => {
    if (idKey === "" || run === null) {
      return;
    }
    const ids = idKey.split(",");
    const entries = Object.entries(claims).map(([key, claim]): [string, ScenarioClaim] => [
      key,
      { ...claim, householdValueCents: householdValueCents(area) },
    ]);
    if (entries.length === 0) {
      setAnswered({ shown: tariffId ?? "", byTariff: Object.fromEntries(ids.map((id) => [id, {}])) });
      return;
    }
    const request = asked.next();
    const contract = { sumInsuredCents: sum, livingAreaSqm: area, deductibleCents: deductible };
    // The last complete answers stay up until these arrive (same events), then swap: nothing jumps.
    Promise.all(chunk(entries).map((part) => assessScenarios(ids, contract, part))).then(
      (answers) => {
        if (!request.current()) {
          return;
        }
        const merged: Record<string, Verdicts> = Object.fromEntries(ids.map((id) => [id, {}]));
        for (const answer of answers) {
          for (const id of ids) {
            Object.assign(merged[id] ?? {}, answer.verdicts[id] as Record<string, ScenarioVerdict> | undefined);
          }
        }
        setAnswered({ shown: tariffId ?? "", byTariff: merged });
      },
      () => request.current() && setFailed(true),
    );
    return () => asked.reset();
  }, [idKey, tariffId, run, claims, sum, area, deductible, asked]);
  const verdicts =
    answered === null || tariffId === null
      ? null
      : (answered.byTariff[tariffId] ?? answered.byTariff[answered.shown] ?? null);

  // The long run for this tariff: what the household carries itself on average and in a bad year,
  // uncovered losses included. Same seed for every tariff, so tariffs differ only by their cover.
  const landscape = useMemo(() => {
    if (run === null || quote === undefined) {
      return null;
    }
    const covered = (code: string) =>
      code === "natural_hazard"
        ? quote.elementarCovered
        : code in FLAT
          ? quote.features.includes(FLAT[code as keyof typeof FLAT].feature)
          : true;
    const kept = (events: readonly ClaimEvent[]) =>
      summarise(retainedPerYear(events, run.perils, PATHS, covered, quote.deductibleCents));
    return { expectedCents: kept(run.central).meanCents, badYearCents: kept(run.stressed).worst5Cents };
  }, [run, quote]);

  useEffect(() => {
    if (!playing) {
      return;
    }
    if (shownYears >= YEARS) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setShownYears((n) => n + 1), YEAR_MS);
    return () => clearTimeout(timer);
  }, [playing, shownYears]);

  const placeOf = (e: ClaimEvent) => (run === null ? null : (PERIL_PLACE[run.perils[e.peril]?.code ?? ""] ?? null));
  const settled: SettledEvent[] = run === null || verdicts === null ? [] : settle(run.events, verdicts);
  // What happens in a room the household does not have never reaches it.
  const hasRoom = (e: ClaimEvent) => {
    const place = placeOf(e);
    return place === null || owned.has(place);
  };
  const visible = settled.filter((e) => e.year < shownYears && hasRoom(e));
  const latest = visible.at(-1);
  // The scene plays the latest event's scene when the timeline just passed it, by playback or by hand.
  const latestPlace =
    latest !== undefined && latest.year === shownYears - 1 && run !== null
      ? (PERIL_PLACE[run.perils[latest.peril]?.code ?? ""] ?? null)
      : null;
  const play: { place: PlaceId; at: number } | null =
    calm || latestPlace === null ? null : { place: latestPlace, at: shownYears };

  return {
    ready: run !== null && verdicts !== null,
    /** The tariffs the money below is for: the last complete answer. */
    pair: answered === null ? [] : Object.keys(answered.byTariff),
    failed,
    seed,
    years: YEARS,
    shownYears,
    playing,
    events: visible.map((e) => ({
      ...e,
      place: placeOf(e),
    })),
    allShown: shownYears >= YEARS,
    /** The money of the years shown so far under one tariff, or null while its verdicts are out. */
    column: (id: string, grossCents: number): LedgerColumn | null =>
      run === null || answered?.byTariff[id] === undefined
        ? null
        : ledger(run.events, run.perils, answered.byTariff[id], grossCents, shownYears, owned),
    landscape,
    play,
    /** Drag to a year: the events up to it, paid as the shown tariff pays them. */
    scrub: (year: number) => {
      setPlaying(false);
      setShownYears(Math.max(0, Math.min(YEARS, Math.round(year))));
    },
    start: () => {
      if (calm) {
        setShownYears(YEARS);
        return;
      }
      setShownYears(0);
      setPlaying(true);
    },
    showAll: () => {
      setPlaying(false);
      setShownYears(YEARS);
    },
    reroll: () => {
      const next = BigInt(Math.floor(Math.random() * 1_000_000_000));
      setParams(
        (current) => {
          current.set("jahre", next.toString());
          return current;
        },
        { replace: true },
      );
    },
  };
}
