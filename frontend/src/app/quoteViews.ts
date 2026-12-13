import { rankVectors } from "../kernel/pareto";
import type { Quote } from "../transport/quoteSearch";
import type { SortKey } from "../ui/QuoteList";
import type { QuoteView } from "../ui/types";

/**
 * Ranks the quotes seen so far in the browser (same algorithm as the
 * server, ADR 0011) and puts them in display order.
 */
export function toQuoteViews(quotes: readonly Quote[], sort: SortKey, onlyBest: boolean): QuoteView[] {
  const skyline = rankVectors(
    quotes.map((q) => ({
      id: q.tariffId,
      v: [q.grossCents, -q.coverageScore, q.warnings.length, q.deductibleCents] as const,
    })),
  );
  const best = new Set(skyline.frontier);
  const byId = new Map(quotes.map((q) => [q.tariffId, q]));
  const beatenBy = new Map(skyline.dominated.map((d) => [d.tariffId, d]));

  const views = quotes.map((quote): QuoteView => {
    const loss = beatenBy.get(quote.tariffId);
    const winner = loss === undefined ? undefined : byId.get(loss.by);
    return {
      ...quote,
      best: best.has(quote.tariffId),
      beatenBy:
        loss === undefined || winner === undefined
          ? null
          : { carrierName: winner.carrierName, tier: winner.tier, betterOn: loss.betterOn },
    };
  });

  const shown = onlyBest ? views.filter((v) => v.best) : views;
  const byPrice = (a: QuoteView, b: QuoteView) => a.grossCents - b.grossCents || (a.tariffId < b.tariffId ? -1 : 1);
  return shown.sort(sort === "coverage" ? (a, b) => b.coverageScore - a.coverageScore || byPrice(a, b) : byPrice);
}
