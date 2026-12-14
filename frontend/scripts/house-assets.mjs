// Packs the Kenney Furniture Kit models (CC0) that "Das Haus" uses into one GLB:
// one top-level node per model, named after its file, scaled to metres, standing on its
// bottom centre, with Kenney's unlit flat colours replaced by our lit palette.
// Run: pnpm house:assets   (reads assets-src/kenney-furniture, writes public/house/furniture.glb)
import { fileURLToPath } from "node:url";
import { Document, Logger, NodeIO } from "@gltf-transform/core";

/** Kenney models are about half real size; 1.9 makes a sofa 1.9 m wide and a wall 2.5 m high. */
export const SCALE = 1.9;

export const MODELS = [
  "bathroomMirror",
  "bathroomSink",
  "bathtub",
  "bedDouble",
  "bookcaseOpen",
  "bookcaseOpenLow",
  "cardboardBoxClosed",
  "cardboardBoxOpen",
  "chair",
  "chairRounded",
  "coatRackStanding",
  "hoodModern",
  "kitchenCabinet",
  "kitchenCabinetUpper",
  "kitchenFridgeLarge",
  "kitchenSink",
  "kitchenStove",
  "lampRoundFloor",
  "lampRoundTable",
  "lampSquareCeiling",
  "laptop",
  "loungeChair",
  "loungeSofa",
  "pottedPlant",
  "rugDoormat",
  "rugRectangle",
  "rugRound",
  "sideTable",
  "tableCoffee",
  "tableRound",
  "toilet",
  "washer",
  "washerDryerStacked",
];

/** Kenney material name → our colour (sRGB hex), roughness, metalness; glass is translucent, lamp glows. */
export const PALETTE = {
  wood: { color: "#c89a6a", roughness: 0.7, metalness: 0 },
  woodDark: { color: "#8a5f3e", roughness: 0.7, metalness: 0 },
  carpet: { color: "#b8543f", roughness: 0.95, metalness: 0 },
  carpetDarker: { color: "#8c3f31", roughness: 0.95, metalness: 0 },
  carpetWhite: { color: "#ece6da", roughness: 0.95, metalness: 0 },
  carpetBlue: { color: "#47607a", roughness: 0.95, metalness: 0 },
  metal: { color: "#b9c2c0", roughness: 0.4, metalness: 0.6 },
  metalLight: { color: "#e8ebe7", roughness: 0.35, metalness: 0.5 },
  metalMedium: { color: "#6f7d7a", roughness: 0.45, metalness: 0.6 },
  metalDark: { color: "#3b4644", roughness: 0.5, metalness: 0.6 },
  glass: { color: "#cfe3dc", roughness: 0.05, metalness: 0, opacity: 0.35 },
  lamp: { color: "#ffe6b0", roughness: 0.6, metalness: 0, emissive: "#ffd28a" },
  plant: { color: "#4f8a5b", roughness: 0.8, metalness: 0 },
  _defaultMat: { color: "#e9e4d8", roughness: 0.85, metalness: 0 },
};

/** sRGB hex to linear RGB, as glTF stores colour factors. */
function linear(hex) {
  return [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

function transform(m, [x, y, z], w) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
  ];
}

function materials(out) {
  const made = {};
  for (const [name, p] of Object.entries(PALETTE)) {
    const m = out
      .createMaterial(name)
      .setBaseColorFactor([...linear(p.color), p.opacity ?? 1])
      .setRoughnessFactor(p.roughness)
      .setMetallicFactor(p.metalness);
    if (p.opacity !== undefined) {
      m.setAlphaMode("BLEND");
    }
    if (p.emissive !== undefined) {
      m.setEmissiveFactor(linear(p.emissive));
    }
    made[name] = m;
  }
  return made;
}

/** Every primitive of a model, baked to world space, scaled, as plain arrays per material. */
function bake(doc) {
  const parts = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (mesh === null) {
      continue;
    }
    const world = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      const nor = prim.getAttribute("NORMAL");
      const positions = [];
      const normals = [];
      for (let i = 0; i < pos.getCount(); i++) {
        positions.push(...transform(world, pos.getElement(i, []), 1).map((v) => v * SCALE));
        const n = transform(world, nor.getElement(i, []), 0);
        const len = Math.hypot(...n) || 1;
        normals.push(...n.map((v) => v / len));
      }
      const index = prim.getIndices();
      const indices =
        index === null ? positions.map((_, i) => i).slice(0, positions.length / 3) : Array.from(index.getArray());
      const name = prim.getMaterial()?.getName() ?? "_defaultMat";
      parts.push({ material: Object.hasOwn(PALETTE, name) ? name : "_defaultMat", positions, normals, indices });
    }
  }
  return parts;
}

export async function pack(sourceDir, target) {
  // Kenney marks its colours unlit; dropping that is the point, so the notice is noise.
  const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR));
  const out = new Document();
  const buffer = out.createBuffer();
  const palette = materials(out);
  const scene = out.createScene("furniture");
  for (const model of MODELS) {
    const parts = bake(await io.read(`${sourceDir}/${model}.glb`));
    const all = parts.flatMap((p) => p.positions);
    const axis = (k) => all.filter((_, i) => i % 3 === k);
    const [minX, maxX, minY, minZ, maxZ] = [
      Math.min(...axis(0)),
      Math.max(...axis(0)),
      Math.min(...axis(1)),
      Math.min(...axis(2)),
      Math.max(...axis(2)),
    ];
    const shift = [(minX + maxX) / 2, minY, (minZ + maxZ) / 2];
    const mesh = out.createMesh(model);
    for (const part of parts) {
      const positions = new Float32Array(part.positions.map((v, i) => v - shift[i % 3]));
      const prim = out
        .createPrimitive()
        .setAttribute("POSITION", out.createAccessor().setType("VEC3").setArray(positions).setBuffer(buffer))
        .setAttribute(
          "NORMAL",
          out.createAccessor().setType("VEC3").setArray(new Float32Array(part.normals)).setBuffer(buffer),
        )
        .setIndices(out.createAccessor().setType("SCALAR").setArray(new Uint16Array(part.indices)).setBuffer(buffer))
        .setMaterial(palette[part.material]);
      mesh.addPrimitive(prim);
    }
    scene.addChild(out.createNode(model).setMesh(mesh));
  }
  out.getRoot().setDefaultScene(scene);
  await io.write(target, out);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = new URL("..", import.meta.url).pathname;
  await pack(`${here}assets-src/kenney-furniture`, `${here}public/house/furniture.glb`);
  console.log("house: wrote public/house/furniture.glb");
}
