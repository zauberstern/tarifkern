import { useLayoutEffect, useRef, useState } from "react";
import { lang } from "../i18n";

export type NoteRect = { x: number; y: number; w: number; h: number };
export type HouseNote = {
  place: string;
  lines: string[];
  /** The point the note talks about, in pixels of the scene box. */
  at: [number, number];
};
/** Top-left of each note that fits, given the anchors, the measured note sizes, the room labels and rooms. */
type ArrangeNotes = (
  anchors: Readonly<Record<string, readonly [number, number]>>,
  ids: readonly string[],
  box: { w: number; h: number },
  sizes: Readonly<Record<string, { w: number; h: number }>>,
  labels: readonly NoteRect[],
  rooms: Readonly<Record<string, NoteRect>>,
  objects: Readonly<Record<string, NoteRect>>,
) => Record<string, [number, number]>;

type Props = {
  notes: readonly HouseNote[];
  box: { w: number; h: number };
  labels: readonly NoteRect[];
  /** Each room's screen rectangle: a note stays in its own room where it can. */
  rooms: Readonly<Record<string, NoteRect>>;
  /** The thing at risk per room: never covered by a note. */
  objects: Readonly<Record<string, NoteRect>>;
  /** The placement rule (kernel/houseNotes `placeNotes`), handed in by the page. */
  arrange: ArrangeNotes;
};

/**
 * "zahlt", "bis" and "nach" (English: "pays", "up to", "after") never end a row: the amount they
 * name stays beside them, and "Kürzung möglich" ("reduction possible") stays whole; each part
 * between "·" gets its own row, so a note stays narrow enough to stand in its room.
 */
const LEADS = lang === "de" ? /\b(zahlt|bis|nach) /g : /\b(pays|up to|after) /g;
const WHOLE = lang === "de" ? "Kürzung möglich" : "reduction possible";
const keepTogether = (text: string) => text.replace(LEADS, "$1\u00a0").replace(WHOLE, WHOLE.replace(" ", "\u00a0"));

/**
 * Short notes drawn into the picture at the thing at risk, like an architect's annotation:
 * a hairline down to a dot on the object, the text above it, clear of the room labels.
 * Decoration only (aria-hidden): each room's button carries the same lines.
 */
export function HouseNotes({ notes, box, labels, rooms, objects, arrange }: Props) {
  const refs = useRef(new Map<string, HTMLDivElement>());
  const [placed, setPlaced] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({});
  useLayoutEffect(() => {
    const sizes: Record<string, { w: number; h: number }> = {};
    for (const note of notes) {
      const el = refs.current.get(note.place);
      if (el !== undefined) {
        sizes[note.place] = { w: el.offsetWidth, h: el.offsetHeight };
      }
    }
    const anchors = Object.fromEntries(notes.map((n) => [n.place, n.at] as const));
    const spots = arrange(
      anchors,
      notes.map((n) => n.place),
      box,
      sizes,
      labels,
      rooms,
      objects,
    );
    const next = Object.fromEntries(
      Object.entries(spots).map(([id, [x, y]]) => [
        id,
        { x: Math.round(x), y: Math.round(y), w: sizes[id]?.w ?? 0, h: sizes[id]?.h ?? 0 },
      ]),
    );
    // A parent re-render with the same notes changes nothing.
    setPlaced((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
  }, [notes, box, labels, rooms, objects, arrange]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0" data-testid="house-notes">
      {/* The leaders: a hairline from each object to the nearest point of its note, ending in a dot. */}
      <svg className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        {notes.map((note) => {
          const spot = placed[note.place];
          if (spot === undefined) {
            return null;
          }
          const [ax, ay] = note.at;
          const x = Math.min(Math.max(ax, spot.x), spot.x + spot.w);
          const y = Math.min(Math.max(ay, spot.y), spot.y + spot.h);
          return (
            <g key={note.place}>
              <line x1={ax} y1={ay} x2={x} y2={y} stroke="#f3e7cf" strokeOpacity={0.6} strokeWidth={1} />
              <circle cx={ax} cy={ay} r={2.5} fill="#f3e7cf" stroke="#141c2c" strokeOpacity={0.5} strokeWidth={1.5} />
            </g>
          );
        })}
      </svg>
      {notes.map((note) => {
        const spot = placed[note.place];
        return (
          <div
            key={note.place}
            ref={(el) => {
              if (el === null) {
                refs.current.delete(note.place);
              } else {
                refs.current.set(note.place, el);
              }
            }}
            {...(spot === undefined ? {} : { "data-note": note.place })}
            className="absolute top-0 left-0 w-max max-w-[9rem] rounded-[3px] bg-[#141c2c]/72 px-1 py-px text-[10px] text-[#f3e7cf] leading-tight"
            style={{
              transform: spot === undefined ? undefined : `translate(${spot.x}px, ${spot.y}px)`,
              visibility: spot === undefined ? "hidden" : "visible",
            }}
          >
            {note.lines.map((line, i) => (
              <p key={line} className={i === 0 ? "" : "mt-0.5 text-[#f3e7cf]/75"}>
                {line.split(" · ").map((part, j) => (
                  <span key={part} className={i === 0 && j === 0 ? "block text-[#f3e7cf]/75" : "block"}>
                    {/* One row per part keeps the note narrow; the separator stays in the text. */}
                    {j === 0 ? null : <span className="sr-only"> · </span>}
                    {keepTogether(part)}
                  </span>
                ))}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}
