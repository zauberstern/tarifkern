import { api } from "./api";

export type ClaimFacts = {
  peril: string;
  amountCents: number;
  householdValueCents?: number;
  negligence: string;
  daysUnoccupied: number;
  location: string;
  itemClass: string;
  circumstance: string;
};
export type ContractFacts = { sumInsuredCents: number; livingAreaSqm: number; deductibleCents: number };

export type VerdictStep = {
  ruleId: string;
  type: string;
  figure: string | null;
  beforeCents: number;
  afterCents: number;
};
export type VerdictCitation = {
  ruleId: string;
  clauseId: string;
  document: string;
  sectionRef: string;
  quote: string;
  text: string;
};
export type Verdict = {
  tariffId: string;
  peril: string;
  outcome: "COVERED" | "LIMITED" | "REDUCTION_POSSIBLE" | "NOT_COVERED" | "UNDETERMINED";
  claimedCents: number;
  payoutCents: number;
  deductibleAppliedCents: number;
  reductions: VerdictStep[];
  ruleChain: string[];
  citations: VerdictCitation[];
};
export type ClauseHit = { clauseId: string; document: string; sectionRef: string; text: string; score: number };

/** The verdict goes on the advisory record of `sessionId`; the server records it, not the browser. */
export const assessClaim = (tariffId: string, facts: ClaimFacts & ContractFacts, sessionId: string): Promise<Verdict> =>
  api("POST", `/api/v1/tariffs/${encodeURIComponent(tariffId)}/verdicts`, {
    body: facts,
    headers: { "Advisory-Session": sessionId },
  });

export const searchClauses = (
  line: string,
  tariffId: string,
  q: string,
): Promise<{ query: string; hits: ClauseHit[] }> =>
  api("GET", `/api/v1/clauses?${new URLSearchParams({ line, tariff: tariffId, q })}`);
