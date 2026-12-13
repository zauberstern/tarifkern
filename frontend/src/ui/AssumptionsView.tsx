import { formatCents } from "./format";

export type AssumptionRow = { code: string; label: string; perYear: string; meanClaimCents: number; basis: string };

type Props = { rows: readonly AssumptionRow[]; stressPercent: number; paths: number; exampleSumCents: number };

/** What the deductible advice rests on, in plain words and with every number. */
export function AssumptionsView({ rows, stressPercent, paths, exampleSumCents }: Props) {
  return (
    <div className="mt-8 max-w-prose space-y-8 text-sm">
      <section className="space-y-3">
        <p>
          Für deutsche Haushalte gibt es keine öffentlichen Schadendaten, an denen sich ein Modell eichen ließe. Die
          Zahlen unten sind deshalb <strong>Annahmen</strong>, keine Statistik. Nur die Einbruchhäufigkeit stammt aus
          Daten: den gemeldeten Wohnungseinbrüchen Ihres Kreises (BKA, Polizeiliche Kriminalstatistik), umgerechnet auf
          einen Haushalt mit zwei Personen.
        </p>
        <p>
          Die Empfehlung ist eine Rechenhilfe und keine Beratung. Sie zeigt, wie Beitrag und Eigenanteil unter diesen
          Annahmen zusammenwirken.
        </p>
      </section>

      <section aria-labelledby="perils-heading">
        <h2 id="perils-heading" className="text-lg font-semibold">
          Gefahren
        </h2>
        <p className="mt-1 text-muted">
          Beispiel: Versicherungssumme {formatCents(exampleSumCents)}, mittlere Starkregenklasse.
        </p>
        <table className="mt-3 w-full">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="py-2 pr-2 font-normal">
                Gefahr
              </th>
              <th scope="col" className="px-2 py-2 text-right font-normal">
                Schäden je Jahr
              </th>
              <th scope="col" className="py-2 pl-2 text-right font-normal">
                Mittlerer Schaden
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
          Rechenweg
        </h2>
        <p>
          Je Gefahr fällt die Zahl der Schäden eines Jahres zufällig aus (Poisson-Verteilung), die Höhe jedes Schadens
          ebenfalls (Gamma-Verteilung: viele kleine, wenige große Schäden). Je Schaden zahlen Sie höchstens die
          Selbstbeteiligung. Das wird für {paths.toLocaleString("de-DE")} Jahre durchgespielt, für alle Optionen mit
          denselben Jahren, damit nur die Selbstbeteiligung den Unterschied macht.
        </p>
        <p>
          <strong>Eigenanteil Ø</strong> ist der Durchschnitt über alle Jahre. <strong>Schlechtes Jahr</strong> ist der
          Durchschnitt der schlechtesten 5 % der Jahre, gerechnet mit {stressPercent} % mehr Schäden und {stressPercent}{" "}
          % höheren Schäden als angenommen. Weil der Eigenanteil mit beidem steigt, ist das der ungünstigste Fall
          innerhalb dieser Spanne.
        </p>
        <p>
          <strong>Gesamt</strong> ist der Beitrag plus Eigenanteil. Der Regler mischt dabei zwischen dem Durchschnitt
          (Sie haben Rücklagen) und dem schlechten Jahr (es darf nichts dazukommen). Die Rechnung läuft in Ihrem
          Browser; dieselbe Eingabe ergibt auf jedem Gerät dasselbe Ergebnis.
        </p>
      </section>
    </div>
  );
}
