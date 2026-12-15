/**
 * Which rooms say what they pay in the picture, and where their notes stand. Pure: the
 * scene measures, the page decides, the notes are drawn where this puts them.
 */
import { PLACES, type PlaceId } from "./house";

/**
 * An owned room as a note candidate. `paid`: the shown tariff pays its example claim in
 * full. `weightCents`: how much is in play there (the gap to full payment, or in compare
 * mode the payout difference); larger first.
 */
export type NoteCandidate = { place: PlaceId; paid: boolean; weightCents: number };
export type NoteRect = { x: number; y: number; w: number; h: number };

/** Notes at once from the wide breakpoint up; the rest are reached by focusing a room. */
export const MAX_NOTES = 4;
/** The gap between a note and the point it talks about: room for its leader line. */
export const NOTE_GAP = 10;
const STEP = 8;

const order = (id: PlaceId) => PLACES.findIndex((p) => p.id === id);

/**
 * The rooms whose notes show. `places` are the owned rooms only, so a room the household
 * does not have never gets a note. A focused room shows its own note alone, at any width;
 * below the wide breakpoint nothing else ever does. Wide: rooms not paid in full, or in
 * compare mode the rooms that change; at most four, the largest weight first.
 */
export function notesToShow(
  places: readonly NoteCandidate[],
  changed: ReadonlySet<PlaceId>,
  comparing: boolean,
  focus: PlaceId | null,
  wide: boolean,
): PlaceId[] {
  if (focus !== null) {
    return places.some((p) => p.place === focus) ? [focus] : [];
  }
  if (!wide) {
    return [];
  }
  return places
    .filter((p) => (comparing ? changed.has(p.place) : !p.paid))
    .sort((a, b) => b.weightCents - a.weightCents || order(a.place) - order(b.place))
    .slice(0, MAX_NOTES)
    .map((p) => p.place);
}

