import { describe, expect, it } from "vitest";
import outline from "../src/app/houseStills.json";

type P = [number, number];
const parse = (poly: string): P[] =>
  poly.split(",").map(
    (pair) =>
      pair
        .trim()
        .split(" ")
        .map((v) => Number.parseFloat(v)) as P,
  );
const area = (pts: P[]) =>
  Math.abs(
    pts.reduce((sum, [x, y], i) => {
      const [nx, ny] = pts[(i + 1) % pts.length] as P;
      return sum + x * ny - nx * y;
    }, 0),
  ) / 2;
/** Sutherland–Hodgman: clip a convex polygon by another convex polygon. */
function intersect(subject: P[], clip: P[]): P[] {
  const sign = Math.sign(
    area(clip) === 0
      ? 1
      : clip.reduce((s, [x, y], i) => {
          const [nx, ny] = clip[(i + 1) % clip.length] as P;
          return s + x * ny - nx * y;
        }, 0),
  );
  let out = subject;
  for (let i = 0; i < clip.length && out.length > 0; i += 1) {
    const a = clip[i] as P;
    const b = clip[(i + 1) % clip.length] as P;
    const inside = (p: P) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= 0;
    const cut = (p: P, q: P): P => {
      const d1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      const d2 = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
      const t = d1 / (d1 - d2);
      return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
    };
    const input = out;
    out = [];
    input.forEach((p, j) => {
      const q = input[(j + 1) % input.length] as P;
      if (inside(p)) {
        out.push(p);
        if (!inside(q)) out.push(cut(p, q));
      } else if (inside(q)) {
        out.push(cut(p, q));
      }
    });
  }
  return out;
}

describe("stills outlines", () => {
  for (const size of ["1600", "800"] as const) {
    it(`never light a neighbour: rooms overlap by under 1 %² at ${size}`, () => {
      const rooms = Object.entries(outline[size].polygons).map(([id, poly]) => [id, parse(poly)] as const);
      const overlaps: string[] = [];
      rooms.forEach(([a, pa], i) => {
        for (const [b, pb] of rooms.slice(i + 1)) {
          const shared = intersect(pa, pb);
          if (shared.length >= 3 && area(shared) >= 1) overlaps.push(`${a}∩${b} ${area(shared).toFixed(1)}`);
        }
      });
      expect(overlaps).toEqual([]);
    });
  }
});
