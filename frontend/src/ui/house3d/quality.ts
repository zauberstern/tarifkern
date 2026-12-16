/** Rendering tiers; the scene starts high and steps down when animated frames are slow. */
export type Quality = "high" | "medium" | "low";
type QualitySettings = { pixelRatioCap: number; shadows: boolean; ao: boolean; bloom: boolean; samples: number };

export const QUALITY: Readonly<Record<Quality, QualitySettings>> = {
  high: { pixelRatioCap: 2, shadows: true, ao: true, bloom: true, samples: 4 },
  medium: { pixelRatioCap: 1.5, shadows: true, ao: false, bloom: true, samples: 4 },
  low: { pixelRatioCap: 1, shadows: false, ao: false, bloom: false, samples: 0 },
};

/** How many animated frames the tier is judged on. */
export const FRAME_SAMPLES = 8;
const BUDGET_MS = 24;
const DOWN: Readonly<Record<Quality, Quality>> = { high: "medium", medium: "low", low: "low" };

/** One step down when the median of the last eight animated frames is over budget; never up. */
export function nextQuality(current: Quality, frameMs: readonly number[]): Quality {
  if (frameMs.length < FRAME_SAMPLES) {
    return current;
  }
  const recent = [...frameMs.slice(-FRAME_SAMPLES)].sort((a, b) => a - b);
  const median = ((recent[FRAME_SAMPLES / 2 - 1] as number) + (recent[FRAME_SAMPLES / 2] as number)) / 2;
  return median > BUDGET_MS ? DOWN[current] : current;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** Where to start: low when WebGL is drawn by the CPU (blocklisted GPU, VM, remote desktop), else high. */
export function startQuality(renderer: string): Quality {
  return SOFTWARE.test(renderer) ? "low" : "high";
}

/** The renderer's name, where the browser tells it. */
export function rendererName(gl: WebGL2RenderingContext): string {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return info === null ? "" : String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
}
