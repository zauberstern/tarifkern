import { useState } from "react";
import { ApiProblem } from "../transport/api";
import { assessClaim, type ClauseHit, searchClauses, type Verdict } from "../transport/clauses";
import type { RiskPayload } from "../transport/quoteSearch";
import type { ProverFacts } from "../ui/ClauseProver";
import { problemText } from "../ui/text";
import { advisorySession } from "./session";

/** Verdicts and clause search for one tariff, with the contract the comparison was run for. */
export function useClauseProver(tariffId: string, risk: RiskPayload, deductibleCents: number) {
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [hits, setHits] = useState<ClauseHit[] | null>(null);

  const ask = (facts: ProverFacts) => {
    setAsking(true);
    setProblem(null);
    assessClaim(
      tariffId,
      { ...facts, sumInsuredCents: risk.sum, livingAreaSqm: risk.area, deductibleCents },
      advisorySession(),
    )
      .then(setVerdict, (error: unknown) => {
        setVerdict(null);
        setProblem(error instanceof ApiProblem ? problemText(error.errorCode) : problemText("NETWORK"));
      })
      .finally(() => setAsking(false));
  };
  const search = (query: string) => {
    searchClauses(risk.line, tariffId, query).then(
      (found) => setHits(found.hits),
      () => setHits([]),
    );
  };

  return { verdict, asking, problem, hits, ask, search };
}
