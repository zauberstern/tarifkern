/** Rendering tiers; the scene starts high and steps down when animated frames are slow. */
export type Quality = "high" | "medium" | "low";
export type QualitySettings = { pixelRatioCap: number; shadows: boolean; ao: boolean; bloom: boolean; samples: number };

export const QUALITY: Readonly<Record<Quality, QualitySettings>> = {
  high: { pixelRatioCap: 2, shadows: true, ao: true, bloom: true, samples: 4 },
  medium: { pixelRatioCap: 1.5, shadows: true, ao: false, bloom: true, samples: 4 },
  low: { pixelRatioCap: 1, shadows: false, ao: false, bloom: false, samples: 0 },
};

const SAMPLES = 20;
const BUDGET_MS = 24;
const DOWN: Readonly<Record<Quality, Quality>> = { high: "medium", medium: "low", low: "low" };

/** One step down when the median of the last twenty animated frames is over budget; never up. */
export function nextQuality(current: Quality, frameMs: readonly number[]): Quality {
  if (frameMs.length < SAMPLES) {
    return current;
  }
  const recent = [...frameMs.slice(-SAMPLES)].sort((a, b) => a - b);
  const median = ((recent[SAMPLES / 2 - 1] as number) + (recent[SAMPLES / 2] as number)) / 2;
  return median > BUDGET_MS ? DOWN[current] : current;
}
