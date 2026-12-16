import { Link } from "react-router";
import { t } from "../i18n";
import { formatEuros } from "./format";
import type { LedgerCol } from "./houseLedgerLine";

type Column = { label: string; col: LedgerCol };

/** The money of the years shown, one column per tariff, and what it comes to in a sentence. */
export function HouseLedger({ columns, line, seed }: { columns: readonly Column[]; line: string; seed: string }) {
  const unsure = columns.some((c) => c.col.unsureCents > 0);
  // `id` is what tests and scripts hold on to; `name` is the shown label.
  const rows: { id: string; name: string; pick: (c: Column["col"]) => number; quiet?: boolean }[] = [
    { id: "Beiträge", name: t("Beiträge"), pick: (c) => c.premiumsCents },
    { id: "Von der Versicherung bezahlt", name: t("Von der Versicherung bezahlt"), pick: (c) => c.insurerCents },
    ...(unsure
      ? [{ id: "davon unsicher", name: t("davon unsicher"), pick: (c: Column["col"]) => c.unsureCents, quiet: true }]
      : []),
    { id: "Selbst getragen", name: t("Selbst getragen"), pick: (c) => c.householdCents },
  ];
  return (
    <section
      data-testid="house-ledger"
      aria-labelledby="ledger-heading"
      className="mt-4 rounded-lg border border-line bg-card px-4 py-5"
    >
      <h3 id="ledger-heading" className="font-semibold">
        {t("Was es gekostet hat")}
      </h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted">
              <td />
              {columns.map((c) => (
                <th key={c.label} scope="col" className="py-1 pl-3 text-right font-medium">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <th scope="row" className={`py-1.5 text-left font-normal ${row.quiet ? "pl-3 text-muted" : ""}`}>
                  {row.name}
                </th>
                {columns.map((c) => (
                  <td key={c.label} data-testid={`ledger-${row.id}`} className="py-1.5 pl-3 text-right tabular-nums">
                    {formatEuros(row.pick(c.col))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {line === "" ? null : (
        <p className="mt-3 text-sm font-medium" data-testid="ledger-line">
          {line}
        </p>
      )}
      <p className="mt-1 text-xs text-muted">
        {t("Eine simulierte Folge von zehn Jahren, Seed {seed}.", { seed })}{" "}
        <Link to="/annahmen" className="underline underline-offset-4">
          {t("Modellannahmen")}
        </Link>
      </p>
    </section>
  );
}
