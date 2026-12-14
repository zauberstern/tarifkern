import { describe, expect, it } from "vitest";
import { roomLightParams } from "../src/ui/house3d/roomLight";

describe("roomLightParams: a room lit as far as the tariff pays", () => {
  const full = roomLightParams("good", 1);

  it("lights a fully paid covered room", () => {
    expect(full.lamp).toBeGreaterThan(0);
    expect(full.glow).toBeGreaterThan(0);
  });
  it("scales the lamp and the window glow linearly with the level", () => {
    const part = roomLightParams("good", 0.7);
    expect(part.lamp).toBeCloseTo(0.7 * full.lamp, 12);
    expect(part.glow).toBeCloseTo(0.7 * full.glow, 12);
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
  it("lets less dusk into a dark room than into a lit one", () => {
    expect(roomLightParams("bad", 0).shade).toBeLessThan(full.shade);
    expect(roomLightParams("good", 0).shade).toBeLessThan(full.shade);
  });
});