const overlaps = (a: NoteRect, b: NoteRect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** A note may move this far from where it would first stand; further, it is dropped (focus still shows it). */
export const MAX_RISE = 16;
/** The dot a note points at, as an obstacle: no note covers another note's object. */
const DOT = 6;

/**
 * The side of the house a room's note may stand on when there is no room for it inside: the
 * margin beside the outer wall nearest the room. The roof and the café have none.
 */
export const MARGIN: Readonly<Partial<Record<PlaceId, "left" | "right">>> = {
  kueche: "left",
  terrasse: "left",
  keller: "left",
  flur: "right",
  bad: "right",
};
/** Steps tried in the margin, up first: the note stays at its anchor's height within MAX_RISE. */
const SHIFTS = [0, -STEP, STEP, -2 * STEP, 2 * STEP];

/** Rooms share their walls on screen: overlaps up to this many pixels do not count as crossing. */
const SEAM = 2;
const within = (r: NoteRect, room: NoteRect) =>
  r.x >= room.x - SEAM &&
  r.y >= room.y - SEAM &&
  r.x + r.w <= room.x + room.w + SEAM &&
  r.y + r.h <= room.y + room.h + SEAM;
const crosses = (r: NoteRect, room: NoteRect) =>
  Math.min(r.x + r.w, room.x + room.w) - Math.max(r.x, room.x) > SEAM &&
  Math.min(r.y + r.h, room.y + room.h) - Math.max(r.y, room.y) > SEAM;

/**
 * Top-left of each note, in pixels of the scene box. Greedy, in the given order. A note
 * tries to stand centred above its anchor (NOTE_GAP clear of it), then beside it, right then
 * left, moving up in 8 px steps; only then below it, moving down. A spot
 * inside the anchor's own room wins over any other; failing that, a spot that crosses into
 * no other room (outside the house). Failing both, a room with a MARGIN stands beside the
 * house at its anchor's height (a horizontal leader of any length), clear of every room,
 * the café included. Never over an earlier note, a room label, any note's dot or the object
 * any shown note talks about. A note whose anchor is outside the box, that finds no spot in
 * the box, or that would move more than MAX_RISE, is dropped.
 */
export function placeNotes(
  anchors: Readonly<Partial<Record<string, readonly [number, number]>>>,
  ids: readonly string[],
  box: { w: number; h: number },
  sizes: Readonly<Partial<Record<string, { w: number; h: number }>>>,
  labels: readonly NoteRect[],
  rooms: Readonly<Partial<Record<string, NoteRect>>> = {},
  objects: Readonly<Partial<Record<string, NoteRect>>> = {},
): Record<string, [number, number]> {
  // The things the shown notes talk about (bike, stove, sink …): no note covers any of them.
  const things = ids.flatMap((id) => {
    const rect = objects[id];
    return rect === undefined ? [] : [rect];
  });
  const inside = ([x, y]: readonly [number, number]) => x >= 0 && x <= box.w && y >= 0 && y <= box.h;
  const dots: NoteRect[] = ids.flatMap((id) => {
    const a = anchors[id];
    return a === undefined || !inside(a) ? [] : [{ x: a[0] - DOT / 2, y: a[1] - DOT / 2, w: DOT, h: DOT }];
  });
  // The house's outer walls on screen: every room but the café.
  const walls = Object.entries(rooms).flatMap(([id, rect]) => (id === "cafe" || rect === undefined ? [] : [rect]));
  const left = Math.min(...walls.map((r) => r.x));
  const right = Math.max(...walls.map((r) => r.x + r.w));
  const allRooms = Object.values(rooms).flatMap((rect) => (rect === undefined ? [] : [rect]));
  const placed: NoteRect[] = [];
  const result: Record<string, [number, number]> = {};
  for (const id of ids) {
    const anchor = anchors[id];
    const size = sizes[id];
    if (anchor === undefined || size === undefined || !inside(anchor)) {
      continue;
    }
    const [ax, ay] = anchor;
    const { w, h } = size;
    const own = rooms[id];
    const others = Object.entries(rooms).flatMap(([other, rect]) => (other === id || rect === undefined ? [] : [rect]));
    const clear = (r: NoteRect) =>
      r.x >= 0 &&
      r.x + r.w <= box.w &&
      r.y >= 0 &&
      r.y + r.h <= box.h &&
      ![...placed, ...labels, ...dots, ...things].some((o) => overlaps(r, o));
    const tiers: ((r: NoteRect) => boolean)[] = [
      ...(own === undefined ? [] : [(r: NoteRect) => within(r, own)]),
      (r: NoteRect) => !others.some((room) => crosses(r, room)),
    ];
    let spot: NoteRect | undefined;
    for (const tier of tiers) {
      const centred = Math.min(Math.max(0, ax - w / 2), Math.max(0, box.w - w));
      // Above and beside first, rising; only then below, sinking.
      for (let rise = 0; rise <= MAX_RISE && spot === undefined; rise += STEP) {
        const candidates: NoteRect[] = [
          { x: centred, y: ay - NOTE_GAP - h - rise, w, h },
          { x: ax + NOTE_GAP, y: ay - h / 2 - rise, w, h },
          { x: ax - NOTE_GAP - w, y: ay - h / 2 - rise, w, h },
        ];
        spot = candidates.find((r) => clear(r) && tier(r));
      }
      for (let sink = 0; sink <= MAX_RISE && spot === undefined; sink += STEP) {
        const below = { x: centred, y: ay + NOTE_GAP + sink, w, h };
        spot = clear(below) && tier(below) ? below : undefined;
      }
      if (spot !== undefined) {
        break;
      }
    }
    const side = MARGIN[id as PlaceId];
    if (spot === undefined && side !== undefined && walls.length > 0) {
      const x = side === "left" ? left - NOTE_GAP - w : right + NOTE_GAP;
      spot = SHIFTS.map((shift) => ({ x, y: ay - h / 2 + shift, w, h })).find(
        (r) => clear(r) && !allRooms.some((room) => crosses(r, room)),
      );
    }
    if (spot !== undefined) {
      placed.push(spot);
      result[id] = [spot.x, spot.y];
    }
  }
  return result;
}
