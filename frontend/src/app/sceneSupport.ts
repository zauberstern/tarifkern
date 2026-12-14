/**
 * Whether the 3D house can draw: it needs WebGL2. With less motion asked for it still
 * draws, only without moving (see prefersCalm). Without it the house shows stills.
 */
export function canShowScene(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    return canvas.getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

/** The person asked for less motion: show results at once instead of playing them. */
export const prefersCalm = (): boolean =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
