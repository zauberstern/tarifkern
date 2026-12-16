import { lang, t } from "../i18n";
import { formatCents } from "./format";
import { buttonQuiet } from "./Shell";
import { OUTCOME } from "./VerdictCard";

type YearEvent = {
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
  landscape: { expectedCents: number; badYearCents: number } | null;
  onPlay: () => void;
  onScrub: (year: number) => void;
  onShowAll: () => void;
  onReroll: () => void;
};

const dayFormat = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const dayText = (day: number) => dayFormat.format(new Date(Date.UTC(2027, 0, 1 + day)));

export function HouseYears({
  status,
  seed,
  years,
  shownYears,
  playing,
  allShown,
  events,
  landscape,
  onPlay,
  onScrub,
  onShowAll,
  onReroll,
}: Props) {
  const [intro, outro] = t(
    "Ein möglicher Verlauf für Ihren Haushalt, gerechnet mit dem Schadenmodell aus den {link}. Was der Tarif zahlt, entscheiden seine Bedingungen. Meist passiert in zehn Jahren wenig; genau das ist normal.",
    { link: "{link}" },
  ).split("{link}");
  return (
    <section
      aria-labelledby="years-heading"
      data-testid="house-years"
      className="mt-10 rounded-lg border border-line bg-card px-4 py-5"
    >
      <h3 id="years-heading" className="font-semibold">
        {t("Zehn Jahre, Jahr für Jahr")}
      </h3>
      <p className="mt-1 max-w-prose text-sm text-muted">
        {intro}
        <a href="/annahmen" className="underline underline-offset-4">
          {t("Modellannahmen")}
        </a>
        {outro}
      </p>

      {status === "failed" ? (
        <p role="alert" className="mt-4 text-sm text-bad">
          {t("Die Simulation ist gerade nicht verfügbar.")}
        </p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={onPlay} disabled={status !== "ready" || playing} className={buttonQuiet}>
              {shownYears === 0 ? t("Abspielen") : t("Noch einmal abspielen")}
            </button>
            {playing ? (
              <button type="button" onClick={onShowAll} className={buttonQuiet}>
                {t("Alles zeigen")}
              </button>
            ) : null}
            <button type="button" onClick={onReroll} disabled={playing} className={buttonQuiet}>
              {t("Anderer Verlauf")}
            </button>
            <span className="text-xs text-muted" data-testid="years-seed">
              {t("Startwert {seed}", { seed })}
            </span>
          </div>

          <div className="mt-5">
            <label htmlFor="years-scrub" className="sr-only">
              {t("Jahr")}
            </label>
            <input
              id="years-scrub"
              type="range"
              min={0}
              max={years}
              step={1}
              value={Math.min(shownYears, years)}
              aria-valuetext={t("Jahr {year} von {years}", { year: Math.min(shownYears, years), years })}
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
                ? t("Wird gerechnet …")
                : shownYears === 0
                  ? t("{years} Jahre bereit.", { years })
                  : t("Jahr {year} von {years}: {damage}.", {
                      year: Math.min(shownYears, years),
                      years,
                      damage:
                        events.length === 0
                          ? t("kein Schaden")
                          : events.length === 1
                            ? t("1 Schaden")
                            : t("{count} Schäden", { count: events.length }),
                    })}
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
                        {t("Jahr {year}, {day}: {place}", { year: e.year + 1, day: dayText(e.day), place: e.place })}
                      </span>
                      {t(", Schaden {amount}", { amount: formatCents(e.claimCents) })}
                    </p>
                    <p className="text-muted">
                      {t("{outcome}: Versicherer {insurer}, Sie selbst {household}", {
                        outcome:
                          e.outcome === null
                            ? t("Ohne Antwort der Bedingungen")
                            : (OUTCOME[e.outcome]?.title ?? e.outcome),
                        insurer: formatCents(e.insurerCents),
                        household: formatCents(e.householdCents),
                      })}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {landscape === null || !allShown ? null : (
            <p className="mt-4 text-sm" data-testid="years-landscape">
              {t(
                "Über 20.000 gerechnete Jahre tragen Sie mit diesem Tarif im Mittel {expected} im Jahr selbst, in einem schlechten Jahr (die schlimmsten 5 %, bei vorsichtigen Annahmen) {bad}. Gezählt sind Selbstbeteiligung und nicht versicherte Schäden; Höchstgrenzen und Kürzungen zeigen die Orte oben.",
                { expected: formatCents(landscape.expectedCents), bad: formatCents(landscape.badYearCents) },
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
