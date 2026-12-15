/**
 * The Altbau of "Das Haus", as data. Metres; y up, x to the right, z toward the viewer.
 * The cut face is z = 0 (the front wall is removed), the back wall stands at z = -depth.
 * Furniture positions are the bottom centre of a model; a model faces +z at rotY 0.
 * The renderer builds walls, slabs and roof from these boxes; nothing here is drawn.
 */
import type { PlaceId } from "./house";

export type Vec3 = readonly [number, number, number];
export type Hazard = "roof" | "door" | "fire" | "bike" | "pipe" | "flood" | "snatch";
export type Furniture = { model: string; at: Vec3; rotY: number };
export type Room = {
  place: PlaceId;
  min: Vec3;
  max: Vec3;
  /** Where the room's lamp hangs. */
  light: Vec3;
  window: "back" | null;
  hazard: Hazard;
  /** Where the hazard shows and its vignette plays. */
  anchor: Vec3;
  /** Where the room's note is pinned: at the thing at risk. */
  note: Vec3;
  /** The thing at risk itself, as a box: no note is ever drawn over it. */
  object?: { min: Vec3; max: Vec3 };
  furniture: readonly Furniture[];
  /** Model pairs allowed to overlap, e.g. a parasol pole through a table. */
  nested?: readonly (readonly [string, string])[];
};
/**
 * The street the house stands in, in the same metres. The facades of the row stand at z = 0;
 * the pavement runs from there toward the viewer to the kerb, then the road. In front of the
 * house (x within `cut`) the street is cut away like the house's front wall, so the cellar
 * shows through the section. Neighbours flank the house with a narrow gap on each side.
 */
export type Street = {
  /** Pavement depth, facade to kerb. */
  pavement: number;
  kerb: number;
  /** Road width, kerb to kerb. */
  road: number;
  /** How far the road lies below the pavement. */
  drop: number;
  /** x range of the section in front of the house, at the facades: no street there. */
  cut: readonly [number, number];
  /**
   * How far the cut's left and right sides lean in per metre toward the viewer: along the
   * resting camera's sight, so its cut faces stay out of view and the cellar in view.
   */
  taper: readonly [number, number];
  left: { x0: number; x1: number; height: number };
  right: { x0: number; x1: number; height: number };
  /** Depth of the neighbours, from their facades back. */
  depth: number;
};

export type HouseLayout = {
  width: number;
  depth: number;
  storey: number;
  slab: number;
  roofPitchDeg: number;
  rooms: readonly Room[];
  bounds: { min: Vec3; max: Vec3 };
  street: Street;
};

const QUARTER = Math.PI / 2;
const LAPTOP_X = 10.64;
const LAPTOP_Z = 1.4;
const LAPTOP_ROT = -QUARTER - 0.25;
const f = (model: string, x: number, y: number, z: number, rotY = 0): Furniture => ({ model, at: [x, y, z], rotY });

// Heights: cellar -2.3..-0.2, ground 0..2.7, upper 2.9..5.6, attic 5.8 up to the ridge.
const CELLAR = -2.3;
const GROUND = 0;
const UPPER = 2.9;
const ATTIC = 5.8;

