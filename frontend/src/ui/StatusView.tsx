import { t } from "../i18n";
import { formatCents } from "./format";

export type CheckState = "pending" | "ok" | "failed";

export type Check = {
  id: string;
  label: string;
  detail: string;
  state: CheckState;
};

export type KernelResult = { label: string; cvar95Cents: number; matches: boolean };

type Props = {
  checks: readonly Check[];
  kernel: readonly KernelResult[];
  checkedAt: string | null;
};

const stateText: Record<CheckState, string> = { pending: t("prüft"), ok: "ok", failed: t("Fehler") };
const stateColor: Record<CheckState, string> = {
  pending: "text-wait",
  ok: "text-good",
  failed: "text-bad",
};

export function StatusView({ checks, kernel, checkedAt }: Props) {
  const failed = checks.filter((c) => c.state === "failed").length;
  const pending = checks.filter((c) => c.state === "pending").length;
  const overall: CheckState = failed > 0 ? "failed" : pending > 0 ? "pending" : "ok";
  const headline =
    overall === "ok"
      ? t("Alle Systeme arbeiten.")
      : overall === "pending"
        ? t("Prüfung läuft.")
        : t("{failed} von {total} Prüfungen fehlgeschlagen.", { failed, total: checks.length });

  return (
    <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-16">
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">{t("Tarifkern · Systemstatus")}</p>
      <h1
        data-testid="overall"
        data-state={overall}
        className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
      >
        {headline}
      </h1>
      <p className="mt-3 max-w-prose text-muted">
        {t(
          "Diese Seite prüft die Laufzeitumgebung von Ende zu Ende. Tarife und Preise folgen mit dem ersten Funktionsschnitt.",
        )}
      </p>

      <ul className="mt-10 divide-y divide-line border-y border-line">
        {checks.map((check) => (
          <li
            key={check.id}
            data-testid={`check-${check.id}`}
            data-state={check.state}
            className="flex items-baseline justify-between gap-4 py-4"
          >
            <div className="min-w-0">
              <p className="font-medium">{check.label}</p>
              <p className="mt-0.5 text-sm text-muted">{check.detail}</p>
            </div>
            <span className={`shrink-0 font-mono text-sm ${stateColor[check.state]}`}>{stateText[check.state]}</span>
          </li>
        ))}
      </ul>

      <section className="mt-12" aria-labelledby="kernel-heading">
        <h2 id="kernel-heading" className="text-lg font-semibold">
          {t("Simulationskern im Browser")}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted">
          {t(
            "10.000 simulierte Jahre je Zeile, gerechnet in WebAssembly. Das Ergebnis muss mit dem nativen Referenzwert auf den Cent übereinstimmen.",
          )}
        </p>
        <div className="mt-4 overflow-hidden rounded-lg border border-line bg-card">
          {kernel.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">{t("Kern wird geladen …")}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2.5 font-normal">{t("Szenario")}</th>
                  <th className="px-4 py-2.5 text-right font-normal">{t("Schlechteste 5 %")}</th>
                  <th className="px-4 py-2.5 text-right font-normal">{t("Referenz")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {kernel.map((row) => (
                  <tr key={row.label} data-testid="kernel-row" data-matches={row.matches}>
                    <td className="px-4 py-2.5">{row.label}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatCents(row.cvar95Cents)}</td>
                    <td className={`px-4 py-2.5 text-right font-mono ${row.matches ? "text-good" : "text-bad"}`}>
                      {row.matches ? t("gleich") : t("weicht ab")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <p className="mt-10 font-mono text-xs text-muted">
        {checkedAt
          ? t("Stand {time}", { time: new Date(checkedAt).toLocaleTimeString("de-DE") })
          : t("Noch kein Ergebnis")}{" "}
        · {t("Demo, kein Versicherungsvermittler")}
      </p>
    </main>
  );
}
