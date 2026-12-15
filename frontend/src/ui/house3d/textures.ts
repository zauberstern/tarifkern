/**
 * Surface textures for the house: CC0 maps from Poly Haven, packed by
 * scripts/house-textures.mjs into neutral 512 px colour maps (each channel averaging
 * DETAIL_MEAN in linear light) and, where the relief survives, 256 px normal maps.
 * A surface keeps its flat colour as the tint, divided by DETAIL_MEAN, so it reads as the
 * same colour with grain. A texture that fails to load is left out: that surface stays flat.
 */
import {
  BufferAttribute,
  type BufferGeometry,
  type Material,
  type Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  type Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from "three";
import type { Quality } from "./quality";

export type TextureName = "oak" | "plaster" | "tiles" | "sandstone" | "rooftile" | "cobbles" | "concrete";

/** Paths under the asset base; `metres` is the real-world size of one repeat. */
export const TEXTURES: Readonly<Record<TextureName, { color: string; normal: string | null; metres: number }>> = {
  oak: { color: "tex/oak.webp", normal: null, metres: 1.7 },
  plaster: { color: "tex/plaster.webp", normal: null, metres: 1 },
  tiles: { color: "tex/tiles.webp", normal: "tex/tiles-n.webp", metres: 1.6 },
  sandstone: { color: "tex/sandstone.webp", normal: "tex/sandstone-n.webp", metres: 2 },
  rooftile: { color: "tex/rooftile.webp", normal: "tex/rooftile-n.webp", metres: 2 },
  cobbles: { color: "tex/cobbles.webp", normal: "tex/cobbles-n.webp", metres: 2.5 },
  concrete: { color: "tex/concrete.webp", normal: null, metres: 3 },
};

/** Mean of every channel of a packed colour map, in linear light (scripts/house-textures.mjs). */
export const DETAIL_MEAN = 0.7;

export type HouseTextures = Partial<Record<TextureName, { map: Texture; normalMap?: Texture }>>;

type Decode = (blob: Blob, kind: "color" | "normal") => Promise<ImageBitmap>;

const decodeImage: Decode = (blob, kind) =>
  createImageBitmap(blob, { colorSpaceConversion: kind === "normal" ? "none" : "default" });

async function one(url: string, kind: "color" | "normal", metres: number, decode: Decode): Promise<Texture | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    const texture = new Texture(await decode(await response.blob(), kind));
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    // UVs are in metres (worldUv with 1); one repeat covers `metres`.
    texture.repeat.set(1 / metres, 1 / metres);
    texture.colorSpace = kind === "color" ? SRGBColorSpace : NoColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  } catch {
    return null;
  }
}

/**
 * Fetches and decodes every texture; those that fail are left out, never thrown. The low tier
 * loads no normal maps.
 */
export async function loadTextures(
  base: string,
  quality: Quality,
  decode: Decode = decodeImage,
): Promise<HouseTextures> {
  const names = Object.keys(TEXTURES) as TextureName[];
  const loaded = await Promise.all(
    names.map(async (name) => {
      const { color, normal, metres } = TEXTURES[name];
      const [map, normalMap] = await Promise.all([
        one(base + color, "color", metres, decode),
        normal === null || quality === "low" ? null : one(base + normal, "normal", metres, decode),
      ]);
      return [name, map, normalMap] as const;
    }),
  );
  const out: HouseTextures = {};
  for (const [name, map, normalMap] of loaded) {
    if (map !== null) {
      out[name] = normalMap === null ? { map } : { map, normalMap };
    }
  }
  return out;
}

/**
 * Sets UVs from world size: each face takes the two axes it spans (by its normal), in repeats
 * of `metres`, offset by where the geometry sits, so neighbouring boxes continue one pattern.
 */
export function worldUv(geometry: BufferGeometry, metres: number, offset: readonly number[] = [0, 0, 0]): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  if (position === undefined || normal === undefined) {
    return;
  }
  const [ox, oy, oz] = [offset[0] ?? 0, offset[1] ?? 0, offset[2] ?? 0];
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) + ox;
    const y = position.getY(i) + oy;
    const z = position.getZ(i) + oz;
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
    const [u, v] = nx >= ny && nx >= nz ? [z, y] : ny >= nz ? [x, z] : [x, y];
    uv[i * 2] = u / metres;
    uv[i * 2 + 1] = v / metres;
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
}

type Dressable = MeshStandardMaterial & { userData: { texture?: TextureName; dressed?: boolean } };

function dressable(root: Object3D): Dressable[] {
  const found = new Set<Dressable>();
  root.traverse((object) => {
    const material = (object as Mesh).material;
    for (const m of ([] as Material[]).concat(material ?? [])) {
      if (m instanceof MeshStandardMaterial && typeof m.userData.texture === "string") {
        found.add(m as Dressable);
      }
    }
  });
  return [...found];
}

/** How strongly a normal map bends the light: enough for grout and joints, no more. */
const NORMAL_SCALE = 0.6;

/**
 * Puts the loaded maps on every material that names one (`userData.texture`), brightening its
 * flat colour by 1 / DETAIL_MEAN so the surface keeps its average colour. Materials whose
 * texture did not load stay as they were. Normal maps only off the low tier.
 */
export function dressHouse(root: Object3D, textures: HouseTextures, quality: Quality): void {
  for (const material of dressable(root)) {
    const name = material.userData.texture;
    const loaded = name === undefined ? undefined : textures[name];
    if (loaded === undefined || material.userData.dressed === true) {
      continue;
    }
    material.map = loaded.map;
    material.color.multiplyScalar(1 / DETAIL_MEAN);
    material.userData.dressed = true;
    material.needsUpdate = true;
  }
  showNormals(root, textures, quality !== "low");
}

/** Normal maps on or off (off on the low tier); keeps the maps already in place. */
export function showNormals(root: Object3D, textures: HouseTextures, on: boolean): void {
  for (const material of dressable(root)) {
    const name = material.userData.texture;
    const normalMap = (on && name !== undefined ? textures[name]?.normalMap : undefined) ?? null;
    if (material.userData.dressed !== true || material.normalMap === normalMap) {
      continue;
    }
    material.normalMap = normalMap;
    material.normalScale.set(NORMAL_SCALE, NORMAL_SCALE);
    material.needsUpdate = true;
  }
}

/** Frees the GPU copies of the loaded maps. */
export function disposeTextures(textures: HouseTextures): void {
  for (const loaded of Object.values(textures)) {
    loaded?.map.dispose();
    loaded?.normalMap?.dispose();
  }
}
