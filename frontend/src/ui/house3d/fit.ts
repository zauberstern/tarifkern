/** Camera framing for a box seen from the front (looking down -z), at any aspect ratio. */
export type Vec3 = readonly [number, number, number];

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
