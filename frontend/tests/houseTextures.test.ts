import { existsSync, readFileSync } from "node:fs";
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, Texture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALTBAU } from "../src/kernel/houseLayout";
import { buildHouse } from "../src/ui/house3d/building";
import {
  DETAIL_MEAN,
  dressHouse,
  type HouseTextures,
  loadTextures,
  showNormals,
  TEXTURES,
  type TextureName,
  worldUv,
} from "../src/ui/house3d/textures";

const PUBLIC = new URL("../public/house/", import.meta.url);
const NAMES = Object.keys(TEXTURES) as TextureName[];

/** A decoded image stand-in: the loader only hands it on to a Texture. */
const decode = vi.fn(async () => ({ width: 4, height: 4 }) as unknown as ImageBitmap);

/** A fetch that answers every URL with an empty image, except those `missing` matches, with 404. */
function stubFetch(missing: RegExp) {
  const fetch = vi.fn(async (url: string) =>
    missing.test(url)
      ? ({ ok: false, status: 404 } as Response)
      : ({ ok: true, status: 200, blob: async () => new Blob([]) } as unknown as Response),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  decode.mockClear();
});

describe("house textures", () => {
  it("cover the seven materials", () => {
    expect([...NAMES].sort()).toEqual(["cobbles", "concrete", "oak", "plaster", "rooftile", "sandstone", "tiles"]);
  });

  it("are all packed in public/house/tex/", () => {
    for (const name of NAMES) {
      const { color, normal, metres } = TEXTURES[name];
      expect(existsSync(new URL(color, PUBLIC)), color).toBe(true);
      if (normal !== null) {
        expect(existsSync(new URL(normal, PUBLIC)), normal).toBe(true);
      }
      expect(color).toMatch(/^tex\/.+\.webp$/);
      expect(metres).toBeGreaterThan(0);
    }
  });

  it("are each credited with their source and CC0", () => {
    const credits = readFileSync(new URL("CREDITS.md", PUBLIC), "utf8").split("\n");
    for (const name of NAMES) {
      const line = credits.find((l) => l.includes(`\`${TEXTURES[name].color}\``));
      expect(line, name).toBeDefined();
      expect(line).toMatch(/https:\/\/(polyhaven\.com|ambientcg\.com)\//);
      expect(line).toContain("CC0");
    }
  });

  it("leave out a texture that fails to load, and keep the rest", async () => {
    stubFetch(/tex\/oak/);
    const loaded = await loadTextures("/house/", "high", decode);
    expect(loaded.oak).toBeUndefined();
    for (const name of NAMES.filter((n) => n !== "oak")) {
      expect(loaded[name]?.map.colorSpace, name).toBe(SRGBColorSpace);
      expect(loaded[name]?.normalMap !== undefined, name).toBe(TEXTURES[name].normal !== null);
    }
  });

  it("survive a decoder that throws", async () => {
    stubFetch(/^$/);
    const loaded = await loadTextures("/house/", "medium", async () => {
      throw new Error("bad image");
    });
    expect(loaded).toEqual({});
  });

  it("load no normal maps on the low tier", async () => {
    const fetch = stubFetch(/^$/);
    const loaded = await loadTextures("/house/", "low", decode);
    expect(Object.keys(loaded).sort()).toEqual([...NAMES].sort());
    for (const name of NAMES) {
      expect(loaded[name]?.normalMap).toBeUndefined();
    }
    expect(fetch.mock.calls.map(([url]) => url).filter((url) => /-n\.webp$/.test(url))).toEqual([]);
  });

  it("repeat once per `metres` of the surface, continuing across neighbours", () => {
    const geometry = new BoxGeometry(2, 1, 3);
    worldUv(geometry, 0.5, [10, 0, 0]);
    const uv = geometry.getAttribute("uv");
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    for (let i = 0; i < uv.count; i++) {
      const [x, y, z] = [position.getX(i) + 10, position.getY(i), position.getZ(i)];
      const [nx, ny] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i))];
      // Each face is mapped by the two axes it spans, in repeats of half a metre.
      const expected = nx > 0.5 ? [z, y] : ny > 0.5 ? [x, z] : [x, y];
      expect(uv.getX(i)).toBeCloseTo((expected[0] as number) / 0.5);
      expect(uv.getY(i)).toBeCloseTo((expected[1] as number) / 0.5);
    }
  });

  it("dress what loaded, keep the rest flat, and show normals only off the low tier", () => {
    const named = (texture: string) => {
      const m = new MeshStandardMaterial({ color: new Color(0.5, 0.4, 0.3) });
      m.userData.texture = texture;
      return m;
    };
    const oak = named("oak");
    const tiles = named("tiles");
    const plain = new MeshStandardMaterial({ color: new Color(0.5, 0.4, 0.3) });
    const root = new Group().add(new Mesh(new BoxGeometry(), [oak, tiles, plain]), new Mesh(new BoxGeometry(), oak));
    const textures: HouseTextures = { tiles: { map: new Texture(), normalMap: new Texture() } };
    dressHouse(root, textures, "high");
    dressHouse(root, textures, "high");
    expect(oak.map).toBeNull();
    expect(oak.color.r).toBeCloseTo(0.5);
    expect(tiles.map).toBe(textures.tiles?.map);
    expect(tiles.color.r).toBeCloseTo(0.5 / DETAIL_MEAN);
    expect(tiles.normalMap).toBe(textures.tiles?.normalMap);
    expect(plain.map).toBeNull();
    showNormals(root, textures, false);
    expect(tiles.normalMap).toBeNull();
    expect(tiles.map).toBe(textures.tiles?.map);
  });

  it("name a texture on the surfaces the house is built of", () => {
    const named = new Set<string>();
    buildHouse(ALTBAU).root.traverse((o) => {
      for (const m of ([] as unknown[]).concat((o as Mesh).material ?? [])) {
        const texture = (m as MeshStandardMaterial).userData?.texture;
        if (typeof texture === "string") {
          named.add(texture);
        }
      }
    });
    expect([...named].sort()).toEqual([...NAMES].sort());
  });
});
