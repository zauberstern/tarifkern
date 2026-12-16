import type { FormEvent } from "react";
import { t } from "../i18n";
import { formatCents } from "./format";
import { buttonPrimary, fieldInput } from "./Shell";
import { BUILD_YEAR, HOUSEHOLD, LINE, RAIN } from "./text";
import type { RainClass } from "./types";

export type IntakeLine = "hausrat" | "wohngebaeude" | "privathaftpflicht";
export type IntakeValues = {
  line: IntakeLine;
  plz: string;
  area: string;
  sumEuro: string;
  deductibleCents: number;
  claims: number;
  elementar: boolean;
  buildYear: string;
  household: string;
  coverCents: number;
};
export type IntakeErrors = Partial<Record<"plz" | "area" | "sumEuro" | "form", string>>;

type Props = {
  values: IntakeValues;
  errors: IntakeErrors;
  /** `null` while five digits are not yet typed; "unknown" for a code that is not in use. */
  rain: RainClass | "unknown" | null;
  /** The sum below which most tariffs count underinsurance, or null if the sum is high enough. */
  recommendedSumCents: number | null;
  deductibles: readonly number[];
  covers: readonly number[];
  minArea: number;
  onChange: (values: IntakeValues) => void;
  onUseRecommendedSum: () => void;
  onSubmit: () => void;
};

/** Tab labels; a soft hyphen lets the longest one break on a phone. */
const TAB: Record<IntakeLine, string> = {
  hausrat: LINE.hausrat ?? "",
  wohngebaeude: LINE.wohngebaeude ?? "",
  privathaftpflicht: t("Privat\u00ADhaftpflicht"),
};

const toneClass = { good: "text-good", wait: "text-wait", bad: "text-bad" } as const;

