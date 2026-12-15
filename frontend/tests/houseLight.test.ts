import { describe, expect, it } from "vitest";
import { roomLightParams } from "../src/ui/house3d/roomLight";

describe("roomLightParams: a room lit as far as the tariff pays", () => {
  const full = roomLightParams("good", 1);

  it("lights a fully paid covered room", () => {
    expect(full.lamp).toBeGreaterThan(0);
    expect(full.glow).toBeGreaterThan(0);
  });
  // Tone mapping (AgX) is close to logarithmic: a lamp at half power reads far brighter than
  // half lit. Light goes with the square of the level, so 0.5 lands mid-way on screen.
  it("scales the lamp and the window glow with the square of the level", () => {
    const part = roomLightParams("good", 0.7);
    expect(part.lamp).toBeCloseTo(0.49 * full.lamp, 12);
    expect(part.glow).toBeCloseTo(0.49 * full.glow, 12);
    expect(roomLightParams("good", 0.5).lamp).toBeCloseTo(0.25 * full.lamp, 12);
  });
  it("puts the lamp and the window out at level 0", () => {
    expect(roomLightParams("good", 0).lamp).toBe(0);
    expect(roomLightParams("good", 0).glow).toBe(0);
    expect(roomLightParams("wait", 0).lamp).toBe(0);
  });
  it("keeps the level between 0 and 1", () => {
    expect(roomLightParams("good", 1.5)).toEqual(full);
    expect(roomLightParams("good", -1).lamp).toBe(0);
  });
  it("lights a limited room less than a covered one at the same level", () => {
    expect(roomLightParams("wait", 1).lamp).toBeLessThan(full.lamp);
  });
  it("never lights an uncovered or unknown room, whatever the level", () => {
    for (const tone of ["bad", "none"] as const) {
      expect(roomLightParams(tone, 1).lamp).toBe(0);
      expect(roomLightParams(tone, 1).glow).toBe(0);
    }
  });
  it("dims shade and fill faster than linearly, so a half-paid room reads half lit", () => {
    const dark = roomLightParams("good", 0);
    const half = roomLightParams("good", 0.5);
    expect(half.shade).toBeLessThan((dark.shade + full.shade) / 2);
    expect(half.fill).toBeLessThan((dark.fill + full.fill) / 2);
    expect(half.shade).toBeGreaterThan(dark.shade);
    expect(half.fill).toBeGreaterThan(dark.fill);
  });
  it("lets less dusk into a dark room than into a lit one", () => {
    expect(roomLightParams("bad", 0).shade).toBeLessThan(full.shade);
    expect(roomLightParams("good", 0).shade).toBeLessThan(full.shade);
  });
});
