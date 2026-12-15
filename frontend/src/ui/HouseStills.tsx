import { type CSSProperties, useEffect, useRef } from "react";
import type { NoteAnchors, NoteBox } from "./HouseScene";
import { placeLabels } from "./house3d/fit";
import type { RoomTone } from "./house3d/looks";

type Size = "1600" | "800";
export type StillsOutline = Record<
  Size,
  {
    polygons: Record<string, string>;
    labels: Record<string, readonly number[]>;
    notes?: Record<string, readonly number[]>;
    objects?: Record<string, readonly number[]>;
  }
>;

type Props = {
  outline: StillsOutline;
  tones: Readonly<Record<string, RoomTone>>;
  names: Readonly<Record<string, string>>;
  verdicts?: Readonly<Record<string, string>>;
  base?: string;
  /** Where the notes may stand, in pixels, whenever the box changes size. */
  onAnchors?: (anchors: NoteAnchors | null) => void;
};

const DOT: Readonly<Record<RoomTone, string>> = { good: "bg-good", wait: "bg-wait", bad: "bg-bad", none: "bg-muted" };
/** Tailwind's sm: the page switches its box from 4:5 to 16:10 here, and the stills with it. */
const WIDE = "(min-width: 40rem)";

function Still({ name, base, style }: { name: string; base: string; style?: CSSProperties }) {
  return (
    <picture>
      <source media={WIDE} srcSet={`${base}stills/${name}-1600.webp`} />
      <img
        src={`${base}stills/${name}-800.webp`}
        alt=""
        decoding="async"
        className="absolute inset-0 size-full object-cover [clip-path:var(--clip)] sm:[clip-path:var(--clip-wide)]"
        style={style}
      />
    </picture>
  );
}

/** The still each tone shows through: the base is every room dark with its damage in sight. */
const STILL: Readonly<Partial<Record<RoomTone, string>>> = { good: "good", wait: "wait", none: "none" };

/**
 * The house without WebGL: painted stills of the same scene. The dark still is the base;
 * each insured room shows through from the lit one, an open or unused room from the quiet
 * one, clipped to that room's outline.
 */
export function HouseStills({ outline, tones, names, verdicts, base = "/house/", onAnchors }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const report = useRef(onAnchors);
  report.current = onAnchors;
  // Tones and verdict words change the labels' widths: measured and placed again.
  const wording = Object.entries(tones)
    .map(([place, tone]) => `${place}:${tone}:${verdicts?.[place] ?? ""}`)
    .join(" ");
  useEffect(() => {
    const box = host.current;
    // Nothing to place before the rooms have their tones.
    if (box === null || wording === "") {
      return;
    }
    const measure = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (w === 0 || h === 0) {
        return;
      }
      const wide = globalThis.matchMedia?.(WIDE).matches === true;
      const spots = outline[wide ? "1600" : "800"].notes ?? {};
      const notes: Record<string, [number, number]> = {};
      for (const [place, [x, y]] of Object.entries(spots)) {
        if (x !== undefined && y !== undefined) {
          notes[place] = [(x / 100) * w, (y / 100) * h];
        }
      }
      const size = outline[wide ? "1600" : "800"];
      // The spots are each label's bottom centre at the stills' own scale; here the labels may be
      // wider than there, so they are placed again as the scene places them: moved up until none overlaps.
      const spans = [...box.querySelectorAll<HTMLElement>("[data-place]")];
      const boxes = spans.flatMap((el) => {
        const [x, y] = size.labels[el.dataset.place ?? ""] ?? [];
        return x === undefined || y === undefined
          ? []
          : [
              {
                id: el.dataset.place ?? "",
                x: (x / 100) * w,
                y: (y / 100) * h,
                w: el.offsetWidth,
                h: el.offsetHeight,
              },
            ];
      });
      boxes.sort((a, b) => a.y - b.y);
      const placed = placeLabels(boxes, w);
      const labels: NoteBox[] = [];
      for (const el of spans) {
        const at = placed[el.dataset.place ?? ""];
        if (at !== undefined) {
          el.style.left = `${Math.round(at.x)}px`;
          el.style.top = `${Math.round(at.y)}px`;
          el.style.translate = "none";
          labels.push({ x: at.x, y: at.y, w: el.offsetWidth, h: el.offsetHeight });
        }
      }
      const rooms: Record<string, NoteBox> = {};
      for (const [place, polygon] of Object.entries(size.polygons)) {
        const points = polygon.split(",").map((pair) => pair.trim().split(" ").map(Number.parseFloat));
        const xs = points.map(([x = 0]) => (x / 100) * w);
        const ys = points.map(([, y = 0]) => (y / 100) * h);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        rooms[place] = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
      }
      const objects: Record<string, NoteBox> = {};
      for (const [place, [x = 0, y = 0, ow = 0, oh = 0]] of Object.entries(size.objects ?? {})) {
        objects[place] = { x: (x / 100) * w, y: (y / 100) * h, w: (ow / 100) * w, h: (oh / 100) * h };
      }
      report.current?.({ box: { w, h }, notes, labels, rooms, objects });
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(box);
    return () => resize.disconnect();
  }, [outline, wording]);
  return (
    <div ref={host} data-testid="house-stills" aria-hidden="true" className="absolute inset-0">
      <Still name="base" base={base} />
      {Object.entries(tones).map(([place, tone]) =>
        STILL[tone] !== undefined ? (
          <Still
            key={place}
            name={STILL[tone] ?? "base"}
            base={base}
            style={
              {
                "--clip": `polygon(${outline["800"].polygons[place] ?? ""})`,
                "--clip-wide": `polygon(${outline["1600"].polygons[place] ?? ""})`,
              } as CSSProperties
            }
          />
        ) : null,
      )}
      {Object.entries(tones).map(([place, tone]) => {
        const narrow = outline["800"].labels[place];
        const wide = outline["1600"].labels[place];
        const [x, y] = narrow ?? [];
        const [xWide, yWide] = wide ?? [];
        return x === undefined || y === undefined || xWide === undefined || yWide === undefined ? null : (
          <span
            key={place}
            data-place={place}
            data-tone={tone}
            className="-translate-x-1/2 -translate-y-full absolute top-(--y) left-(--x) flex items-center gap-1.5 whitespace-nowrap rounded-full bg-card/90 px-2 py-0.5 font-medium text-[11px] text-ink leading-tight shadow-sm ring-1 ring-line sm:top-(--y-wide) sm:left-(--x-wide)"
            style={
              {
                "--x": `${x}%`,
                "--y": `${y}%`,
                "--x-wide": `${xWide}%`,
                "--y-wide": `${yWide}%`,
              } as CSSProperties
            }
          >
            <span className={`size-1.5 rounded-full ${DOT[tone]}`} />
            <span>
              {names[place] ?? place}
              {verdicts?.[place] === undefined ? null : <span className="max-sm:hidden"> · {verdicts[place]}</span>}
            </span>
          </span>
        );
      })}
    </div>
  );
}
