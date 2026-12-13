import { useEffect, useState } from "react";
import { valueMenuInWorker } from "../kernel/advisorClient";
import type { ValuedOption } from "../kernel/deductibleAdvice";
import { hausratPerils } from "../kernel/lossModel";
import type { Quote, RiskPayload } from "../transport/quoteSearch";
import { fetchPlzFacts } from "../transport/reference";

export type Advice = { kind: "loading" } | { kind: "ready"; options: ValuedOption[] } | { kind: "unavailable" };

/**
 * Values the tariff's deductible menu for this household: public facts for
 * the postal code, the loss model, then the simulation in the worker.
 * Pass the quote object from the search store: its identity is stable.
 */
export function useDeductibleAdvice(quote: Quote | undefined, risk: RiskPayload): Advice {
  const [advice, setAdvice] = useState<Advice>({ kind: "loading" });

  useEffect(() => {
    if (quote === undefined || quote.deductibleMenu.length < 2) {
      setAdvice(quote === undefined ? { kind: "loading" } : { kind: "unavailable" });
      return;
    }
    let live = true;
    setAdvice({ kind: "loading" });
    fetchPlzFacts(risk.plz)
      .then((facts) =>
        valueMenuInWorker(
          hausratPerils({
            sumInsuredCents: risk.sum,
            rainClass: facts.rainClass,
            burglariesPer100k: facts.burglariesPer100k,
            elementarCovered: quote.elementarCovered,
            features: quote.features,
          }),
          quote.deductibleMenu,
        ),
      )
      .then(
        (options) => live && setAdvice({ kind: "ready", options }),
        () => live && setAdvice({ kind: "unavailable" }),
      );
    return () => {
      live = false;
    };
  }, [quote, risk.plz, risk.sum]);

  return advice;
}
