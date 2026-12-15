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
/** A note may rise this far above where it would first stand; further, it is dropped (focus still shows it). */
export const MAX_RISE = 16;
/** The dot a note points at, as an obstacle: no note covers another note's object. */
const DOT = 6;

/**
 * Top-left of each note, in pixels of the scene box. Greedy, in the given order. A note
 * first tries to stand centred above its anchor (NOTE_GAP clear of it), then beside it,
 * right then left, at its height; if none is clear of the earlier notes, the room labels
 * and every anchor, all three move up in 8 px steps. A note whose anchor is outside the box,
 * that would leave the box, or that would rise more than MAX_RISE, is dropped.
 */
export function placeNotes(
  anchors: Readonly<Partial<Record<string, readonly [number, number]>>>,
  ids: readonly string[],
  box: { w: number; h: number },
  sizes: Readonly<Partial<Record<string, { w: number; h: number }>>>,
  labels: readonly NoteRect[],
): Record<string, [number, number]> {
  const inside = ([x, y]: readonly [number, number]) => x >= 0 && x <= box.w && y >= 0 && y <= box.h;
  const dots: NoteRect[] = ids.flatMap((id) => {
    const a = anchors[id];
    return a === undefined || !inside(a) ? [] : [{ x: a[0] - DOT / 2, y: a[1] - DOT / 2, w: DOT, h: DOT }];
  });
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
    const clear = (r: NoteRect) =>
      r.x >= 0 && r.x + r.w <= box.w && r.y >= 0 && ![...placed, ...labels, ...dots].some((o) => overlaps(r, o));
    let spot: NoteRect | undefined;
    for (let rise = 0; rise <= MAX_RISE && spot === undefined; rise += STEP) {
      const candidates: NoteRect[] = [
        { x: Math.min(Math.max(0, ax - w / 2), Math.max(0, box.w - w)), y: ay - NOTE_GAP - h - rise, w, h },
        { x: ax + NOTE_GAP, y: ay - h / 2 - rise, w, h },
        { x: ax - NOTE_GAP - w, y: ay - h / 2 - rise, w, h },
      ];
      spot = candidates.find(clear);
    }
    if (spot !== undefined) {
      placed.push(spot);
      result[id] = [spot.x, spot.y];
    }
  }
  return result;
}
