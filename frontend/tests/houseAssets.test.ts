import { readFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";
import { MODELS, PALETTE } from "../scripts/house-assets.mjs";
import { FURNITURE_MODELS } from "../src/kernel/houseLayout";

const HOUSE = new URL("../public/house/", import.meta.url);

describe("House assets", () => {
  it("pack exactly the models the layout uses", () => {
    expect([...MODELS].sort()).toEqual([...FURNITURE_MODELS].sort());
  });

  it("are one GLB with a top-level node per model, in our palette, lit", async () => {
    const doc = await new NodeIO().read(new URL("furniture.glb", HOUSE).pathname);
    const root = doc.getRoot();
    const names = (root.getDefaultScene()?.listChildren() ?? []).map((n) => n.getName()).sort();
    expect(names).toEqual([...FURNITURE_MODELS].sort());
    for (const material of root.listMaterials()) {
      expect(Object.keys(PALETTE)).toContain(material.getName());
    }
    expect(root.listExtensionsUsed().map((e) => e.extensionName)).not.toContain("KHR_materials_unlit");
    const raw = readFileSync(new URL("furniture.glb", HOUSE));
    expect(raw.subarray(0, 4).toString()).toBe("glTF");
  });

  it("stand on their bottom centre", async () => {
    const doc = await new NodeIO().read(new URL("furniture.glb", HOUSE).pathname);
    for (const node of doc.getRoot().getDefaultScene()?.listChildren() ?? []) {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (const prim of node.getMesh()?.listPrimitives() ?? []) {
        const position = prim.getAttribute("POSITION");
        const lo = position?.getMin([]) ?? [];
        const hi = position?.getMax([]) ?? [];
        for (let i = 0; i < 3; i++) {
          min[i] = Math.min(min[i] as number, lo[i] as number);
          max[i] = Math.max(max[i] as number, hi[i] as number);
        }
      }
      expect(Math.abs(min[1] as number), node.getName()).toBeLessThan(0.02);
      expect(Math.abs(((min[0] as number) + (max[0] as number)) / 2), node.getName()).toBeLessThan(0.02);
      expect(Math.abs(((min[2] as number) + (max[2] as number)) / 2), node.getName()).toBeLessThan(0.02);
    }
  });

  it("include a small Radiance sky", () => {
    const head = readFileSync(new URL("sky.hdr", HOUSE)).subarray(0, 200).toString("latin1");
    expect(head.startsWith("#?RADIANCE")).toBe(true);
    expect(head).toContain("-Y 128 +X 256");
  });
});
