import { useState } from "react";
import { useNavigate } from "react-router";
import { t } from "../i18n";
import type { RiskPayload } from "../transport/quoteSearch";
import { type IntakeErrors, IntakeForm, type IntakeLine, type IntakeValues } from "../ui/IntakeForm";
import { PageTitle } from "../ui/Shell";
import { recallRisk, rememberRisk } from "./session";
import { usePlzTable } from "./usePlzTable";

/** Most tariffs waive the underinsurance deduction from 650 EUR per m². */
const WAIVER_CENTS_PER_SQM = 65_000;

/** The deductible menus of the catalogue, per line (seed/static/01_carrier_tariffs.sql). */
const DEDUCTIBLES: Record<IntakeLine, readonly number[]> = {
  hausrat: [0, 15_000, 30_000, 50_000],
  wohngebaeude: [0, 25_000, 50_000, 100_000, 250_000],
  privathaftpflicht: [0, 15_000, 25_000],
};
const MIN_AREA: Record<IntakeLine, number> = { hausrat: 10, wohngebaeude: 30, privathaftpflicht: 0 };
const COVERS = [500_000_000, 1_000_000_000, 2_000_000_000, 5_000_000_000] as const;

const EYEBROW: Record<IntakeLine, string> = {
  hausrat: t("Hausratversicherung"),
  wohngebaeude: t("Wohngebäudeversicherung"),
  privathaftpflicht: t("Privathaftpflichtversicherung"),
};

const EMPTY: IntakeValues = {
  line: "hausrat",
  plz: "",
  area: "",
  sumEuro: "",
  deductibleCents: 0,
  claims: 0,
  elementar: true,
  buildYear: "1979bis2000",
  household: "paar",
  coverCents: 1_000_000_000,
};

const initial = (): IntakeValues => {
  const risk = recallRisk();
  if (risk === null) {
    return EMPTY;
  }
  const base = { ...EMPTY, line: risk.line, deductibleCents: risk.deductible, claims: risk.claims };
  switch (risk.line) {
    case "hausrat":
      return {
        ...base,
        plz: risk.plz,
        area: String(risk.area),
        sumEuro: String(risk.sum / 100),
        elementar: risk.elementar,
      };
    case "wohngebaeude":
      return { ...base, plz: risk.plz, area: String(risk.area), buildYear: risk.variant, elementar: risk.elementar };
    case "privathaftpflicht":
      return { ...base, household: risk.variant, coverCents: risk.sum };
  }
};

export function IntakeScreen() {
  const navigate = useNavigate();
  const plzTable = usePlzTable();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<IntakeErrors>({});

  const line = values.line;
  const area = Number(values.area);
  const sumCents = Number(values.sumEuro) * 100;
  const rain = values.plz.length < 5 || plzTable === null ? null : (plzTable.get(values.plz) ?? "unknown");
  const requiredCents = line === "hausrat" && area >= 10 ? area * WAIVER_CENTS_PER_SQM : 0;
  const recommended = values.sumEuro !== "" && requiredCents > 0 && sumCents < requiredCents ? requiredCents : null;

  const change = (next: IntakeValues) => {
    // A deductible from another line's menu is not on offer here.
    const menu = DEDUCTIBLES[next.line];
    setValues(menu.includes(next.deductibleCents) ? next : { ...next, deductibleCents: 0 });
    if (next.line !== values.line) {
      setErrors({});
    }
  };

  const submit = () => {
    const found: IntakeErrors = {};
    if (line !== "privathaftpflicht") {
      if (!/^\d{5}$/.test(values.plz)) {
        found.plz = t("Bitte fünf Ziffern eingeben.");
      } else if (rain === "unknown") {
        found.plz = t("Diese Postleitzahl ist nicht vergeben.");
      }
      if (!(area >= MIN_AREA[line] && area <= 1000)) {
        found.area = t("Bitte {min} bis 1.000 m² angeben.", { min: MIN_AREA[line] });
      }
    }
    if (line === "hausrat" && !(sumCents >= 500_000 && sumCents <= 100_000_000)) {
      found.sumEuro = t("Bitte 5.000 bis 1.000.000 Euro angeben.");
    }
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    const common = { deductible: values.deductibleCents, claims: values.claims };
    const risk: RiskPayload =
      line === "hausrat"
        ? { line, ...common, plz: values.plz, area, sum: sumCents, elementar: values.elementar, variant: "" }
        : line === "wohngebaeude"
          ? { line, ...common, plz: values.plz, area, sum: 0, elementar: values.elementar, variant: values.buildYear }
          : { line, ...common, plz: "", area: 0, sum: values.coverCents, elementar: false, variant: values.household };
    rememberRisk(risk);
    navigate("/vergleich");
  };

  return (
    <>
      <PageTitle
        eyebrow={EYEBROW[line]}
        title={t("Was Ihre Versicherung zahlt, wissen Sie vorher.")}
        lead={t(
          "Wenige Angaben genügen, und acht Versicherer antworten in Sekunden. Danach sehen Sie für jeden Tarif, was er bei einem Schaden zahlt und wo er kürzt.",
        )}
      />
      <IntakeForm
        values={values}
        errors={errors}
        rain={rain}
        recommendedSumCents={recommended}
        deductibles={DEDUCTIBLES[line]}
        covers={COVERS}
        minArea={MIN_AREA[line]}
        onChange={change}
        onUseRecommendedSum={() => setValues({ ...values, sumEuro: String(requiredCents / 100) })}
        onSubmit={submit}
      />
    </>
  );
}
