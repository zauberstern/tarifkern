/**
 * "Das Haus": seven places in and around a home, each with one described claim.
 * The server decides every verdict (rules and verified citations); this module only
 * says which claim belongs to which place, and which colour a verdict gets.
 * No coverage logic lives here.
 */

export type PlaceId = "dach" | "terrasse" | "kueche" | "flur" | "bad" | "keller" | "cafe";

export type HouseClaim = {
  peril: string;
  amountCents: number;
  negligence?: string;
  location?: string;
  itemClass?: string;
  circumstance?: string;
};

type Place = {
  id: PlaceId;
  /** Name of the place, used in the button. */
  label: string;
  /** What happens there, with the assumed loss stated. */
  scenario: string;
};

/** In the order a screen reader meets them: top to bottom, left to right, then outside. */
import { t } from "../i18n";
export const PLACES: readonly Place[] = [
  {
    id: "dach",
    label: t("Dach"),
    scenario: t("Sturm deckt das Dach ab, Regen verdirbt Möbel: 2.500 € Schaden."),
  },
  {
    id: "terrasse",
    label: t("Wohnzimmer"),
    scenario: t("Einbruch durch die Terrassentür, Schmuck gestohlen: 8.000 € Schaden."),
  },
  {
    id: "kueche",
    label: t("Küche"),
    scenario: t("Herd angelassen und gegangen, die Küche brennt: 6.000 € Schaden."),
  },
  {
    id: "flur",
    label: t("Flur"),
    scenario: t("Das Fahrrad wird aus dem Hausflur gestohlen: 1.200 € Schaden."),
  },
  {
    id: "bad",
    label: t("Bad"),
    scenario: t("Ein Rohr im Bad platzt, Wasser zerstört Hausrat: 4.000 € Schaden."),
  },
  { id: "keller", label: t("Keller"), scenario: t("Starkregen flutet den Keller: 5.000 € Schaden.") },
  {
    id: "cafe",
    label: t("Café"),
    scenario: t("Unterwegs wird Ihnen der Laptop entrissen: 1.500 € Schaden."),
  },
];

export const HOUSE_CLAIMS: Readonly<Record<PlaceId, HouseClaim>> = {
  dach: { peril: "sturm_hagel", amountCents: 250_000 },
  terrasse: { peril: "einbruchdiebstahl", amountCents: 800_000, itemClass: "wertsachen" },
  kueche: { peril: "brand", amountCents: 600_000, negligence: "grob" },
  flur: { peril: "fahrraddiebstahl", amountCents: 120_000, itemClass: "fahrrad" },
  bad: { peril: "leitungswasser", amountCents: 400_000 },
  keller: { peril: "elementar", amountCents: 500_000 },
  cafe: { peril: "einbruchdiebstahl", amountCents: 150_000, location: "unterwegs" },
};

export const OUTCOMES = ["COVERED", "LIMITED", "REDUCTION_POSSIBLE", "NOT_COVERED", "UNDETERMINED"] as const;

/** good: paid as claimed; wait: paid, but limited or open to a cut; bad: not paid; none: unknown. */
export type Tone = "good" | "wait" | "bad" | "none";

const TONE: Readonly<Record<string, Tone>> = {
  COVERED: "good",
  LIMITED: "wait",
  REDUCTION_POSSIBLE: "wait",
  NOT_COVERED: "bad",
  UNDETERMINED: "none",
};

export const tone = (outcome: string): Tone => (Object.hasOwn(TONE, outcome) ? (TONE[outcome] as Tone) : "none");

type Cell = { outcome: string; payoutCents: number };
export type Painted = { tone: Tone; outcome: string | null; payoutCents: number | null };

/** Every place gets a colour; one without a verdict yet stays grey. */
export function paint(cells: Readonly<Partial<Record<string, Cell>>> | undefined): Record<PlaceId, Painted> {
  const painted = {} as Record<PlaceId, Painted>;
  for (const { id } of PLACES) {
    const cell = cells?.[id];
    painted[id] =
      cell === undefined
        ? { tone: "none", outcome: null, payoutCents: null }
        : { tone: tone(cell.outcome), outcome: cell.outcome, payoutCents: cell.payoutCents };
  }
  return painted;
}

export function tally(painted: Readonly<Record<PlaceId, Painted>>): Record<Tone, number> {
  const counts: Record<Tone, number> = { good: 0, wait: 0, bad: 0, none: 0 };
  for (const { id } of PLACES) {
    counts[painted[id].tone] += 1;
  }
  return counts;
}

const WORD: Readonly<Record<string, string>> = {
  COVERED: t("bezahlt"),
  LIMITED: t("Grenze"),
  REDUCTION_POSSIBLE: t("Kürzung"),
  NOT_COVERED: t("nicht versichert"),
};

/** The verdict in one or two words, for a room's label in the picture. */
export const verdictWord = (outcome: string | null): string =>
  outcome !== null && Object.hasOwn(WORD, outcome) ? (WORD[outcome] as string) : t("offen");
