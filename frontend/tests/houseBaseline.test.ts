/**
 * Today's numbers for the house, recorded so a later camera, skyline or light change cannot
 * quietly make the house smaller or change a room's light. Light values were measured on a
 * real-GPU render (wall-only linear luminance); notes are guarded in e2e/house.spec.ts.
 */
import { describe, expect, it } from "vitest";
import baseline from "./fixtures/houseBaseline.json";
import { ASPECTS, projectedHouseHeight } from "./support/houseFrame";

describe("the house baseline", () => {
  for (const [key, aspect] of Object.entries(ASPECTS)) {
    it(`keeps the house at least 85 % of its size at aspect ${key}`, () => {
      const was = baseline.screenHeight[key as keyof typeof baseline.screenHeight];
      expect(projectedHouseHeight(aspect)).toBeGreaterThanOrEqual(0.85 * was);
    });
  }

  it("records a lit wall and a level-0.5 room between dark and lit", () => {
    expect(baseline.light.litWall).toBeGreaterThan(0);
    expect(baseline.light.half).toBeGreaterThan(0.35);
    expect(baseline.light.half).toBeLessThan(0.65);
    expect(baseline.notes).toEqual({ base: 3, compare: 2 });
  });
});
