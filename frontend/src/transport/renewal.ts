import { api } from "./api";

export type Renewal = {
  currentCents: number;
  renewedCents: number;
  changeBasisPoints: number;
  fromYear: number;
  toYear: number;
  factorFrom: number;
  factorTo: number;
  sourceQuality: "primary" | "secondary";
  sourceUrl: string;
  citations: { clauseId: string; document: string; sectionRef: string; quote: string }[];
};

export const fetchRenewal = (premiumCents: number): Promise<Renewal> =>
  api("GET", `/api/v1/renewals/wohngebaeude?${new URLSearchParams({ premiumCents: String(premiumCents) })}`);