export function IntakeForm({
  values,
  errors,
  rain,
  recommendedSumCents,
  deductibles,
  covers,
  minArea,
  onChange,
  onUseRecommendedSum,
  onSubmit,
}: Props) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const rainInfo = typeof rain === "number" ? RAIN[rain] : undefined;

  return (
    <form onSubmit={submit} noValidate className="mt-8 space-y-7">
      <fieldset>
        <legend className="text-sm font-medium">{t("Was möchten Sie versichern?")}</legend>
        <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
          {(Object.keys(LINE) as IntakeLine[]).map((line) => (
            <label
              key={line}
              className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-line px-2 py-2.5 text-center has-[:checked]:border-ink has-[:checked]:bg-card has-[:checked]:font-medium has-[:focus-visible]:outline-2"
            >
              <input
                type="radio"
                name="line"
                value={line}
                checked={values.line === line}
                onChange={() => onChange({ ...values, line })}
                className="sr-only"
              />
              {TAB[line]}
            </label>
          ))}
        </div>
      </fieldset>

      {values.line === "privathaftpflicht" ? null : (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="plz" className="text-sm font-medium">
              {t("Postleitzahl")}
            </label>
            <input
              id="plz"
              name="plz"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={5}
              value={values.plz}
              onChange={(e) => onChange({ ...values, plz: e.target.value.replace(/\D/g, "").slice(0, 5) })}
              aria-invalid={errors.plz !== undefined}
              aria-describedby="plz-note"
              className={fieldInput}
            />
            {/* One line is always reserved, so the badge appearing does not move the form. */}
            <p
              id="plz-note"
              data-testid="rain-badge"
              data-rain={rain ?? ""}
              className="mt-1.5 min-h-5 text-sm"
              aria-live="polite"
            >
              {errors.plz !== undefined ? (
                <span className="text-bad">{errors.plz}</span>
              ) : rainInfo !== undefined ? (
                <span className={toneClass[rainInfo.tone]}>{rainInfo.label}</span>
              ) : rain === "unknown" ? (
                <span className="text-bad">{t("Diese Postleitzahl ist nicht vergeben.")}</span>
              ) : (
                <span className="text-muted">{t("Fünf Ziffern")}</span>
              )}
            </p>
          </div>

          <div>
            <label htmlFor="area" className="text-sm font-medium">
              {values.line === "wohngebaeude" ? t("Wohnfläche des Gebäudes in m²") : t("Wohnfläche in m²")}
            </label>
            <input
              id="area"
              name="area"
              inputMode="numeric"
              value={values.area}
              onChange={(e) => onChange({ ...values, area: e.target.value.replace(/\D/g, "").slice(0, 4) })}
              aria-invalid={errors.area !== undefined}
              aria-describedby="area-note"
              className={fieldInput}
            />
            <p id="area-note" className="mt-1.5 min-h-5 text-sm">
              {errors.area !== undefined ? (
                <span className="text-bad">{errors.area}</span>
              ) : (
                <span className="text-muted">{t("{min} bis 1.000 m²", { min: minArea.toLocaleString("de-DE") })}</span>
              )}
            </p>
          </div>
        </div>
      )}

      {values.line === "hausrat" ? (
        <div>
          <label htmlFor="sum" className="text-sm font-medium">
            {t("Versicherungssumme in Euro")}
          </label>
          <input
            id="sum"
            name="sum"
            inputMode="numeric"
            value={values.sumEuro}
            onChange={(e) => onChange({ ...values, sumEuro: e.target.value.replace(/\D/g, "").slice(0, 7) })}
            aria-invalid={errors.sumEuro !== undefined}
            aria-describedby="sum-note"
            className={fieldInput}
          />
          <p id="sum-note" data-testid="sum-note" className="mt-1.5 min-h-10 text-sm sm:min-h-5">
            {errors.sumEuro !== undefined ? (
              <span className="text-bad">{errors.sumEuro}</span>
            ) : recommendedSumCents !== null ? (
              <span className="text-wait">
                {t("Unter {amount} rechnen die meisten Tarife eine Unterversicherung an.", {
                  amount: formatCents(recommendedSumCents),
                })}{" "}
                <button type="button" onClick={onUseRecommendedSum} className="underline underline-offset-4">
                  {t("Übernehmen")}
                </button>
              </span>
            ) : (
              <span className="text-muted">{t("Neuwert Ihres gesamten Hausrats")}</span>
            )}
          </p>
        </div>
      ) : values.line === "wohngebaeude" ? (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="buildYear" className="text-sm font-medium">
              {t("Baujahr")}
            </label>
            <select
              id="buildYear"
              name="buildYear"
              value={values.buildYear}
              onChange={(e) => onChange({ ...values, buildYear: e.target.value })}
              className={fieldInput}
            >
              {Object.entries(BUILD_YEAR).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <p className="self-end pb-3 text-sm text-muted">
            {t("Versichert ist der gleitende Neuwert, ohne feste Summe.")}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="household" className="text-sm font-medium">
              {t("Wer lebt im Haushalt?")}
            </label>
            <select
              id="household"
              name="household"
              value={values.household}
              onChange={(e) => onChange({ ...values, household: e.target.value })}
              className={fieldInput}
            >
              {Object.entries(HOUSEHOLD).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cover" className="text-sm font-medium">
              {t("Deckungssumme")}
            </label>
            <select
              id="cover"
              name="cover"
              value={values.coverCents}
              onChange={(e) => onChange({ ...values, coverCents: Number(e.target.value) })}
              className={fieldInput}
            >
              {covers.map((cents) => (
                <option key={cents} value={cents}>
                  {t("{amount} Mio. Euro", { amount: (cents / 100_000_000).toLocaleString("de-DE") })}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="deductible" className="text-sm font-medium">
            {t("Selbstbeteiligung je Schaden")}
          </label>
          <select
            id="deductible"
            name="deductible"
            value={values.deductibleCents}
            onChange={(e) => onChange({ ...values, deductibleCents: Number(e.target.value) })}
            className={fieldInput}
          >
            {deductibles.map((cents) => (
              <option key={cents} value={cents}>
                {cents === 0 ? t("keine") : formatCents(cents)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="claims" className="text-sm font-medium">
            {t("Schäden in den letzten 3 Jahren")}
          </label>
          <select
            id="claims"
            name="claims"
            value={values.claims}
            onChange={(e) => onChange({ ...values, claims: Number(e.target.value) })}
            className={fieldInput}
          >
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? t("keine") : n === 5 ? t("5 oder mehr") : n}
              </option>
            ))}
          </select>
        </div>
      </div>

      {values.line === "privathaftpflicht" ? null : (
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="elementar"
            checked={values.elementar}
            onChange={(e) => onChange({ ...values, elementar: e.target.checked })}
            className="mt-0.5 size-5 shrink-0 accent-ink"
          />
          <span>
            <span className="font-medium">{t("Elementarschäden mitversichern")}</span>
            <span className="block text-muted">{t("Starkregen, Überschwemmung, Rückstau, Erdrutsch")}</span>
          </span>
        </label>
      )}

      <div>
        <button type="submit" className={`${buttonPrimary} w-full sm:w-auto`}>
          {t("Tarife vergleichen")}
        </button>
        <p role="alert" className="mt-2 min-h-5 text-sm text-bad">
          {errors.form ?? ""}
        </p>
      </div>
    </form>
  );
}
