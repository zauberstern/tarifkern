/** What the views show. The app layer maps server data onto these. */
export type ExplainNodeView = {
  code: string;
  amount: number;
  factorBp: number | null;
  source: string;
  children: ExplainNodeView[];
};
export type WarningView = { code: string; figures: Record<string, number> };

export type QuoteView = {
  tariffId: string;
  carrierName: string;
  tier: string;
  netCents: number;
  insuranceTaxCents: number;
  fireTaxCents: number;
  grossCents: number;
  deductibleCents: number;
  coverageScore: number;
  elementarCovered: boolean;
  features: string[];
  exclusions: string[];
  warnings: WarningView[];
  explain: ExplainNodeView;
  /** On the Pareto frontier of the quotes seen so far. */
  best: boolean;
  /** If not best: which tariff beats it, and on what. */
  beatenBy: { carrierName: string; tier: string; betterOn: string[] } | null;
};

export type DegradedView = { carrier: string; reason: string };
export type RainClass = 1 | 2 | 3 | 4;
