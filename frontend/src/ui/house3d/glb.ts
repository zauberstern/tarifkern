/**
 * Reads the furniture file our own script packs (scripts/house-assets.mjs): GLB with
 * float positions and normals, 16-bit indices, plain PBR colour materials, one top-level
 * node per model. Not a general glTF loader; anything else is refused.
 */
export type GlbMaterial = {
  name: string;
  color: [number, number, number, number];
  roughness: number;
  metalness: number;
  emissive: [number, number, number] | null;
  blend: boolean;
};
export type GlbPart = { material: GlbMaterial; positions: Float32Array; normals: Float32Array; indices: Uint16Array };
export type GlbModel = { name: string; parts: GlbPart[] };

type Json = {
  scenes: { nodes: number[] }[];
  scene?: number;
  nodes: { name?: string; mesh?: number }[];
  meshes: { primitives: { attributes: { POSITION: number; NORMAL: number }; indices: number; material?: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; count: number; type: string; componentType: number }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  materials?: {
    name?: string;
    pbrMetallicRoughness?: { baseColorFactor?: number[]; roughnessFactor?: number; metallicFactor?: number };
    emissiveFactor?: number[];
    alphaMode?: string;
  }[];
};

const FLOAT = 5126;
const UNSIGNED_SHORT = 5123;
const WIDTH: Readonly<Record<string, number>> = { SCALAR: 1, VEC3: 3 };

export function parseGlb(buffer: ArrayBuffer): GlbModel[] {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) {
    throw new Error("not a GLB");
  }
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength))) as Json;
  const binStart = 20 + jsonLength + 8;

  const read = (index: number, componentType: number) => {
    const a = json.accessors[index];
    const bv = a === undefined ? undefined : json.bufferViews[a.bufferView];
    if (a === undefined || bv === undefined || a.componentType !== componentType) {
      throw new Error("not a GLB this reader understands");
    }
    const offset = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const width = WIDTH[a.type] ?? 1;
    const size = componentType === FLOAT ? 4 : 2;
    // Vertex attributes may be interleaved: one element every `stride` bytes.
    const stride = bv.byteStride ?? width * size;
    const out = componentType === FLOAT ? new Float32Array(a.count * width) : new Uint16Array(a.count * width);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < width; k++) {
        const at = offset + i * stride + k * size;
        out[i * width + k] = componentType === FLOAT ? view.getFloat32(at, true) : view.getUint16(at, true);
      }
    }
    return out;
  };

  const material = (index: number | undefined): GlbMaterial => {
    const m = index === undefined ? undefined : json.materials?.[index];
    const pbr = m?.pbrMetallicRoughness;
    const c = pbr?.baseColorFactor ?? [1, 1, 1, 1];
    const e = m?.emissiveFactor;
    return {
      name: m?.name ?? "",
      color: [c[0] ?? 1, c[1] ?? 1, c[2] ?? 1, c[3] ?? 1],
      roughness: pbr?.roughnessFactor ?? 1,
      metalness: pbr?.metallicFactor ?? 1,
      emissive: e === undefined || e.every((v) => v === 0) ? null : [e[0] ?? 0, e[1] ?? 0, e[2] ?? 0],
      blend: m?.alphaMode === "BLEND",
    };
  };

  const roots = json.scenes[json.scene ?? 0]?.nodes ?? [];
  return roots.map((n) => {
    const node = json.nodes[n];
    const mesh = node?.mesh === undefined ? undefined : json.meshes[node.mesh];
    return {
      name: node?.name ?? "",
      parts: (mesh?.primitives ?? []).map((p) => ({
        material: material(p.material),
        positions: read(p.attributes.POSITION, FLOAT) as Float32Array,
        normals: read(p.attributes.NORMAL, FLOAT) as Float32Array,
        indices: read(p.indices, UNSIGNED_SHORT) as Uint16Array,
      })),
    };
  });
}
