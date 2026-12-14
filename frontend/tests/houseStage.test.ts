import { describe, expect, it } from "vitest";
import { fitCamera, type Vec3 } from "../src/ui/house3d/fit";
import { nextQuality, QUALITY } from "../src/ui/house3d/quality";

const MIN: Vec3 = [-0.3, -2.5, -4.75];
const MAX: Vec3 = [11.8, 9.3, 0.2];

function ndc(corner: Vec3, target: Vec3, distance: number, aspect: number, fovDeg: number): [number, number] {
  const depth = target[2] + distance - corner[2];
  const t = Math.tan((fovDeg * Math.PI) / 360);
  return [(corner[0] - target[0]) / (depth * t * aspect), (corner[1] - target[1]) / (depth * t)];
}

describe("fitCamera", () => {
  it.each([0.5, 1, 1.78, 2.4])("shows the whole house at aspect %s, inside the margin", (aspect) => {
    const { target, distance } = fitCamera(MIN, MAX, aspect, 30, 0.08);
    let widest = 0;
    for (const x of [MIN[0], MAX[0]]) {
      for (const y of [MIN[1], MAX[1]]) {
        for (const z of [MIN[2], MAX[2]]) {
          const [nx, ny] = ndc([x, y, z], target, distance, aspect, 30);
          widest = Math.max(widest, Math.abs(nx), Math.abs(ny));
        }
      }
    }
    expect(widest).toBeLessThanOrEqual(0.92 + 1e-9);
    expect(widest).toBeGreaterThan(0.9);
  });

  it("aims at the box centre", () => {
    const { target } = fitCamera(MIN, MAX, 1, 30, 0);
    [5.75, 3.4, -2.275].forEach((v, i) => {
      expect(target[i]).toBeCloseTo(v, 9);
    });
  });
});

describe("nextQuality", () => {
  const slow = Array.from({ length: 20 }, () => 30);
  it("waits for twenty animated frames", () => {
    expect(nextQuality("high", slow.slice(1))).toBe("high");
  });
  it("steps down one tier when the median frame is over 24 ms", () => {
    expect(nextQuality("high", slow)).toBe("medium");
    expect(nextQuality("medium", slow)).toBe("low");
  });
  it("stays when frames are fast enough, and never goes below low", () => {
    expect(
      nextQuality(
        "high",
        Array.from({ length: 20 }, () => 20),
      ),
    ).toBe("high");
    expect(nextQuality("low", slow)).toBe("low");
  });
  it("judges the median, so one hitch does not count", () => {
    expect(nextQuality("high", [...Array.from({ length: 19 }, () => 10), 500])).toBe("high");
  });
});

describe("QUALITY tiers", () => {
  it("match the plan", () => {
    expect(QUALITY).toEqual({
      high: { pixelRatioCap: 2, shadows: true, ao: true, bloom: true, samples: 4 },
      medium: { pixelRatioCap: 1.5, shadows: true, ao: false, bloom: true, samples: 4 },
      low: { pixelRatioCap: 1, shadows: false, ao: false, bloom: false, samples: 0 },
    });
  });
});
