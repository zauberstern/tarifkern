import { Link, Navigate, useNavigate, useParams } from "react-router";
import type { RiskPayload } from "../transport/quoteSearch";
import { PageTitle } from "../ui/Shell";
import { TariffDetail } from "../ui/TariffDetail";
import { TIER } from "../ui/text";
import { toQuoteViews } from "./quoteViews";
import { choose } from "./ResultsScreen";
import { useQuoteSearch } from "./searchStore";
import { recallRisk } from "./session";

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

  if (view === undefined || quote === undefined) {
    return (
      <>
        <PageTitle
          eyebrow="Tarif"
          title={search.phase === "streaming" ? "Angebot wird geladen …" : "Dieses Angebot liegt nicht vor."}
          lead={search.phase === "streaming" ? "" : "Der Versicherer hat für Ihre Angaben kein Angebot abgegeben."}
        />
        <p className="mt-6 text-sm">
          <Link to="/vergleich" className="underline underline-offset-4">
            Zurück zum Vergleich
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      <p className="mb-4 text-sm">
        <Link to="/vergleich" className="underline underline-offset-4">
          Zurück zum Vergleich
        </Link>
      </p>
      <PageTitle eyebrow={`Hausrat · ${TIER[view.tier] ?? view.tier}`} title={view.carrierName} />
      <TariffDetail
        quote={view}
        onSelect={() => {
          choose(quote, risk);
          navigate("/abschluss");
        }}
      />
    </>
  );
}
