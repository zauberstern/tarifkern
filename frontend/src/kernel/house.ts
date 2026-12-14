/**
 * "Das Haus": seven places in and around a home, each with one described claim.
 * The server decides every verdict (rules and verified citations); this module only
 * says which claim belongs to which place, which colour a verdict gets, and where
 * each place sits in the drawing. No coverage logic lives here.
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

export type Place = {
  id: PlaceId;
  /** Name of the place, used in the button. */
  label: string;
  /** What happens there, with the assumed loss stated. */
  scenario: string;
};

/** In the order a screen reader meets them: top to bottom, left to right, then outside. */
export const PLACES: readonly Place[] = [
  { id: "dach", label: "Dach", scenario: "Sturm deckt das Dach ab, Regen verdirbt Möbel: 2.500 € Schaden." },
  {
    id: "terrasse",
    label: "Wohnzimmer",
    scenario: "Einbruch durch die Terrassentür, Schmuck gestohlen: 8.000 € Schaden.",
  },
  { id: "kueche", label: "Küche", scenario: "Herd angelassen und gegangen, die Küche brennt: 6.000 € Schaden." },
  { id: "flur", label: "Flur", scenario: "Das Fahrrad wird aus dem Hausflur gestohlen: 1.200 € Schaden." },
  { id: "bad", label: "Bad", scenario: "Ein Rohr im Bad platzt, Wasser zerstört Hausrat: 4.000 € Schaden." },
  { id: "keller", label: "Keller", scenario: "Starkregen flutet den Keller: 5.000 € Schaden." },
  { id: "cafe", label: "Café", scenario: "Unterwegs wird Ihnen der Laptop entrissen: 1.500 € Schaden." },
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

export type Cell = { outcome: string; payoutCents: number };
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

export type Box = { x: number; y: number; w: number; h: number };
export type FloorPlan = {
  /** Metres; y grows downwards. */
  width: number;
  height: number;
  houseWidth: number;
  rooms: Record<PlaceId, Box>;
};

const ROOF = 2.4;
const STOREY = 2.8;
const CELLAR = 2.4;
const GAP = 1.5;
const CAFE = 4;
/** Share of the storey's width, left to right. */
const ROW: readonly [PlaceId, number][] = [
  ["terrasse", 0.34],
  ["kueche", 0.24],
  ["flur", 0.16],
  ["bad", 0.26],
];

/**
 * A cross-section of the home: roof, one storey, cellar, and a café beside it. The
 * width follows the living area (the style is fixed), so a bigger flat looks bigger.
 */
export function floorPlan(livingAreaSqm: number): FloorPlan {
  const houseWidth = Math.max(6, 1.3 * Math.sqrt(Math.max(1, livingAreaSqm)));
  const rooms = {} as Record<PlaceId, Box>;
  rooms.dach = { x: 0, y: 0, w: houseWidth, h: ROOF };
  let x = 0;
  for (const [id, share] of ROW) {
    rooms[id] = { x, y: ROOF, w: houseWidth * share, h: STOREY };
    x += houseWidth * share;
  }
  rooms.keller = { x: 0, y: ROOF + STOREY, w: houseWidth, h: CELLAR };
  rooms.cafe = { x: houseWidth + GAP, y: ROOF, w: CAFE, h: STOREY };
  return { width: houseWidth + GAP + CAFE, height: ROOF + STOREY + CELLAR, houseWidth, rooms };
}
