import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { t } from "../i18n";
import { breakEvenYears, recommend, totalCostCents } from "../kernel/deductibleAdvice";
import type { RiskPayload } from "../transport/quoteSearch";
import { ClauseProver } from "../ui/ClauseProver";
import { type AdvisorRow, type BreakEven, DeductibleAdvisor } from "../ui/DeductibleAdvisor";
import { RenewalAudit } from "../ui/RenewalAudit";
import { PageTitle } from "../ui/Shell";
import { TariffDetail } from "../ui/TariffDetail";
import { LINE, tierName } from "../ui/text";
import { toQuoteViews } from "./quoteViews";
import { choose } from "./ResultsScreen";
import { useQuoteSearch } from "./searchStore";
import { recallRisk, rememberRisk } from "./session";
import { useClauseProver } from "./useClauseProver";
import { useDeductibleAdvice } from "./useDeductibleAdvice";
import { useRenewal } from "./useRenewal";

export function TariffScreen() {
  const risk = recallRisk();
  return risk === null ? <Navigate to="/" replace /> : <Tariff risk={risk} />;
}

function Tariff({ risk }: { risk: RiskPayload }) {
  const { tariffId } = useParams();
  const navigate = useNavigate();
  const search = useQuoteSearch(risk);
  const view = toQuoteViews(search.quotes, "price", false).find((q) => q.tariffId === tariffId);
  const quote = search.quotes.find((q) => q.tariffId === tariffId);
  // The loss model behind the advice is the Hausrat one (docs/assumptions.md).
  const advice = useDeductibleAdvice(risk.line === "hausrat" ? quote : undefined, risk);
  const [caution, setCaution] = useState(50);
  const renewal = useRenewal(risk.line === "wohngebaeude" && quote !== undefined ? quote.grossCents : null);
  const prover = useClauseProver(tariffId ?? "", risk, quote?.deductibleCents ?? risk.deductible);

  const options = advice.kind === "ready" ? advice.options : [];
  const recommended = recommend(options, caution);
  const rows: AdvisorRow[] = options.map((option) => ({
    ...option,
    totalCents: totalCostCents(option, caution),
    recommended: option.deductibleCents === recommended?.deductibleCents,
    current: option.deductibleCents === quote?.deductibleCents,
  }));
  const breakEvens: BreakEven[] = options.slice(1).map((higher, i) => {
    const lower = options[i] ?? higher;
    return {
      fromCents: lower.deductibleCents,
      toCents: higher.deductibleCents,
      savingCents: lower.grossCents - higher.grossCents,
      years: breakEvenYears(lower, higher),
    };
  });

  if (view === undefined || quote === undefined) {
    return (
      <>
        <PageTitle
          eyebrow={t("Tarif")}
          title={search.phase === "streaming" ? t("Angebot wird geladen …") : t("Dieses Angebot liegt nicht vor.")}
          lead={search.phase === "streaming" ? "" : t("Der Versicherer hat für Ihre Angaben kein Angebot abgegeben.")}
        />
        <p className="mt-6 text-sm">
          <Link to="/vergleich" className="underline underline-offset-4">
            {t("Zurück zum Vergleich")}
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      <p className="mb-4 text-sm">
        <Link to="/vergleich" className="underline underline-offset-4">
          {t("Zurück zum Vergleich")}
        </Link>
      </p>
      <PageTitle
        eyebrow={`${LINE[risk.line] ?? risk.line} · ${tierName(view.tier)}`}
        title={view.carrierName}
        lead={t("Wie sich der Preis zusammensetzt, was die Bedingungen abdecken und wo sie Lücken haben.")}
      />
      <TariffDetail
        quote={view}
        advisor={
          risk.line !== "hausrat" ? null : (
            <DeductibleAdvisor
              state={advice.kind}
              rows={rows}
              breakEvens={breakEvens}
              caution={caution}
              onCaution={setCaution}
              onRequote={(deductibleCents) => {
                rememberRisk({ ...risk, deductible: deductibleCents });
                navigate("/vergleich");
              }}
            />
          )
        }
        prover={
          risk.line === "hausrat" ? (
            <ClauseProver
              verdict={prover.verdict}
              asking={prover.asking}
              problem={prover.problem}
              onAsk={prover.ask}
              hits={prover.hits}
              onSearch={prover.search}
            />
          ) : risk.line === "wohngebaeude" ? (
            <RenewalAudit renewal={renewal.renewal} state={renewal.state} />
          ) : null
        }
        onSelect={() => {
          choose(quote, risk, recommended?.deductibleCents);
          navigate("/abschluss");
        }}
      />
    </>
  );
}
