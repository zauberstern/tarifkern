import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import type { PlaceId } from "../kernel/house";
import {
  EVENT_SLOTS,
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
import { assessScenarios } from "../transport/clauses";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { fetchPlzFacts } from "../transport/reference";

/** Shown and used when the address names no seed. */
export const DEFAULT_SEED = 20_261_214n;
const YEAR_MS = 3_000;

type Run = { perils: ModelPeril[]; events: ClaimEvent[]; central: ClaimEvent[]; stressed: ClaimEvent[] };

/**
 * Ten simulated years for this household, played back on the house for the tariff shown.
 * The seed lives in the address (`?jahre=`), so a run can be shared and replays exactly.
 */
export function useHouseYears(risk: RiskPayload, quote: Quote | undefined, enabled: boolean, calm: boolean) {
  const [params, setParams] = useSearchParams();
  const seed = parseSeed(params.get("jahre")) ?? DEFAULT_SEED;
  const [run, setRun] = useState<Run | null>(null);
  const [verdicts, setVerdicts] = useState<Record<string, { outcome: string; payoutCents: number }> | null>(null);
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

  // What this tariff pays for each event: the rules decide, as for the rooms.
  useEffect(() => {
    if (tariffId === null || run === null) {
      return;
    }
    if (Object.keys(claims).length === 0) {
      setVerdicts({});
      return;
    }
    let live = true;
    // The previous tariff's answers stay until these arrive: same events, so nothing jumps.
    assessScenarios(
      [tariffId],
      { sumInsuredCents: sum, livingAreaSqm: area, deductibleCents: deductible },
      claims,
    ).then(
      (answer) => live && setVerdicts(answer.verdicts[tariffId] ?? {}),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [tariffId, run, claims, sum, area, deductible]);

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

  const settled: SettledEvent[] = run === null || verdicts === null ? [] : settle(run.events, verdicts);
  const visible = settled.filter((e) => e.year < shownYears);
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
    failed,
    seed,
    years: YEARS,
    shownYears,
    playing,
    events: visible.map((e) => ({
      ...e,
      place: run === null ? null : (PERIL_PLACE[run.perils[e.peril]?.code ?? ""] ?? null),
    })),
    allShown: shownYears >= YEARS,
    unpriced: run === null ? 0 : Math.max(0, run.events.length - EVENT_SLOTS),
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
