import { useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { t } from "../i18n";
import { ApiProblem } from "../transport/api";
import { bindPolicy } from "../transport/binding";
import { type CheckoutErrors, CheckoutForm, type CheckoutValues } from "../ui/CheckoutForm";
import { PriceSummary } from "../ui/PriceBreakdown";
import { PageTitle } from "../ui/Shell";
import { problemText, tierName } from "../ui/text";
import { advisorySession, idempotencyKeyFor, recallSelection, type Selection } from "./session";

const isoDay = (offsetDays: number): string =>
  new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

const required: [keyof CheckoutValues, string][] = [
  ["firstName", t("Bitte Vornamen angeben.")],
  ["lastName", t("Bitte Nachnamen angeben.")],
  ["birthDate", t("Bitte Geburtsdatum angeben.")],
  ["email", t("Bitte E-Mail-Adresse angeben.")],
  ["street", t("Bitte Straße angeben.")],
  ["houseNumber", t("Bitte Hausnummer angeben.")],
  ["plz", t("Bitte Postleitzahl angeben.")],
  ["city", t("Bitte Ort angeben.")],
  ["startDate", t("Bitte Beginn wählen.")],
];

function validate(values: CheckoutValues): CheckoutErrors {
  const errors: CheckoutErrors = {};
  for (const [field, message] of required) {
    if (values[field].trim() === "") {
      errors[field] = message;
    }
  }
  if (errors.email === undefined && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email)) {
    errors.email = t("Das ist keine E-Mail-Adresse.");
  }
  if (errors.houseNumber === undefined && !/^[1-9][0-9]{0,3} ?[a-zA-Z]?$/.test(values.houseNumber.trim())) {
    errors.houseNumber = t("Zahl, optional mit einem Buchstaben.");
  }
  if (errors.plz === undefined && !/^\d{5}$/.test(values.plz)) {
    errors.plz = t("Bitte fünf Ziffern eingeben.");
  }
  if (errors.birthDate === undefined && values.birthDate > isoDay(-18 * 365.25)) {
    errors.birthDate = t("Sie müssen volljährig sein.");
  }
  return errors;
}

export function CheckoutScreen() {
  const selection = recallSelection();
  return selection === null ? <Navigate to="/" replace /> : <Checkout selection={selection} />;
}

function Checkout({ selection: { quote, risk } }: { selection: Selection }) {
  const navigate = useNavigate();
  const [values, setValues] = useState<CheckoutValues>({
    firstName: "",
    lastName: "",
    birthDate: "",
    email: "",
    street: "",
    houseNumber: "",
    plz: risk.plz,
    city: "",
    startDate: isoDay(1),
  });
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Blocks a second submit in the same tick, before the disabled button has rendered.
  const inFlight = useRef(false);

  const submit = () => {
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0 || inFlight.current) {
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setProblem(null);
    bindPolicy(idempotencyKeyFor(quote.token ?? ""), {
      quoteToken: quote.token ?? "",
      advisorySession: advisorySession(),
      startDate: values.startDate,
      person: {
        firstName: values.firstName,
        lastName: values.lastName,
        birthDate: values.birthDate,
        email: values.email,
      },
      address: { street: values.street, houseNumber: values.houseNumber, plz: values.plz, city: values.city },
    }).then(
      () => navigate("/vertraege"),
      (error: unknown) => {
        inFlight.current = false;
        setSubmitting(false);
        setProblem(problemText(error instanceof ApiProblem ? error.errorCode : ""));
      },
    );
  };

  return (
    <>
      <PageTitle
        eyebrow={t("Abschluss")}
        title={`${quote.carrierName} · ${tierName(quote.tier)}`}
        lead={t("Der Preis unten ist verbindlich für 15 Minuten ab dem Vergleich.")}
      />
      <div className="mt-8 grid gap-10 sm:grid-cols-[1fr_16rem]">
        <div className="sm:order-2">
          <PriceSummary
            net={quote.netCents}
            insuranceTax={quote.insuranceTaxCents}
            fireTax={quote.fireTaxCents}
            gross={quote.grossCents}
          />
          <p className="mt-3 text-sm">
            <Link to={`/tarif/${quote.tariffId}`} className="underline underline-offset-4">
              {t("Leistungen und Hinweise")}
            </Link>
          </p>
        </div>
        <CheckoutForm
          values={values}
          errors={errors}
          plzFixed={risk.line !== "privathaftpflicht"}
          earliestStart={isoDay(0)}
          latestStart={isoDay(365)}
          submitting={submitting}
          problem={problem}
          onChange={setValues}
          onSubmit={submit}
        />
      </div>
    </>
  );
}
