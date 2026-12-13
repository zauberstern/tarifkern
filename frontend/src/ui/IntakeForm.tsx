import type { FormEvent } from "react";
import { formatCents } from "./format";
import { buttonPrimary, fieldInput } from "./Shell";
import { RAIN } from "./text";
import type { RainClass } from "./types";

export type IntakeValues = {
  plz: string;
  area: string;
  sumEuro: string;
  deductibleCents: number;
  claims: number;
  elementar: boolean;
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
  onChange: (values: IntakeValues) => void;
  onUseRecommendedSum: () => void;
  onSubmit: () => void;
};

const toneClass = { good: "text-good", wait: "text-wait", bad: "text-bad" } as const;

export function IntakeForm({
  values,
  errors,
  rain,
  recommendedSumCents,
  deductibles,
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
        <legend className="text-sm font-medium">Was möchten Sie versichern?</legend>
        <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
          <span
            aria-current="true"
            className="rounded-md border border-ink bg-card px-3 py-2.5 text-center font-medium"
          >
            Hausrat
          </span>
          <span className="rounded-md border border-line px-3 py-2.5 text-center text-muted">
            Wohngebäude <span className="block text-xs">folgt</span>
          </span>
          <span className="rounded-md border border-line px-3 py-2.5 text-center text-muted">
            Haftpflicht <span className="block text-xs">folgt</span>
          </span>
        </div>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="plz" className="text-sm font-medium">
            Postleitzahl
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
              <span className="text-bad">Diese Postleitzahl ist nicht vergeben.</span>
            ) : (
              <span className="text-muted">Fünf Ziffern</span>
            )}
          </p>
        </div>

        <div>
          <label htmlFor="area" className="text-sm font-medium">
            Wohnfläche in m²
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
              <span className="text-muted">10 bis 1.000 m²</span>
            )}
          </p>
        </div>
      </div>

      <div>
        <label htmlFor="sum" className="text-sm font-medium">
          Versicherungssumme in Euro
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
              Unter {formatCents(recommendedSumCents)} rechnen die meisten Tarife eine Unterversicherung an.{" "}
              <button type="button" onClick={onUseRecommendedSum} className="underline underline-offset-4">
                Übernehmen
              </button>
            </span>
          ) : (
            <span className="text-muted">Neuwert Ihres gesamten Hausrats</span>
          )}
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="deductible" className="text-sm font-medium">
            Selbstbeteiligung je Schaden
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
                {cents === 0 ? "keine" : formatCents(cents)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="claims" className="text-sm font-medium">
            Schäden in den letzten 3 Jahren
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
                {n === 0 ? "keine" : n === 5 ? "5 oder mehr" : n}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="elementar"
          checked={values.elementar}
          onChange={(e) => onChange({ ...values, elementar: e.target.checked })}
          className="mt-0.5 size-5 shrink-0 accent-ink"
        />
        <span>
          <span className="font-medium">Elementarschäden mitversichern</span>
          <span className="block text-muted">Starkregen, Überschwemmung, Rückstau, Erdrutsch</span>
        </span>
      </label>

      <div>
        <button type="submit" className={`${buttonPrimary} w-full sm:w-auto`}>
          Tarife vergleichen
        </button>
        <p role="alert" className="mt-2 min-h-5 text-sm text-bad">
          {errors.form ?? ""}
        </p>
      </div>
    </form>
  );
}
