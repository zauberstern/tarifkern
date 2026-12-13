import { useState } from "react";
import { useNavigate } from "react-router";
import type { RiskPayload } from "../transport/quoteSearch";
import { type IntakeErrors, IntakeForm, type IntakeValues } from "../ui/IntakeForm";
import { PageTitle } from "../ui/Shell";
import { recallRisk, rememberRisk } from "./session";
import { usePlzTable } from "./usePlzTable";

/** Most tariffs waive the underinsurance deduction from 650 EUR per m² (ticket 0002). */
const WAIVER_CENTS_PER_SQM = 65_000;
const DEDUCTIBLES = [0, 15_000, 30_000, 50_000] as const;

const initial = (): IntakeValues => {
  const risk = recallRisk();
  return risk === null
    ? { plz: "", area: "", sumEuro: "", deductibleCents: 0, claims: 0, elementar: true }
    : {
        plz: risk.plz,
        area: String(risk.area),
        sumEuro: String(risk.sum / 100),
        deductibleCents: risk.deductible,
        claims: risk.claims,
        elementar: risk.elementar,
      };
};

export function IntakeScreen() {
  const navigate = useNavigate();
  const plzTable = usePlzTable();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<IntakeErrors>({});

  const area = Number(values.area);
  const sumCents = Number(values.sumEuro) * 100;
  const rain = values.plz.length < 5 || plzTable === null ? null : (plzTable.get(values.plz) ?? "unknown");
  const requiredCents = area >= 10 ? area * WAIVER_CENTS_PER_SQM : 0;
  const recommended = values.sumEuro !== "" && requiredCents > 0 && sumCents < requiredCents ? requiredCents : null;

  const submit = () => {
    const found: IntakeErrors = {};
    if (!/^\d{5}$/.test(values.plz)) {
      found.plz = "Bitte fünf Ziffern eingeben.";
    } else if (rain === "unknown") {
      found.plz = "Diese Postleitzahl ist nicht vergeben.";
    }
    if (!(area >= 10 && area <= 1000)) {
      found.area = "Bitte 10 bis 1.000 m² angeben.";
    }
    if (!(sumCents >= 500_000 && sumCents <= 100_000_000)) {
      found.sumEuro = "Bitte 5.000 bis 1.000.000 Euro angeben.";
    }
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    const risk: RiskPayload = {
      line: "hausrat",
      plz: values.plz,
      area,
      sum: sumCents,
      deductible: values.deductibleCents,
      claims: values.claims,
      elementar: values.elementar,
      variant: "",
    };
    rememberRisk(risk);
    navigate("/vergleich");
  };

  return (
    <>
      <PageTitle
        eyebrow="Hausratversicherung"
        title="Acht Versicherer, ein Vergleich, jede Zahl nachgerechnet."
        lead="Vier Angaben genügen. Die Angebote erscheinen, sobald die Versicherer antworten."
      />
      <IntakeForm
        values={values}
        errors={errors}
        rain={rain}
        recommendedSumCents={recommended}
        deductibles={DEDUCTIBLES}
        onChange={setValues}
        onUseRecommendedSum={() => setValues({ ...values, sumEuro: String(requiredCents / 100) })}
        onSubmit={submit}
      />
    </>
  );
}
