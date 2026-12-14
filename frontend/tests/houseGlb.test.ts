import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FURNITURE_MODELS } from "../src/kernel/houseLayout";
import { parseGlb } from "../src/ui/house3d/glb";

const file = readFileSync(new URL("../public/house/furniture.glb", import.meta.url));
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);

describe("parseGlb (our packed furniture)", () => {
  const models = parseGlb(buffer);

  it("reads one model per packed node, by name", () => {
    expect(models.map((m) => m.name).sort()).toEqual([...FURNITURE_MODELS].sort());
  });

  it("reads geometry whose sizes agree", () => {
    for (const model of models) {
      expect(model.parts.length).toBeGreaterThan(0);
      for (const part of model.parts) {
        expect(part.positions.length % 3).toBe(0);
        expect(part.normals.length).toBe(part.positions.length);
        expect(part.indices.length % 3).toBe(0);
        expect(Math.max(...part.indices)).toBeLessThan(part.positions.length / 3);
      }
    }
  });

  it("reads true positions and unit normals: models stand on y = 0 and are furniture-sized", () => {
    for (const model of models) {
      for (const part of model.parts) {
        for (let i = 0; i < part.positions.length; i += 3) {
          expect(part.positions[i + 1] as number, model.name).toBeGreaterThan(-0.02);
          expect(Math.abs(part.positions[i] as number), model.name).toBeLessThan(1.5);
          expect(Math.abs(part.positions[i + 2] as number), model.name).toBeLessThan(1.5);
          const n = Math.hypot(part.normals[i] as number, part.normals[i + 1] as number, part.normals[i + 2] as number);
          expect(n, model.name).toBeCloseTo(1, 3);
        }
      }
    }
  });

  it("reads materials: colour, roughness, glass blending, lamp glow", () => {
    const materials = models.flatMap((m) => m.parts.map((p) => p.material));
    const glass = materials.find((m) => m.name === "glass");
    const lamp = materials.find((m) => m.name === "lamp");
    expect(glass?.blend).toBe(true);
    expect(glass?.color[3]).toBeCloseTo(0.35, 5);
    expect(lamp?.emissive).not.toBeNull();
    expect(materials.find((m) => m.name === "wood")?.roughness).toBeCloseTo(0.7, 5);
  });

  it("refuses something that is not a GLB", () => {
    expect(() => parseGlb(new TextEncoder().encode("not a glb at all").buffer)).toThrow("not a GLB");
  });
});
