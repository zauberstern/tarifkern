import { t } from "../i18n";
import { hausratPerils, PATHS, STRESS_PERCENT } from "../kernel/lossModel";
import { AssumptionsView } from "../ui/AssumptionsView";
import { PageTitle } from "../ui/Shell";

const EXAMPLE = {
  sumInsuredCents: 3_900_000,
  rainClass: 2,
  burglariesPer100k: 100,
  elementarCovered: true,
  features: ["glasbruch", "fahrraddiebstahl"],
};

const LABELS: Record<string, { label: string; basis: string }> = {
  burglary: {
    label: t("Einbruchdiebstahl"),
    basis: t(
      "Häufigkeit aus der Kriminalstatistik Ihres Kreises (Beispiel: 100 Fälle je 100.000 Einwohner); Schaden 10 % der Summe",
    ),
  },
  water: { label: t("Leitungswasser"), basis: t("Annahme; Schaden 6 % der Summe") },
  fire: { label: t("Feuer"), basis: t("Annahme; Schaden 20 % der Summe, stark streuend") },
  storm: { label: t("Sturm und Hagel"), basis: t("Annahme; Schaden 3 % der Summe") },
  natural_hazard: {
    label: t("Elementarschäden"),
    basis: t("Annahme je Starkregenklasse (0,2 % bis 1,5 % im Jahr); nur wenn mitversichert"),
  },
  glass: { label: t("Glasbruch"), basis: t("Annahme; fester Betrag; nur wenn im Tarif enthalten") },
  bicycle: { label: t("Fahrraddiebstahl"), basis: t("Annahme; fester Betrag; nur wenn im Tarif enthalten") },
};

export function AssumptionsScreen() {
  const rows = hausratPerils(EXAMPLE).map((peril) => ({
    code: peril.code,
    label: LABELS[peril.code]?.label ?? peril.code,
    basis: LABELS[peril.code]?.basis ?? "",
    perYear: `${(peril.claimsPerYear * 100).toLocaleString("de-DE", { maximumFractionDigits: 2 })} %`,
    meanClaimCents: Math.round(peril.meanClaimCents),
  }));

  return (
    <>
      <PageTitle eyebrow={t("Modellannahmen")} title={t("Worauf die Empfehlung zur Selbstbeteiligung beruht")} />
      <AssumptionsView
        rows={rows}
        stressPercent={STRESS_PERCENT}
        paths={PATHS}
        exampleSumCents={EXAMPLE.sumInsuredCents}
      />
    </>
  );
}
