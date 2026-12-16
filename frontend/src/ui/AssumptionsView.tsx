import { t } from "../i18n";
import { formatCents } from "./format";

type AssumptionRow = { code: string; label: string; perYear: string; meanClaimCents: number; basis: string };

type Props = { rows: readonly AssumptionRow[]; stressPercent: number; paths: number; exampleSumCents: number };

/** A text whose **marked** terms are shown in bold; the markers travel with the translation. */
function Rich({ text }: { text: string }) {
  return <>{text.split("**").map((part, i) => (i % 2 === 1 ? <strong key={part}>{part}</strong> : part))}</>;
}

/** What the deductible advice rests on, in plain words and with every number. */
export function AssumptionsView({ rows, stressPercent, paths, exampleSumCents }: Props) {
  return (
    <div className="mt-8 max-w-prose space-y-8 text-sm">
      <section className="space-y-3">
        <p>
          <Rich
            text={t(
              "Für deutsche Haushalte gibt es keine öffentlichen Schadendaten, an denen sich ein Modell eichen ließe. Die Zahlen unten sind deshalb **Annahmen**, keine Statistik. Nur die Einbruchhäufigkeit stammt aus Daten: den gemeldeten Wohnungseinbrüchen Ihres Kreises (BKA, Polizeiliche Kriminalstatistik), umgerechnet auf einen Haushalt mit zwei Personen.",
            )}
          />
        </p>
        <p>
          {t(
            "Die Empfehlung ist eine Rechenhilfe und keine Beratung. Sie zeigt, wie Beitrag und Eigenanteil unter diesen Annahmen zusammenwirken.",
          )}
        </p>
      </section>

      <section aria-labelledby="perils-heading">
        <h2 id="perils-heading" className="text-lg font-semibold">
          {t("Gefahren")}
        </h2>
        <p className="mt-1 text-muted">
          {t("Beispiel: Versicherungssumme {sum}, mittlere Starkregenklasse.", { sum: formatCents(exampleSumCents) })}
        </p>
        <table className="mt-3 w-full">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="py-2 pr-2 font-normal">
                {t("Gefahr")}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-normal">
                {t("Schäden je Jahr")}
              </th>
              <th scope="col" className="py-2 pl-2 text-right font-normal">
                {t("Mittlerer Schaden")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code} data-testid="assumption-row" className="border-b border-line align-top">
                <th scope="row" className="py-2 pr-2 text-left font-normal">
                  {row.label}
                  <span className="block text-xs text-muted">{row.basis}</span>
                </th>
                <td className="px-2 py-2 text-right font-mono tabular-nums">{row.perYear}</td>
                <td className="py-2 pl-2 text-right font-mono tabular-nums">{formatCents(row.meanClaimCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="method-heading" className="space-y-3">
        <h2 id="method-heading" className="text-lg font-semibold">
          {t("Rechenweg")}
        </h2>
        <p>
          {t(
            "Je Gefahr fällt die Zahl der Schäden eines Jahres zufällig aus (Poisson-Verteilung), die Höhe jedes Schadens ebenfalls (Gamma-Verteilung: viele kleine, wenige große Schäden). Je Schaden zahlen Sie höchstens die Selbstbeteiligung. Das wird für {paths} Jahre durchgespielt, für alle Optionen mit denselben Jahren, damit nur die Selbstbeteiligung den Unterschied macht.",
            { paths: paths.toLocaleString("de-DE") },
          )}
        </p>
        <p>
          <Rich
            text={t(
              "**Eigenanteil Ø** ist der Durchschnitt über alle Jahre. **Schlechtes Jahr** ist der Durchschnitt der schlechtesten 5 % der Jahre, gerechnet mit {stress} % mehr Schäden und {stress} % höheren Schäden als angenommen. Weil der Eigenanteil mit beidem steigt, ist das der ungünstigste Fall innerhalb dieser Spanne.",
              { stress: stressPercent },
            )}
          />
        </p>
        <p>
          <Rich
            text={t(
              "**Gesamt** ist der Beitrag plus Eigenanteil. Der Regler mischt dabei zwischen dem Durchschnitt (Sie haben Rücklagen) und dem schlechten Jahr (es darf nichts dazukommen). Die Rechnung läuft in Ihrem Browser; dieselbe Eingabe ergibt auf jedem Gerät dasselbe Ergebnis.",
            )}
          />
        </p>
      </section>
    </div>
  );
}
