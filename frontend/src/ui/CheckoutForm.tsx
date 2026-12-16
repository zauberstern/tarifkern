import type { FormEvent } from "react";
import { t } from "../i18n";
import { buttonPrimary, fieldInput } from "./Shell";

export type CheckoutValues = {
  firstName: string;
  lastName: string;
  birthDate: string;
  email: string;
  street: string;
  houseNumber: string;
  plz: string;
  city: string;
  startDate: string;
};
export type CheckoutErrors = Partial<Record<keyof CheckoutValues, string>>;

type Props = {
  values: CheckoutValues;
  errors: CheckoutErrors;
  /** The quote was calculated for the postal code in the values; liability quotes have none. */
  plzFixed: boolean;
  earliestStart: string;
  latestStart: string;
  submitting: boolean;
  problem: string | null;
  onChange: (values: CheckoutValues) => void;
  onSubmit: () => void;
};

const fields: { name: keyof CheckoutValues; label: string; type: string; autoComplete: string; span?: string }[] = [
  { name: "firstName", label: t("Vorname"), type: "text", autoComplete: "given-name" },
  { name: "lastName", label: t("Nachname"), type: "text", autoComplete: "family-name" },
  { name: "birthDate", label: t("Geburtsdatum"), type: "date", autoComplete: "bday" },
  { name: "email", label: t("E-Mail"), type: "email", autoComplete: "email" },
  { name: "street", label: t("Straße"), type: "text", autoComplete: "address-line1" },
  { name: "houseNumber", label: t("Hausnummer"), type: "text", autoComplete: "address-line2" },
];

export function CheckoutForm({
  values,
  errors,
  plzFixed,
  earliestStart,
  latestStart,
  submitting,
  problem,
  onChange,
  onSubmit,
}: Props) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const input = (
    name: keyof CheckoutValues,
    label: string,
    type: string,
    autoComplete: string,
    extra: Record<string, string> = {},
  ) => (
    <div key={name}>
      <label htmlFor={name} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        value={values[name]}
        onChange={(e) => onChange({ ...values, [name]: e.target.value })}
        aria-invalid={errors[name] !== undefined}
        aria-describedby={`${name}-note`}
        className={fieldInput}
        {...extra}
      />
      <p id={`${name}-note`} className="mt-1 min-h-5 text-sm text-bad">
        {errors[name] ?? ""}
      </p>
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-2">
      <p role="note" className="mb-4 rounded-md border border-line bg-card px-3 py-2 text-sm">
        {t(
          "Dies ist eine Demonstration mit erfundenen Versicherern: Es kommt kein Vertrag zustande. Bitte geben Sie keine echten Daten ein.",
        )}
      </p>
      <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
        {fields.map((f) => input(f.name, f.label, f.type, f.autoComplete))}
        {plzFixed ? (
          <div>
            <label htmlFor="plz-fixed" className="text-sm font-medium">
              {t("Postleitzahl")}
            </label>
            <input
              id="plz-fixed"
              value={values.plz}
              readOnly
              aria-describedby="plz-fixed-note"
              className={`${fieldInput} text-muted`}
            />
            <p id="plz-fixed-note" className="mt-1 min-h-5 text-sm text-muted">
              {t("Für diesen Ort wurde das Angebot berechnet.")}
            </p>
          </div>
        ) : (
          input("plz", t("Postleitzahl"), "text", "postal-code", { inputMode: "numeric", maxLength: "5" })
        )}
        {input("city", t("Ort"), "text", "address-level2")}
        {input("startDate", t("Versicherungsbeginn"), "date", "off", { min: earliestStart, max: latestStart })}
      </div>

      <p className="max-w-prose text-sm text-muted">
        {t(
          "Ihre Angaben werden nur für diesen Vertrag gespeichert und lassen sich unter „Verträge“ jederzeit löschen.",
        )}
      </p>
      <div className="pt-2">
        <button type="submit" disabled={submitting} className={`${buttonPrimary} w-full sm:w-auto`}>
          {submitting ? t("Wird gesendet …") : t("Zahlungspflichtig abschließen (Demo)")}
        </button>
        <p role="alert" data-testid="checkout-problem" className="mt-2 min-h-5 text-sm text-bad">
          {problem ?? ""}
        </p>
      </div>
    </form>
  );
}
