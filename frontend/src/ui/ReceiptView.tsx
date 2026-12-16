import { lang, t } from "../i18n";
import { buttonQuiet } from "./Shell";
import { ADVISORY } from "./text";

type ReceiptEventView = { seq: number; type: string; at: string; summary: string; hash: string };
/** "checking" until the browser has recomputed every hash itself. */
export type ChainCheck = { kind: "checking" } | { kind: "intact"; events: number } | { kind: "broken"; at: number };

type Props = { events: readonly ReceiptEventView[]; check: ChainCheck; onDownload: () => void };

const time = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "medium", timeStyle: "medium" });

export function ReceiptView({ events, check, onDownload }: Props) {
  return (
    <div className="mt-8">
      <p
        data-testid="chain-check"
        data-state={check.kind}
        aria-live="polite"
        className={`min-h-16 rounded-lg border px-4 py-3 text-sm ${
          check.kind === "intact"
            ? "border-good/40 bg-good/8 text-good"
            : check.kind === "broken"
              ? "border-bad/40 bg-bad/8 text-bad"
              : "border-line text-muted"
        }`}
      >
        {check.kind === "checking"
          ? t("Die Kette wird in Ihrem Browser nachgerechnet …")
          : check.kind === "intact"
            ? check.events === 1
              ? t("Unverändert: 1 Eintrag, jeder Hash in diesem Browser nachgerechnet.")
              : t("Unverändert: {count} Einträge, jeder Hash in diesem Browser nachgerechnet.", { count: check.events })
            : t("Verändert: Die Kette bricht bei Eintrag {at}.", { at: check.at })}
      </p>

      {check.kind === "checking" ? null : (
        <>
          <ol className="mt-6 divide-y divide-line border-y border-line">
            {events.map((event) => (
              <li
                key={event.seq}
                data-testid="receipt-event"
                data-type={event.type}
                className="grid grid-cols-[2rem_1fr] gap-x-3 py-3"
              >
                <span className="font-mono text-sm text-muted">{event.seq}</span>
                <div className="min-w-0">
                  <p className="font-medium">{ADVISORY[event.type] ?? event.type}</p>
                  <p className="mt-0.5 text-sm text-muted">{event.summary}</p>
                  <p className="mt-1 truncate font-mono text-xs text-muted">
                    {time.format(new Date(event.at))} · {event.hash.slice(0, 16)}…
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <button type="button" onClick={onDownload} className={`${buttonQuiet} mt-6`}>
            {t("Beleg als JSON speichern")}
          </button>
        </>
      )}
    </div>
  );
}
