import { Color, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { roomLightParams } from "../src/ui/house3d/roomLight";
import { DUSK_GROUND, EVENING_SKY, eveningSky } from "../src/ui/house3d/stage";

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

/** Hue (degrees) and relative luminance of a #rrggbb colour. */
function hueAndLuminance(hex: string): { hue: number; luminance: number } {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return { hue: (h * 60 + 360) % 360, luminance: 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) };
}

describe("the evening sky", () => {
  it("glows warm low and deep blue high", () => {
    expect(EVENING_SKY.length).toBeGreaterThanOrEqual(2);
    const ats = EVENING_SKY.map((s) => s.at);
    expect(ats).toEqual([...ats].sort((a, b) => a - b));
    const high = hueAndLuminance(EVENING_SKY[0]?.color ?? "");
    const low = hueAndLuminance(EVENING_SKY.at(-1)?.color ?? "");
    // Blue overhead, darker than the horizon.
    expect(high.hue).toBeGreaterThanOrEqual(200);
    expect(high.hue).toBeLessThanOrEqual(250);
    expect(high.luminance).toBeLessThan(low.luminance);
    // Orange to pink at the horizon (pink ~330°, round through red, to orange ~40°).
    expect(low.hue >= 320 || low.hue <= 45).toBe(true);
  });

  it("turns to the dusk's dark ground below the horizon, not the afterglow, where no street covers it", () => {
    const ground = hueAndLuminance(DUSK_GROUND);
    const glow = hueAndLuminance(EVENING_SKY.at(-1)?.color ?? "");
    // Blue-violet, as dark as the evening haze or darker, and well under the afterglow.
    expect(ground.hue).toBeGreaterThanOrEqual(220);
    expect(ground.hue).toBeLessThanOrEqual(280);
    expect(ground.luminance).toBeLessThanOrEqual(hueAndLuminance("#3c4168").luminance);
    expect(ground.luminance).toBeLessThan(glow.luminance / 3);
    // The dome carries it and blends to it below elevation 0.
    const material = (eveningSky() as Mesh).material as ShaderMaterial;
    const uniform = material.uniforms.uSkyGround;
    expect(uniform).toBeDefined();
    expect((uniform?.value as Color | undefined)?.getHex()).toBe(new Color(DUSK_GROUND).getHex());
    expect(material.fragmentShader).toMatch(/uSkyGround/);
  });
});
