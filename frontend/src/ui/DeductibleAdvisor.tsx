import { Link } from "react-router";
import { t } from "../i18n";
import { formatCents } from "./format";
import { buttonQuiet } from "./Shell";

export type AdvisorRow = {
  deductibleCents: number;
  grossCents: number;
  expectedCents: number;
  badYearCents: number;
  totalCents: number;
  recommended: boolean;
  /** The deductible this quote was calculated with. */
  current: boolean;
};
/** `years` is null when the higher deductible saves nothing. */
export type BreakEven = { fromCents: number; toCents: number; savingCents: number; years: number | null };

type Props = {
  state: "loading" | "ready" | "unavailable";
  rows: readonly AdvisorRow[];
  breakEvens: readonly BreakEven[];
  caution: number;
  onCaution: (caution: number) => void;
  onRequote: (deductibleCents: number) => void;
};

const label = (cents: number): string => (cents === 0 ? t("keine") : formatCents(cents));

export function DeductibleAdvisor({ state, rows, breakEvens, caution, onCaution, onRequote }: Props) {
  const recommended = rows.find((row) => row.recommended);
  const current = rows.find((row) => row.current);

  return (
    <section aria-labelledby="advisor-heading" data-testid="advisor" data-state={state}>
      <h2 id="advisor-heading" className="text-lg font-semibold">
        {t("Lohnt sich eine Selbstbeteiligung?")}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted">
        {t(
          "Wir simulieren 20.000 Jahre Ihres Haushalts und rechnen aus, was Sie je Option im Schnitt und in einem schlechten Jahr selbst zahlen.",
        )}{" "}
        <Link to="/annahmen" className="underline underline-offset-4">
          {t("Modellannahmen")}
        </Link>
      </p>

      <div className="mt-4">
        <label htmlFor="caution" className="text-sm font-medium">
          {t("Wie schwer träfe Sie ein Schadenjahr?")}
        </label>
        <input
          id="caution"
          type="range"
          min={0}
          max={100}
          step={10}
          value={caution}
          onChange={(e) => onCaution(Number(e.target.value))}
          className="mt-2 block h-11 w-full accent-ink"
        />
        <div className="flex justify-between text-xs text-muted">
          <span>{t("Ich habe Rücklagen")}</span>
          <span>{t("Es darf nichts dazukommen")}</span>
        </div>
      </div>

      {/* Height is reserved for a four-option menu, so the result appearing moves nothing. */}
      <div className="mt-4 min-h-[21rem] sm:min-h-[15rem]">
        {state === "unavailable" ? (
          <p className="text-sm text-muted">{t("Für diesen Tarif gibt es keine Auswahl an Selbstbeteiligungen.")}</p>
        ) : state === "loading" ? (
          <p className="text-sm text-muted">{t("Simulation läuft …")}</p>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="py-2 pr-2 font-normal">
                    {t("Selbst\u00ADbeteiligung")}
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-normal">
                    {t("Beitrag")}
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-normal">
                    {t("Eigenanteil")} <span className="block">{t("Ø / schlechtes Jahr")}</span>
                  </th>
                  <th scope="col" className="py-2 pl-2 text-right font-normal">
                    {t("Gesamt")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.deductibleCents}
                    data-testid="advisor-row"
                    data-recommended={row.recommended}
                    className={`border-b border-line ${row.recommended ? "bg-good/8 font-medium" : ""}`}
                  >
                    <th
                      scope="row"
                      className={`py-2.5 pr-2 text-left ${row.recommended ? "font-medium" : "font-normal"}`}
                    >
                      {label(row.deductibleCents)}
                      {row.recommended ? <span className="block text-xs text-good">{t("Empfehlung")}</span> : null}
                      {row.current ? (
                        <span className="block text-xs font-normal text-muted">{t("dieses Angebot")}</span>
                      ) : null}
                    </th>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{formatCents(row.grossCents)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                      {formatCents(row.expectedCents)}
                      <span className="block text-xs font-normal text-muted">{formatCents(row.badYearCents)}</span>
                    </td>
                    <td data-testid="advisor-total" className="py-2.5 pl-2 text-right font-mono tabular-nums">
                      {formatCents(row.totalCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="mt-3 space-y-1 text-sm text-muted">
              {breakEvens.map((step) => (
                <li key={step.toCents} data-testid="break-even">
                  {step.years === null
                    ? t("{to} statt {from} Selbstbeteiligung spart nichts.", {
                        to: label(step.toCents),
                        from: label(step.fromCents),
                      })
                    : step.years === 1
                      ? t(
                          "{to} statt {from} spart {saving} im Jahr: Das gleicht einen einzigen Schaden erst nach {years} schadenfreiem Jahr aus.",
                          {
                            to: label(step.toCents),
                            from: label(step.fromCents),
                            saving: formatCents(step.savingCents),
                            years: step.years,
                          },
                        )
                      : t(
                          "{to} statt {from} spart {saving} im Jahr: Das gleicht einen einzigen Schaden erst nach {years} schadenfreien Jahren aus.",
                          {
                            to: label(step.toCents),
                            from: label(step.fromCents),
                            saving: formatCents(step.savingCents),
                            years: step.years,
                          },
                        )}
                </li>
              ))}
            </ul>

            {recommended !== undefined && current !== undefined && !recommended.current ? (
              <button
                type="button"
                onClick={() => onRequote(recommended.deductibleCents)}
                className={`${buttonQuiet} mt-4`}
              >
                {recommended.deductibleCents === 0
                  ? t("Ohne Selbstbeteiligung neu vergleichen")
                  : t("Mit {amount} Selbstbeteiligung neu vergleichen", {
                      amount: formatCents(recommended.deductibleCents),
                    })}
              </button>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
