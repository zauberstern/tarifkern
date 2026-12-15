import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HOUSE_CLAIMS, type Painted, PLACES, type PlaceId, paint } from "../kernel/house";
import {
  type CoverDiff,
  canShowRival,
  cheaperEqual,
  defaultRival,
  diff,
  type TariffCover,
} from "../kernel/houseCompare";
import { householdValueCents } from "../kernel/houseStake";
import { ApiProblem } from "../transport/api";
import { assessClaim, assessScenarios, type ScenarioVerdict, type Verdict } from "../transport/clauses";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { problemText } from "../ui/text";
import { latestOnly } from "./latestOnly";
import { advisorySession } from "./session";

type Batch = Record<string, Record<string, ScenarioVerdict>>;

/**
 * The house for a finished Hausrat comparison: one batch colours all places for every
 * tariff; opening a place asks the single verdict, which the server puts on the record.
 * Two tariffs are in play: yours (base) and the one compared with it (rival, by default
 * the cheapest that pays at least as much in every room the household owns, else the
 * cheapest that pays the same for less); the house shows one at a time. Rooms the
 * household does not have are never lit, never counted and never compared.
 */
export function useHouse(risk: RiskPayload, quotes: readonly Quote[], complete: boolean, owned: ReadonlySet<PlaceId>) {
  const { sum, area, deductible } = risk;
  const enabled = complete && risk.line === "hausrat" && quotes.length > 0;
  const tariffIds = useMemo(
    () => [...quotes].sort((a, b) => a.grossCents - b.grossCents).map((q) => q.tariffId),
    [quotes],
  );
  const [batch, setBatch] = useState<Batch | null>(null);
  const [failed, setFailed] = useState(false);
  const [baseId, setBaseId] = useState<string | null>(null);
  /** undefined: follow the default rival; null: compare with nothing. */
  const [rivalId, setRivalId] = useState<string | null | undefined>(undefined);
  const [showing, setShowing] = useState<"base" | "rival">("base");
  const [place, setPlace] = useState<PlaceId | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Only the newest verdict request may answer (tariff toggled, room changed meanwhile). */
  const asked = useRef(latestOnly()).current;
  /** The tariff the open room's verdict was last asked for. */
  const askedFor = useRef<string | null>(null);
  const household = householdValueCents(risk.area);
  const contract = { sumInsuredCents: risk.sum, livingAreaSqm: risk.area, deductibleCents: risk.deductible };
  const tariffKey = enabled ? tariffIds.join(",") : "";

  useEffect(() => {
    if (tariffKey === "") {
      return;
    }
    let live = true;
    setFailed(false);
    assessScenarios(
      tariffKey.split(","),
      { sumInsuredCents: sum, livingAreaSqm: area, deductibleCents: deductible },
      Object.fromEntries(
        PLACES.map(({ id }) => [id, { ...HOUSE_CLAIMS[id], householdValueCents: householdValueCents(area) }]),
      ),
    ).then(
      (answer) => live && setBatch(answer.verdicts),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [tariffKey, sum, area, deductible]);

  const base = baseId !== null && tariffIds.includes(baseId) ? baseId : (tariffIds[0] ?? null);
  const covers = useMemo<TariffCover[]>(
    () =>
      batch === null
        ? []
        : quotes.map((q) => ({ id: q.tariffId, grossCents: q.grossCents, places: paint(batch[q.tariffId]) })),
    [batch, quotes],
  );
  const cover = (id: string | null) => covers.find((c) => c.id === id);
  const rival =
    rivalId === undefined
      ? base === null || covers.length === 0
        ? null
        : (defaultRival(base, covers, owned) ?? cheaperEqual(base, covers, owned))
      : rivalId !== null && rivalId !== base && tariffIds.includes(rivalId)
        ? rivalId
        : null;
  const shown = showing === "rival" && rival !== null ? rival : base;
  const paintedFor = useCallback(
    (id: string | null) => {
      const all = paint(id === null ? undefined : batch?.[id]);
      // A room the household does not have is neither lit nor dark: it is not in the picture's story.
      const none: Painted = { tone: "none", outcome: null, payoutCents: null };
      return Object.fromEntries(PLACES.map(({ id }) => [id, owned.has(id) ? all[id] : none])) as Record<
        PlaceId,
        Painted
      >;
    },
    [batch, owned],
  );
  const painted = useMemo(() => paintedFor(shown), [paintedFor, shown]);
  /** The tariff not shown now, in compare mode: the other half of each note. */
  const otherId = rival === null ? null : shown === rival ? base : rival;
  const otherPainted = useMemo(() => (otherId === null ? null : paintedFor(otherId)), [paintedFor, otherId]);
  const baseCover = cover(base);
  const rivalCover = cover(rival);
  const compare: CoverDiff | null =
    baseCover === undefined || rivalCover === undefined ? null : diff(baseCover, rivalCover, owned);

  const open = (next: PlaceId, forTariff: string | null = shown) => {
    // Another tariff for the same room keeps the old answer up until the new one is in,
    // so the page does not collapse and regrow under the reader.
    if (next !== place) {
      setVerdict(null);
    }
    setPlace(next);
    setProblem(null);
    askedFor.current = forTariff;
    if (forTariff === null) {
      asked.reset();
      return;
    }
    const request = asked.next();
    setAsking(true);
    const claim = HOUSE_CLAIMS[next];
    assessClaim(
      forTariff,
      {
        negligence: "keine",
        daysUnoccupied: 0,
        location: "wohnung",
        itemClass: "hausrat",
        circumstance: "keine",
        ...claim,
        householdValueCents: household,
        ...contract,
      },
      advisorySession(),
    )
      .then(
        (answer) => request.current() && setVerdict(answer),
        (error: unknown) =>
          request.current() &&
          setProblem(error instanceof ApiProblem ? problemText(error.errorCode) : problemText("NETWORK")),
      )
      .finally(() => request.current() && setAsking(false));
  };
  const reask = (tariff: string | null) => {
    if (place !== null) {
      open(place, tariff);
    }
  };
  const chooseBase = (next: string) => {
    setBaseId(next);
    setRivalId(undefined);
    setShowing("base");
    reask(next);
  };
  const chooseRival = (next: string | null) => {
    setRivalId(next);
    if (showing === "rival") {
      // The rival is gone, so the house goes back to your tariff; a later pick starts from there.
      if (next === null) {
        setShowing("base");
      }
      reask(next ?? base);
    }
  };
  const toggle = () => {
    const next = showing === "base" && rival !== null ? "rival" : "base";
    setShowing(next);
    reask(next === "rival" ? rival : base);
  };
  // The rival can vanish without the person choosing (rooms switched off, another base): the
  // house returns to your tariff, and a rival that appears later starts from there.
  const rivalGone = showing === "rival" && rival === null;
  useEffect(() => {
    if (rivalGone) {
      setShowing("base");
    }
  }, [rivalGone]);
  // The open room's proof is always for the tariff the house shows. The choices above ask again
  // themselves; this catches the tariff changing under the reader (the rival gone, or replaced,
  // after a room was switched off), so the panel never keeps the other tariff's verdict.
  useEffect(() => {
    if (place !== null && askedFor.current !== shown) {
      open(place, shown);
    }
  });
  const clear = useCallback(() => {
    asked.reset();
    setAsking(false);
    setPlace(null);
    setVerdict(null);
    setProblem(null);
  }, [asked]);

  return {
    enabled,
    ready: batch !== null,
    failed,
    tariffIds,
    base,
    rival,
    showing: shown === rival && rival !== null && showing === "rival" ? ("rival" as const) : ("base" as const),
    /** The tariff the house shows now. */
    tariffId: shown,
    painted,
    /** The other tariff of the pair, and what it pays per room; null without a comparison. */
    otherId,
    otherPainted,
    /** The compared tariff lights or darkens something the household owns, or costs less for the same. */
    canShow: canShowRival(compare),
    /** "off" when the person chose no comparison; null when no tariff is better. */
    compare: rivalId === null ? ("off" as const) : compare,
    place,
    verdict,
    asking,
    problem,
    open,
    chooseBase,
    chooseRival,
    toggle,
    clear,
  };
}
