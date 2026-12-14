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