export const ALTBAU: HouseLayout = {
  width: 8,
  depth: 4.5,
  storey: 2.9,
  slab: 0.2,
  roofPitchDeg: 40,
  rooms: [
    {
      place: "dach",
      min: [0.25, ATTIC, -4.25],
      max: [7.75, 8.6, -0.2],
      light: [4, 7.6, -2.4],
      window: null,
      hazard: "roof",
      anchor: [5.4, 8.4, -2.2],
      // On the right slope, where the loose tiles lie: the ridge itself carries the label.
      note: [6.2, 7.1, -0.6],
      furniture: [
        f("bedDouble", 4, ATTIC, -3.15),
        f("sideTable", 2.55, ATTIC, -3.9),
        f("lampRoundTable", 2.55, ATTIC + 0.73, -3.9),
        f("rugRound", 4, ATTIC, -1.7),
        f("cardboardBoxClosed", 1.0, ATTIC, -2.0),
      ],
    },
    {
      place: "kueche",
      min: [0.25, UPPER, -4.25],
      max: [4.34, 5.6, -0.2],
      light: [2.2, 5.15, -2.2],
      window: "back",
      hazard: "fire",
      anchor: [2.6, UPPER + 0.85, -3.8],
      // At the stove's top right corner: the note stands beside it, never over it.
      note: [2.95, UPPER + 0.95, -3.5],
      object: { min: [2.25, UPPER, -4.15], max: [2.95, UPPER + 0.95, -3.45] },
      furniture: [
        f("kitchenFridgeLarge", 0.75, UPPER, -3.82),
        f("kitchenCabinet", 1.7, UPPER, -3.8),
        f("kitchenStove", 2.6, UPPER, -3.8),
        f("kitchenSink", 3.5, UPPER, -3.8),
        f("kitchenCabinetUpper", 1.7, UPPER + 1.55, -4.03),
        f("hoodModern", 2.6, UPPER + 1.45, -3.97),
        f("tableRound", 2.4, UPPER, -1.5),
        f("chair", 1.55, UPPER, -1.5, QUARTER),
        f("chair", 3.25, UPPER, -1.5, -QUARTER),
        f("lampSquareCeiling", 2.2, 5.6 - 0.46, -2.2),
      ],
    },
    {
      place: "bad",
      min: [4.46, UPPER, -4.25],
      max: [7.75, 5.6, -0.2],
      light: [6.1, 5.15, -2.2],
      window: "back",
      hazard: "pipe",
      anchor: [6.25, 3.3, -4.15],
      // At the sink, where the pipe bursts: the object at risk for this claim, not the tub.
      note: [6.25, UPPER + 0.95, -3.85],
      object: { min: [5.95, UPPER, -4.2], max: [6.55, UPPER + 0.95, -3.7] },
      furniture: [
        f("bathtub", 7.15, UPPER, -2.6, QUARTER),
        // Clear of the partition: from the resting camera, the left wall's cut hides the back left.
        f("toilet", 5.4, UPPER, -3.78),
        f("bathroomSink", 6.25, UPPER, -3.95),
        f("bathroomMirror", 6.25, UPPER + 1.3, -4.09),
        // In the back corner beside the tub, below the window: never in front of the toilet.
        f("pottedPlant", 7.45, UPPER, -3.98),
      ],
    },
    {
      place: "terrasse",
      min: [0.25, GROUND, -4.25],
      max: [4.94, 2.7, -0.2],
      light: [2.1, 2.25, -2.3],
      window: "back",
      hazard: "door",
      anchor: [3.9, 1.1, -4.2],
      // At the door's left jamb: the note stands beside the door, over the wall, never over the door.
      note: [3.45, 1.3, -4.1],
      object: { min: [3.45, GROUND, -4.25], max: [4.35, 2.1, -4.05] },
      furniture: [
        f("loungeSofa", 1.7, GROUND, -3.8),
        f("rugRectangle", 1.9, GROUND, -2.5),
        f("tableCoffee", 1.9, GROUND, -2.5),
        f("lampRoundFloor", 0.6, GROUND, -3.9),
        f("loungeChair", 3.3, GROUND, -1.9, -QUARTER),
        f("bookcaseOpen", 0.5, GROUND, -1.6, QUARTER),
        f("pottedPlant", 4.6, GROUND, -3.95),
        f("lampSquareCeiling", 2.1, 2.7 - 0.46, -2.3),
      ],
    },
    {
      place: "flur",
      min: [5.06, GROUND, -4.25],
      max: [7.75, 2.7, -0.2],
      light: [6.4, 2.25, -2.3],
      window: null,
      hazard: "bike",
      // The bike stands in the hall on its stand, clear of the left wall's cut.
      anchor: [6.45, GROUND, -2.3],
      note: [6.45, 1.0, -2.3],
      object: { min: [5.55, GROUND, -2.4], max: [7.35, 1.0, -2.2] },
      furniture: [
        f("coatRackStanding", 7.4, GROUND, -1.2),
        f("rugDoormat", 7.25, GROUND, -3.75),
        f("lampSquareCeiling", 6.4, 2.7 - 0.46, -2.3),
      ],
    },
    {
      place: "keller",
      min: [0.25, CELLAR, -4.25],
      max: [7.75, -0.2, -0.2],
      light: [4, -0.6, -2.3],
      window: null,
      hazard: "flood",
      anchor: [4, CELLAR, -2.2],
      note: [4, CELLAR + 0.4, -1.6],
      furniture: [
        f("washerDryerStacked", 0.9, CELLAR, -3.85),
        f("washer", 1.85, CELLAR, -3.85),
        f("cardboardBoxClosed", 4.2, CELLAR, -3.8),
        f("cardboardBoxOpen", 5.0, CELLAR, -3.55),
        f("bookcaseOpenLow", 6.6, CELLAR, -3.9),
        f("lampSquareCeiling", 4, -0.2 - 0.46, -2.3),
      ],
    },
    {
      place: "cafe",
      // On the pavement before the right neighbour's shopfront, a walkway left to the kerb.
      min: [9.6, GROUND, 0.3],
      max: [12.8, 2.8, 2.75],
      // The parasol stands where the light hangs: through the table's centre.
      light: [11.0, 2.3, 1.55],
      window: null,
      hazard: "snatch",
      anchor: [11.0, 0.7, 1.55],
      note: [10.7, 1.0, 1.45],
      object: { min: [10.45, 0.7, 1.2], max: [10.85, 0.95, 1.6] },
      furniture: [
        f("tableRound", 11.0, GROUND, 1.55),
        f("chairRounded", 10.1, GROUND, 1.55, QUARTER),
        // Toward the chair and turned to it, clear of the pole as the camera sees it.
        f("laptop", LAPTOP_X, 0.7, LAPTOP_Z, LAPTOP_ROT),
        // In the corner by the shopfront, on its own, well clear of the table.
        f("pottedPlant", 12.5, GROUND, 0.55),
      ],
      nested: [["parasol", "tableRound"]],
    },
  ],
  bounds: { min: [-0.3, -2.5, -4.75], max: [12.8, 9.3, 2.75] },
  street: {
    pavement: 3.6,
    kerb: 0.15,
    road: 6.4,
    drop: 0.12,
    cut: [-1.3, 8.3],
    taper: [0.08, 0.24],
    left: { x0: -9.3, x1: -1.3, height: 9.4 },
    right: { x0: 9.3, x1: 17.3, height: 9.1 },
    depth: 11,
  },
};

export const FURNITURE_MODELS: readonly string[] = [
  "bathroomMirror",
  "bathroomSink",
  "bathtub",
  "bedDouble",
  "bookcaseOpen",
  "bookcaseOpenLow",
  "cardboardBoxClosed",
  "cardboardBoxOpen",
  "chair",
  "chairRounded",
  "coatRackStanding",
  "hoodModern",
  "kitchenCabinet",
  "kitchenCabinetUpper",
  "kitchenFridgeLarge",
  "kitchenSink",
  "kitchenStove",
  "lampRoundFloor",
  "lampRoundTable",
  "lampSquareCeiling",
  "laptop",
  "loungeChair",
  "loungeSofa",
  "pottedPlant",
  "rugDoormat",
  "rugRectangle",
  "rugRound",
  "sideTable",
  "tableCoffee",
  "tableRound",
  "toilet",
  "washer",
  "washerDryerStacked",
];
