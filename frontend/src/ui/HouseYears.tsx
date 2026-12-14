import { formatCents } from "./format";
import { buttonQuiet } from "./Shell";
import { OUTCOME } from "./VerdictCard";

export type YearEvent = {
  year: number;
  day: number;
  place: string;
  claimCents: number;
  householdCents: number;
  insurerCents: number;
  outcome: string | null;
};

type Props = {
  status: "loading" | "ready" | "failed";
  seed: string;
  years: number;
  shownYears: number;
  playing: boolean;
  allShown: boolean;
  events: readonly YearEvent[];
  /** More events happened than could be priced in one request. */
  unpricedEvents: number;
  premiumCents: number;
  landscape: { expectedCents: number; badYearCents: number } | null;
  onPlay: () => void;
  onScrub: (year: number) => void;
  onShowAll: () => void;
  onReroll: () => void;
};

const dayFormat = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });
const dayText = (day: number) => dayFormat.format(new Date(Date.UTC(2027, 0, 1 + day)));

export function HouseYears({
  status,
  seed,
  years,
  shownYears,
  playing,
  allShown,
  events,
  unpricedEvents,
  premiumCents,
  landscape,
  onPlay,
  onScrub,
  onShowAll,
  onReroll,
}: Props) {
  const household = events.reduce((sum, e) => sum + e.householdCents, 0);
  const insurer = events.reduce((sum, e) => sum + e.insurerCents, 0);
  const premiums = premiumCents * shownYears;

  return (
    <section
      aria-labelledby="years-heading"
      data-testid="house-years"
      className="mt-10 rounded-lg border border-line bg-card px-4 py-5"
    >
      <h3 id="years-heading" className="font-semibold">
        Zehn Jahre, Jahr für Jahr
      </h3>
      <p className="mt-1 max-w-prose text-sm text-muted">
        Ein möglicher Verlauf für Ihren Haushalt, gerechnet mit dem Schadenmodell aus den{" "}
        <a href="/annahmen" className="underline underline-offset-4">
          Modellannahmen
        </a>
        . Was der Tarif zahlt, entscheiden seine Bedingungen. Meist passiert in zehn Jahren wenig; genau das ist normal.
      </p>

      {status === "failed" ? (
        <p role="alert" className="mt-4 text-sm text-bad">
          Die Simulation ist gerade nicht verfügbar.
        </p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={onPlay} disabled={status !== "ready" || playing} className={buttonQuiet}>
              {shownYears === 0 ? "Abspielen" : "Noch einmal abspielen"}
            </button>
            {playing ? (
              <button type="button" onClick={onShowAll} className={buttonQuiet}>
                Alles zeigen
              </button>
            ) : null}
            <button type="button" onClick={onReroll} disabled={playing} className={buttonQuiet}>
              Anderer Verlauf
            </button>
            <span className="text-xs text-muted" data-testid="years-seed">
              Startwert {seed}
            </span>
          </div>

          <div className="mt-5">
            <label htmlFor="years-scrub" className="sr-only">
              Jahr
            </label>
            <input
              id="years-scrub"
              type="range"
              min={0}
              max={years}
              step={1}
              value={Math.min(shownYears, years)}
              aria-valuetext={`Jahr ${Math.min(shownYears, years)} von ${years}`}
              disabled={status !== "ready"}
              onChange={(e) => onScrub(Number(e.target.value))}
              className="w-full accent-ink disabled:opacity-50"
            />
            <div aria-hidden="true" className="mt-1 flex justify-between text-xs tabular-nums text-muted">
              {Array.from({ length: years + 1 }, (_, i) => i).map((year) => (
                <span key={year} className={year % 5 === 0 ? "" : "max-sm:invisible"}>
                  {year}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-4" aria-live="polite">
            <p className="text-sm" data-testid="years-progress">
              {status === "loading"
                ? "Wird gerechnet …"
                : shownYears === 0
                  ? `${years} Jahre bereit.`
                  : `Jahr ${Math.min(shownYears, years)} von ${years}: ${events.length === 0 ? "kein Schaden" : `${events.length} ${events.length === 1 ? "Schaden" : "Schäden"}`}.`}
            </p>
            {events.length === 0 ? null : (
              <ol className="mt-3 space-y-2 text-sm" data-testid="years-events">
                {events.map((e) => (
                  <li
                    key={`${e.year}-${e.day}-${e.claimCents}`}
                    className="min-h-24 rounded-md border border-line px-3 py-2 sm:min-h-16"
                  >
                    <p>
                      <span className="font-medium">
                        Jahr {e.year + 1}, {dayText(e.day)}: {e.place}
                      </span>
                      , Schaden {formatCents(e.claimCents)}
                    </p>
                    <p className="text-muted">
                      {e.outcome === null ? "Ohne Antwort der Bedingungen" : (OUTCOME[e.outcome]?.title ?? e.outcome)}:
                      Versicherer {formatCents(e.insurerCents)}, Sie selbst {formatCents(e.householdCents)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
            {unpricedEvents > 0 && allShown ? (
              <p className="mt-2 text-xs text-muted">
                {unpricedEvents} weitere Schäden in diesem Verlauf sind nicht einzeln geprüft und hier Ihnen
                zugerechnet.
              </p>
            ) : null}
          </div>

          {shownYears === 0 ? null : (
            <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3" data-testid="years-totals">
              <div>
                <dt className="text-muted">Beiträge bisher</dt>
                <dd className="font-medium tabular-nums">{formatCents(premiums)}</dd>
              </div>
              <div>
                <dt className="text-muted">Schäden selbst getragen</dt>
                <dd className="font-medium tabular-nums">{formatCents(household)}</dd>
              </div>
              <div>
                <dt className="text-muted">Vom Versicherer gezahlt</dt>
                <dd className="font-medium tabular-nums">{formatCents(insurer)}</dd>
              </div>
            </dl>
          )}

          {landscape === null || !allShown ? null : (
            <p className="mt-4 text-sm" data-testid="years-landscape">
              Über 20.000 gerechnete Jahre tragen Sie mit diesem Tarif im Mittel {formatCents(landscape.expectedCents)}{" "}
              im Jahr selbst, in einem schlechten Jahr (die schlimmsten 5 %, bei vorsichtigen Annahmen){" "}
              {formatCents(landscape.badYearCents)}. Gezählt sind Selbstbeteiligung und nicht versicherte Schäden;
              Höchstgrenzen und Kürzungen zeigen die Orte oben.
            </p>
          )}
        </>
      )}
    </section>
  );
}
