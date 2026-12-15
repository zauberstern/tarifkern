import { type CSSProperties, useEffect, useRef } from "react";
import type { NoteAnchors } from "./HouseScene";
import type { RoomTone } from "./house3d/looks";

type Size = "1600" | "800";
export type StillsOutline = Record<
  Size,
  {
    polygons: Record<string, string>;
    labels: Record<string, readonly number[]>;
    notes?: Record<string, readonly number[]>;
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
  useEffect(() => {
    const box = host.current;
    if (box === null) {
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
      const labels = [...box.querySelectorAll<HTMLElement>("[data-place]")].map((el) => ({
        x: el.offsetLeft,
        y: el.offsetTop,
        w: el.offsetWidth,
        h: el.offsetHeight,
      }));
      report.current?.({ box: { w, h }, notes, labels });
    };
    const resize = new ResizeObserver(measure);
    resize.observe(box);
    return () => resize.disconnect();
  }, [outline]);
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
            className="absolute top-(--y) left-(--x) flex items-center gap-1.5 whitespace-nowrap rounded-full bg-card/90 px-2 py-0.5 font-medium text-[11px] text-ink leading-tight shadow-sm ring-1 ring-line sm:top-(--y-wide) sm:left-(--x-wide)"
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
            {names[place] ?? place}
            {verdicts?.[place] === undefined ? null : <span className="max-sm:hidden"> · {verdicts[place]}</span>}
          </span>
        );
      })}
    </div>
  );
}
