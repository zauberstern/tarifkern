import { describe, expect, it } from "vitest";
import { waterLook } from "../src/ui/house3d/looks";
import { ease, tweenValue } from "../src/ui/house3d/tween";

describe("waterLook: a flood you can see through", () => {
  it("is translucent and ankle deep at most, on every tier", () => {
    for (const q of ["high", "medium", "low"] as const) {
      const w = waterLook(q);
      expect(w.transparent).toBe(true);
      expect(w.opacity).toBeLessThan(1);
      expect(w.height).toBeLessThanOrEqual(0.25);
      expect(w.height).toBeGreaterThan(0.15);
    }
  });
  it("refracts on high and medium, plain alpha on low", () => {
    expect(waterLook("high").transmission).toBeGreaterThan(0);
    expect(waterLook("medium").transmission).toBeGreaterThan(0);
    expect(waterLook("low").transmission).toBe(0);
  });
});

describe("ease and tween", () => {
  it("ease starts at 0, ends at 1, passes 0.5 in the middle and never goes back", () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.5, 12);
    for (let t = 0; t < 1; t += 0.01) {
      expect(ease(t + 0.01)).toBeGreaterThanOrEqual(ease(t));
    }
  });
  it("tweenValue holds before the start, eases between, and holds after the end", () => {
    expect(tweenValue(2, 6, 100, 400, 50)).toBe(2);
    expect(tweenValue(2, 6, 100, 400, 100)).toBe(2);
    expect(tweenValue(2, 6, 100, 400, 300)).toBeCloseTo(4, 12);
    expect(tweenValue(2, 6, 100, 400, 500)).toBe(6);
    expect(tweenValue(2, 6, 100, 400, 900)).toBe(6);
  });
  it("tweenValue with no duration jumps", () => {
    expect(tweenValue(2, 6, 100, 0, 100)).toBe(6);
  });
});
