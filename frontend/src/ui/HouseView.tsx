import type { ReactNode } from "react";
import { fieldInput } from "./Shell";
import { type ProverVerdict, VerdictCard } from "./VerdictCard";

export type HouseTone = "good" | "wait" | "bad" | "none";
export type HouseBox = { x: number; y: number; w: number; h: number };
export type HousePlan = { width: number; height: number; houseWidth: number; rooms: Record<string, HouseBox> };
export type HousePlace = {
  id: string;
  label: string;
  scenario: string;
  tone: HouseTone;
  /** What the tariff does for this claim, in words; null while unknown. */
  verdictText: string | null;
};
export type HouseTariff = { id: string; label: string };

type Props = {
  status: "waiting" | "loading" | "ready" | "failed";
  plan: HousePlan;
  places: readonly HousePlace[];
  tariffs: readonly HouseTariff[];
  tariffId: string | null;
  onTariff: (id: string) => void;
  selected: string | null;
  onSelect: (id: string) => void;
  verdict: ProverVerdict | null;
  asking: boolean;
  problem: string | null;
  /** Drawn instead of the floor plan when given (the 3D scene); the buttons stay either way. */
  scene?: ReactNode;
  /** Below the verdict: the simulated year. */
  after?: ReactNode;
};

const FILL: Record<HouseTone, string> = {
  good: "fill-good/25",
  wait: "fill-wait/30",
  bad: "fill-bad/25",
  none: "fill-line/40",
};
const DOT: Record<HouseTone, string> = {
  good: "bg-good",
  wait: "bg-wait",
  bad: "bg-bad",
  none: "bg-line",
};
const LEGEND: [HouseTone, string][] = [
  ["good", "bezahlt"],
  ["wait", "begrenzt oder Kürzung möglich"],
  ["bad", "nicht versichert"],
  ["none", "offen"],
];

/** The cross-section: roof, rooms, cellar, café. Pure decoration; the buttons below carry everything. */
export function FloorPlanDrawing({
  plan,
  places,
  selected,
}: {
  plan: HousePlan;
  places: readonly HousePlace[];
  selected: string | null;
}) {
  const pad = 0.4;
  return (
    <svg
      aria-hidden="true"
      data-testid="house-plan"
      viewBox={`${-pad} ${-pad} ${plan.width + 2 * pad} ${plan.height + 2 * pad}`}
      className="h-auto w-full"
    >
      {places.map((place) => {
        const box = plan.rooms[place.id];
        if (box === undefined) {
          return null;
        }
        const roof = place.id === "dach";
        const shape = roof
          ? `${box.x},${box.y + box.h} ${box.x + box.w / 2},${box.y} ${box.x + box.w},${box.y + box.h}`
          : `${box.x},${box.y} ${box.x + box.w},${box.y} ${box.x + box.w},${box.y + box.h} ${box.x},${box.y + box.h}`;
        return (
          <g key={place.id} data-place={place.id} data-tone={place.tone}>
            <polygon
              points={shape}
              className={`${FILL[place.tone]} stroke-ink transition-[fill] duration-300 motion-reduce:transition-none`}
              strokeWidth={selected === place.id ? 0.12 : 0.04}
            />
            <text
              x={box.x + box.w / 2}
              y={box.y + box.h * (roof ? 0.72 : 0.55)}
              textAnchor="middle"
              className="fill-ink"
              fontSize={0.42}
            >
              {place.label}
            </text>
          </g>
        );
      })}
      <line
        x1={-pad}
        x2={plan.width + pad}
        y1={plan.height - 2.4}
        y2={plan.height - 2.4}
        className="stroke-muted"
        strokeWidth={0.05}
      />
    </svg>
  );
}

export function HouseView({
  status,
  plan,
  places,
  tariffs,
  tariffId,
  onTariff,
  selected,
  onSelect,
  verdict,
  asking,
  problem,
  scene,
  after,
}: Props) {
  const open = places.find((p) => p.id === selected) ?? null;
  const counts = { good: 0, wait: 0, bad: 0, none: 0 };
  for (const place of places) {
    counts[place.tone] += 1;
  }

  return (
    <section aria-labelledby="house-heading" data-testid="house" className="mt-12 min-h-[34rem]">
      <h2 id="house-heading" className="text-lg font-semibold">
        Was zahlt welcher Tarif in Ihrem Zuhause?
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted">
        Sieben Schäden, wie sie oft vorkommen. Ob und wie viel gezahlt wird, steht in den Bedingungen des Tarifs; jede
        Antwort zeigt den Satz, auf dem sie beruht.
      </p>

      {status === "waiting" ? (
        <p className="mt-6 text-sm text-muted">Erscheint, sobald alle Angebote da sind.</p>
      ) : status === "failed" ? (
        <p role="alert" className="mt-6 text-sm text-bad">
          Die Prüfung der Bedingungen ist gerade nicht erreichbar.
        </p>
      ) : (
        <>
          <div className="mt-5 max-w-md">
            <label htmlFor="house-tariff" className="text-sm font-medium">
              Tarif
            </label>
            <select
              id="house-tariff"
              value={tariffId ?? ""}
              onChange={(e) => onTariff(e.target.value)}
              className={`${fieldInput} mt-1`}
            >
              {tariffs.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div>
              <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-line bg-card p-2">
                {scene ?? <FloorPlanDrawing plan={plan} places={places} selected={selected} />}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Farben">
                {LEGEND.map(([tone, text]) => (
                  <li key={tone} className="flex items-center gap-1.5">
                    <span className={`inline-block size-2.5 rounded-full ${DOT[tone]}`} aria-hidden="true" />
                    {text}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm" data-testid="house-tally" aria-live="polite">
                {status === "loading"
                  ? "Bedingungen werden geprüft …"
                  : `${counts.good} von ${places.length} Schäden bezahlt, ${counts.wait} begrenzt oder mit möglicher Kürzung, ${counts.bad} nicht versichert.`}
              </p>
            </div>

            <div>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1" aria-label="Orte im Haus">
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
                        <span className="text-muted">: {place.verdictText ?? "wird geprüft"}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* A fixed height: answers of different length never move what follows. */}
          <div
            aria-live="polite"
            className={
              open === null ? "mt-6" : "mt-6 h-[26rem] overflow-y-auto rounded-lg border border-line p-3 sm:h-96"
            }
            data-testid="house-proof"
            {...(open === null ? {} : { tabIndex: 0, role: "region", "aria-label": `Begründung: ${open.label}` })}
          >
            {open === null ? null : (
              <>
                <p className="text-sm">
                  <span className="font-medium">{open.label}.</span> {open.scenario}
                </p>
                {asking ? <p className="mt-2 text-sm text-muted">Bedingungen werden geprüft …</p> : null}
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
