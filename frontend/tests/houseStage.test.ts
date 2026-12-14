import { describe, expect, it } from "vitest";
import { fitCamera, outline, placeLabels, type Vec3 } from "../src/ui/house3d/fit";
import { nextQuality, QUALITY, startQuality } from "../src/ui/house3d/quality";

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
  const slow = Array.from({ length: 8 }, () => 30);
  it("decides after eight animated frames, so a slow device steps down within one light-up", () => {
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
        Array.from({ length: 8 }, () => 20),
      ),
    ).toBe("high");
    expect(nextQuality("low", slow)).toBe("low");
  });
  it("judges the median, so one hitch does not count", () => {
    expect(nextQuality("high", [...Array.from({ length: 7 }, () => 10), 500])).toBe("high");
    expect(nextQuality("high", [...Array.from({ length: 30 }, () => 10), ...slow])).toBe("medium");
  });
});

describe("outline", () => {
  it("is the convex hull of the points, in percent of the canvas, counter-clockwise from the lowest", () => {
    const square: [number, number][] = [
      [10, 10],
      [90, 10],
      [50, 50],
      [90, 90],
      [10, 90],
    ];
    expect(outline(square, 200, 100)).toBe("5% 10%, 45% 10%, 45% 90%, 5% 90%");
  });
  it("keeps one decimal and clamps to the canvas", () => {
    expect(
      outline(
        [
          [-20, 0],
          [100.04, 0],
          [100.04, 33.33],
        ],
        100,
        100,
      ),
    ).toBe("0% 0%, 100% 0%, 100% 33.3%");
  });
});

describe("startQuality", () => {
  it("starts low on a software renderer, where every frame is drawn by the CPU", () => {
    for (const renderer of [
      "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)",
      "llvmpipe (LLVM 15.0.7, 256 bits)",
      "Microsoft Basic Render Driver",
      "Software Rasterizer",
    ]) {
      expect(startQuality(renderer), renderer).toBe("low");
    }
  });
  it("starts high on a real GPU, or when the renderer is not told", () => {
    expect(startQuality("ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)")).toBe("high");
    expect(startQuality("Adreno (TM) 640")).toBe("high");
    expect(startQuality("")).toBe("high");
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

describe("placeLabels", () => {
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it("centres a label above its anchor", () => {
    expect(placeLabels([{ id: "a", x: 100, y: 80, w: 40, h: 20 }], 400)).toEqual({ a: { x: 80, y: 60 } });
  });

  it("moves later labels up until nothing overlaps", () => {
    const boxes = [
      { id: "a", x: 100, y: 80, w: 60, h: 20 },
      { id: "b", x: 110, y: 82, w: 60, h: 20 },
      { id: "c", x: 105, y: 84, w: 60, h: 20 },
    ];
    const placed = placeLabels(boxes, 400);
    const rects = boxes.map((b) => ({ ...(placed[b.id] as { x: number; y: number }), w: b.w, h: b.h }));
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        expect(overlap(rects[i] as (typeof rects)[0], rects[j] as (typeof rects)[0])).toBe(false);
      }
    }
  });

  it("keeps labels inside the width", () => {
    const placed = placeLabels(
      [
        { id: "l", x: 2, y: 50, w: 40, h: 20 },
        { id: "r", x: 398, y: 50, w: 40, h: 20 },
      ],
      400,
    );
    expect(placed.l?.x).toBe(4);
    expect(placed.r?.x).toBe(356);
  });
});
