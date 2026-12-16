import { type ReactNode, useEffect } from "react";
import { t } from "../i18n";
import { type ProverVerdict, VerdictCard } from "./VerdictCard";

type HouseTone = "good" | "wait" | "bad" | "none";
export type HousePlace = {
  id: string;
  label: string;
  scenario: string;
  tone: HouseTone;
  /** What the tariff does for this claim, in words; null while unknown. */
  verdictText: string | null;
  /** A room the household does not have: out of the tally. */
  unused?: boolean;
  /** What the room's example claim is worth and what is paid, as on its note in the picture. */
  note?: readonly string[];
};

type Props = {
  status: "waiting" | "loading" | "ready" | "failed";
  places: readonly HousePlace[];
  /** The tariff pickers and the compare line. */
  compare: ReactNode;
  selected: string | null;
  onSelect: (id: string) => void;
  /** Back to the whole house: the "Ganzes Haus" button and Escape. */
  onClear: () => void;
  verdict: ProverVerdict | null;
  asking: boolean;
  problem: string | null;
  /** The house itself (the 3D scene, or stills without WebGL); the buttons carry everything either way. */
  scene: ReactNode;
  /** Below the verdict: the simulated year. */
  after?: ReactNode;
  /** Right below the picture: the compare caption and a warning that explains the light. */
  caption?: ReactNode;
  /** Extra legend lines, e.g. that amounts are example claims. */
  legendNotes?: readonly string[];
};

const DOT: Record<HouseTone, string> = {
  good: "bg-good",
  wait: "bg-wait",
  bad: "bg-bad",
  none: "bg-line",
};
const LEGEND: [HouseTone, string][] = [
  ["good", t("bezahlt")],
  ["wait", t("begrenzt oder Kürzung möglich")],
  ["bad", t("nicht versichert")],
  ["none", t("offen")],
];

export function HouseView({
  status,
  places,
  compare,
  selected,
  onSelect,
  onClear,
  verdict,
  asking,
  problem,
  scene,
  after,
  caption,
  legendNotes = [],
}: Props) {
  const open = places.find((p) => p.id === selected) ?? null;
  const focused = open !== null;
  useEffect(() => {
    if (!focused) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClear();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [focused, onClear]);
  const counts = { good: 0, wait: 0, bad: 0, none: 0 };
  const used = places.filter((place) => place.unused !== true);
  for (const place of used) {
    counts[place.tone] += 1;
  }

  return (
    <section aria-labelledby="house-heading" data-testid="house" className="mt-12 min-h-[34rem]">
      <h2 id="house-heading" className="text-lg font-semibold">
        {t("Was zahlt welcher Tarif in Ihrem Zuhause?")}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted">
        {t(
          "Sieben Schäden, wie sie oft vorkommen. Ob und wie viel gezahlt wird, steht in den Bedingungen des Tarifs; jede Antwort zeigt den Satz, auf dem sie beruht.",
        )}
      </p>

      {status === "waiting" ? (
        <p className="mt-6 text-sm text-muted">{t("Erscheint, sobald alle Angebote da sind.")}</p>
      ) : status === "failed" ? (
        <p role="alert" className="mt-6 text-sm text-bad">
          {t("Die Prüfung der Bedingungen ist gerade nicht erreichbar.")}
        </p>
      ) : (
        <>
          {compare}

          <div className="mt-6">
            {/* Reserved before the scene arrives, so nothing below moves when it does. */}
            <div className="relative aspect-[4/5] w-full overflow-hidden rounded-lg border border-line bg-[#1a2438] sm:aspect-[16/10]">
              {scene}
            </div>
            {/* Reserved, so a caption arriving with the verdicts moves nothing below it. */}
            <div className="mt-3 min-h-10 sm:min-h-5">{caption}</div>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
              <p className="text-sm" data-testid="house-tally" aria-live="polite">
                {status === "loading"
                  ? t("Bedingungen werden geprüft …")
                  : t(
                      "{good} von {total} Schäden bezahlt, {wait} begrenzt oder mit möglicher Kürzung, {bad} nicht versichert.",
                      { good: counts.good, total: used.length, wait: counts.wait, bad: counts.bad },
                    )}
              </p>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label={t("Farben")}>
                {LEGEND.map(([tone, text]) => (
                  <li key={tone} className="flex items-center gap-1.5">
                    <span className={`inline-block size-2.5 rounded-full ${DOT[tone]}`} aria-hidden="true" />
                    {text}
                  </li>
                ))}
                {legendNotes.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </div>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label={t("Orte im Haus")}>
              {places.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    data-testid="house-place"
                    data-place={place.id}
                    data-tone={place.tone}
                    aria-pressed={selected === place.id}
                    onClick={() => onSelect(place.id)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-md border border-line bg-card px-3 py-2 text-left text-sm hover:border-ink aria-pressed:border-ink aria-pressed:ring-1 aria-pressed:ring-ink"
                  >
                    <span className={`size-3 shrink-0 rounded-full ${DOT[place.tone]}`} aria-hidden="true" />
                    <span>
                      <span className="font-medium">{place.label}</span>
                      <span className="text-muted">: {place.verdictText ?? t("wird geprüft")}</span>
                      {place.note?.map((line) => (
                        <span key={line} className="block text-muted text-xs">
                          {line}
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* A fixed height: answers of different length never move what follows. */}
          <div
            aria-live="polite"
            className={
              open === null ? "mt-6" : "mt-6 h-[26rem] overflow-y-auto rounded-lg border border-line p-3 sm:h-96"
            }
            data-testid="house-proof"
            {...(open === null
              ? {}
              : { tabIndex: 0, role: "region", "aria-label": t("Begründung: {place}", { place: open.label }) })}
          >
            {open === null ? null : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm">
                    <span className="font-medium">{open.label}.</span> {open.scenario}
                  </p>
                  <button
                    type="button"
                    onClick={onClear}
                    className="min-h-9 shrink-0 rounded-md border border-line px-3 text-sm hover:border-ink"
                  >
                    {t("Ganzes Haus")}
                  </button>
                </div>
                {asking ? <p className="mt-2 text-sm text-muted">{t("Bedingungen werden geprüft …")}</p> : null}
                {problem === null ? null : <p className="mt-2 text-sm text-bad">{problem}</p>}
                {verdict === null ? null : (
                  <div className="mt-3">
                    <VerdictCard verdict={verdict} />
                  </div>
                )}
              </>
            )}
          </div>
          {after}
        </>
      )}
    </section>
  );
}
