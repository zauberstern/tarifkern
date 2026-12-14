/**
 * Whether the 3D house may load: not when the person asked for less motion, and not
 * without WebGL. Everything it shows is also in the 2D plan and the buttons.
 */
export function canShowScene(): boolean {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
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
