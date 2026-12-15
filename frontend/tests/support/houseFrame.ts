/**
 * How tall the house stands in the picture at the resting camera, as a fraction of the canvas
 * height, computed headless from the scene's own framing and the house's bounding box. Shared
 * by the baseline guard and the camera tests, so "the house got smaller" is one measurement.
 */
import { PerspectiveCamera, Vector3 } from "three";
import { ALTBAU } from "../../src/kernel/houseLayout";
import { framing, orbit, VIEW } from "../../src/ui/house3d/fit";

/** The aspect ratios the guards cover: desktop, tablet-ish portrait, phone portrait. */
export const ASPECTS = { "1.6": 1600 / 1000, "0.8": 800 / 1000, "0.462": 390 / 844 } as const;

export function projectedHouseHeight(aspect: number): number {
  const { target, distance } = framing(ALTBAU.bounds, null, aspect);
  const camera = new PerspectiveCamera(VIEW.fovDeg, aspect, 0.1, 200);
  camera.position.set(...orbit(target, distance, VIEW.yaw, VIEW.pitch));
  camera.lookAt(new Vector3(...target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  const { min, max } = ALTBAU.bounds;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) {
        const ndc = new Vector3(x, y, z).project(camera);
        low = Math.min(low, ndc.y);
        high = Math.max(high, ndc.y);
      }
    }
  }
  // NDC spans 2 over the canvas height.
  return (high - low) / 2;
}
