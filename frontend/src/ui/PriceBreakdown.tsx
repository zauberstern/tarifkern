import { t } from "../i18n";
import { formatCents } from "./format";
import { EXPLAIN, formatFactor, SOURCE } from "./text";
import type { ExplainNodeView } from "./types";

/** The exact figures: net, the two taxes, gross. */
export function PriceSummary({
  net,
  insuranceTax,
  fireTax,
  gross,
}: {
  net: number;
  insuranceTax: number;
  fireTax: number;
  gross: number;
}) {
  const rows: [string, number][] = [
    [t("Nettobeitrag"), net],
    [t("Versicherungsteuer"), insuranceTax],
    ...(fireTax > 0 ? ([[t("Feuerschutzsteuer"), fireTax]] as [string, number][]) : []),
  ];
  return (
    <dl data-testid="price-summary" className="divide-y divide-line rounded-lg border border-line bg-card text-sm">
      {rows.map(([label, cents]) => (
        <div key={label} className="flex justify-between gap-4 px-4 py-2.5">
          <dt className="text-muted">{label}</dt>
          <dd className="font-mono tabular-nums">{formatCents(cents)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 px-4 py-3 font-semibold">
        <dt>{t("Jahresbeitrag")}</dt>
        <dd data-testid="price-gross" className="font-mono tabular-nums">
          {formatCents(gross)}
        </dd>
      </div>
    </dl>
  );
}

/** How the price came about, step by step, with where each factor comes from. */
export function ExplainTree({ node }: { node: ExplainNodeView }) {
  return (
    <ul data-testid="explain-tree" className="text-sm">
      <ExplainRow node={node} depth={0} />
    </ul>
  );
}

function ExplainRow({ node, depth }: { node: ExplainNodeView; depth: number }) {
  return (
    <li>
      <div
        className={`flex items-baseline justify-between gap-3 border-b border-line py-2 ${depth === 0 ? "font-semibold" : ""}`}
      >
        <span className="min-w-0" style={{ paddingLeft: `${depth * 0.9}rem` }}>
          {EXPLAIN[node.code] ?? node.code}
          <span className="block text-xs font-normal text-muted">
            {node.factorBp === null ? "" : <span className="font-mono">{formatFactor(node.factorBp)} · </span>}
            {SOURCE[node.source] ?? node.source}
          </span>
        </span>
        <span className="shrink-0 font-mono tabular-nums">{formatCents(node.amount)}</span>
      </div>
      {node.children.length === 0 ? null : (
        <ul>
          {node.children.map((child) => (
            <ExplainRow key={child.code} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
