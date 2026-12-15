/** Camera framing for a box seen from the front (looking down -z), at any aspect ratio. */
export type Vec3 = readonly [number, number, number];

/**
 * The resting view: field of view, and the orbit's yaw and pitch (radians) around the target,
 * low enough to open the view across the river behind the house. `lift` raises the whole-house
 * view's target (metres), so the lower look keeps the house where it sat in the frame.
 * `near`/`far`: the camera's clip planes; far reaches past the ground's end and the towers
 * beyond the far bank. `tilt`: how far a mouse drag may turn the view, yaw either way, pitch
 * down and up; down stops just above level, where it stopped before.
 */
export const VIEW = {
  fovDeg: 30,
  yaw: -0.17,
  pitch: 0.1,
  lift: 0.2,
  near: 0.1,
  far: 3000,
  tilt: { yaw: 0.35, down: 0.09, up: 0.14 },
} as const;

/** Where the camera stands when it orbits `target` at `distance`, turned by yaw and pitch. */
export function orbit(target: Vec3, distance: number, yaw: number, pitch: number): Vec3 {
  return [
    target[0] + Math.sin(yaw) * Math.cos(pitch) * distance,
    target[1] + Math.sin(pitch) * distance,
    target[2] + Math.cos(yaw) * Math.cos(pitch) * distance,
  ];
}

/**
 * The target is the box centre; the distance is the smallest that keeps every corner
 * within (1 - margin) of the edge, horizontally and vertically, in perspective.
 */
export function fitCamera(
  min: Vec3,
  max: Vec3,
  aspect: number,
  fovDeg: number,
  margin: number,
): { target: Vec3; distance: number } {
  const target: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const ky = (1 - margin) * Math.tan((fovDeg * Math.PI) / 360);
  const kx = ky * aspect;
  let distance = 0;
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) {
        const dz = z - target[2];
        distance = Math.max(distance, Math.abs(x - target[0]) / kx + dz, Math.abs(y - target[1]) / ky + dz);
      }
    }
  }
  return { target, distance };
}

/** A room's box: its front is the cut face (z = 0), or its own front where it stands before it. */
type Framed = { min: Vec3; max: Vec3 };

/**
 * The camera's framing: the whole house (`room` null), or one room with a little air around it.
 * Shared by the scene and the tests that check what every pose sees.
 */
export function framing(bounds: Framed, room: Framed | null, aspect: number): { target: Vec3; distance: number } {
  if (room === null) {
    const fit = fitCamera(bounds.min, bounds.max, aspect, VIEW.fovDeg, 0.06);
    const [x, y, z] = fit.target;
    return { target: [x, y + VIEW.lift, z], distance: fit.distance };
  }
  return fitCamera(
    [room.min[0] - 0.4, room.min[1] - 0.3, room.min[2]],
    [room.max[0] + 0.4, room.max[1] + 0.3, Math.max(0, room.max[2])],
    aspect,
    VIEW.fovDeg,
    0.12,
  );
}

/** A label to place: anchored at (x, y), the point its bottom centre should touch, in pixels. */
export type LabelBox = { id: string; x: number; y: number; w: number; h: number };

const EDGE = 4;
const STEP = 4;
const MAX_STEPS = 60;

/**
 * Top-left positions for labels: centred above their anchors, kept inside the width, and
 * moved up in small steps, in order, until a label no longer overlaps one already placed.
 */
export function placeLabels(boxes: readonly LabelBox[], width: number): Record<string, { x: number; y: number }> {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const result: Record<string, { x: number; y: number }> = {};
  for (const box of boxes) {
    const x = Math.min(Math.max(EDGE, box.x - box.w / 2), Math.max(EDGE, width - box.w - EDGE));
    let y = box.y - box.h;
    const hits = (top: number) =>
      placed.some((p) => x < p.x + p.w && p.x < x + box.w && top < p.y + p.h && p.y < top + box.h);
    for (let i = 0; i < MAX_STEPS && hits(y); i++) {
      y -= STEP;
    }
    placed.push({ x, y, w: box.w, h: box.h });
    result[box.id] = { x, y };
  }
  return result;
}

type Point = [number, number];
const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const pct = (v: number, of: number) => `${Number(Math.min(100, Math.max(0, (v / of) * 100)).toFixed(1))}%`;

/**
 * The convex hull of screen points (pixels) as a CSS polygon in percent of the canvas:
 * a room's outline, so a still can light exactly that room.
 */
export function outline(points: readonly Point[], width: number, height: number): string {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2] as Point, out[out.length - 1] as Point, p) <= 0) {
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const hull = [...half(sorted), ...half([...sorted].reverse())];
  return hull.map(([x, y]) => `${pct(x, width)} ${pct(y, height)}`).join(", ");
}
