/**
 * The street around the house, loaded as its own chunk once the house is drawn: two
 * Gründerzeit neighbours of two storeys under a deep cornice with a few dim warm windows, the
 * pavement with its kerb, a strip of road, a street lamp, two street trees and a bike stand;
 * behind the yards a sandstone quay, the Main, and the far bank's quay wall with flat land
 * beyond, where Frankfurt's skyline stands (skyline.ts); ground out to every edge of the frame.
 * The neighbours are trimmed in red Main sandstone, and a few Sachsenhausen details stand in
 * the street (frankfurt.ts).
 *
 * The house stays the subject: the neighbours stand in the dusk (the key light comes from
 * behind), their windows glow far less than a lit room's, and in front of the house the
 * street is cut away like the house's front wall, so nothing stands before the section and
 * the cellar shows through it. The ground, the street's paving and the drain under it are drawn
 * in section (section.ts). Built from boxes batched per material: a handful of draw calls.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  Group,
  IcosahedronGeometry,
  LinearFilter,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  TorusGeometry,
} from "three";
import { Batch, piece, standard } from "./batch";
import { buildFrankfurt } from "./frankfurt";
import { waterLook } from "./looks";
import type { Quality } from "./quality";
import { BACK, COPING, FAR_BANK_Z, HORIZON_Y, RIVER, SIDE, WORLD_END } from "./river";
import { roomLightParams } from "./roomLight";
import { buildSection } from "./section";
import { buildSkyline } from "./skyline";
import { dressHouse, type HouseTextures } from "./textures";
import type { SceneLayout } from "./types";

export { FAR_BANK_Z, HORIZON_Y, RIVER } from "./river";

/** The river's share of the flood water's colour, in the dusk. */
const RIVER_DUSK = 0.25;
/** Warm windows next door glow at this share of a lit room's window, never more. */
const WARM_SHARE = 0.085;
/** The street lamp's lantern, at this share of a lit room's window. */
const LANTERN_SHARE = 0.7;

/** A small, repeatable wobble in -1..1, so trees and roofs differ without randomness. */
const wobble = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

type Palette = ReturnType<typeof palette>;

/**
 * How a lit room looks through its window, as a map over the pane (0..1 each way): bright under
 * the ceiling lamp near the top, falling off toward the sill and the sides, where the room is
 * in shade. Never above 1, so the glow stays within its cap.
 */
function roomGlow(): DataTexture {
  const [w, h] = [16, 32];
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [u, v] = [(i + 0.5) / w, (j + 0.5) / h];
      const fall = 0.22 + 0.78 * v ** 1.6;
      const sides = 0.7 + 0.3 * Math.sin(Math.PI * u);
      const lamp = 0.35 * Math.exp(-((u - 0.5) ** 2) / 0.04 - (v - 0.82) ** 2 / 0.02);
      const k = Math.round(Math.min(1, fall * sides + lamp) * 255);
      data.set([k, k, k, 255], (j * w + i) * 4);
    }
  }
  const texture = new DataTexture(data, w, h);
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function palette() {
  const lit = roomLightParams("good", 1).glow;
  /** Glass with a lit room behind it: dark, glossy glass glowing at `share` of a lit room's window. */
  const room = roomGlow();
  const glow = (name: string, color: string, emissive: string, share: number) => {
    const material = new MeshStandardMaterial({
      color: new Color(color),
      roughness: 0.18,
      metalness: 0.1,
      emissive: new Color(emissive),
      emissiveIntensity: lit * share,
      emissiveMap: room,
    });
    material.name = name;
    return material;
  };
  const lantern = new MeshStandardMaterial({
    color: new Color("#fff0d0"),
    roughness: 0.3,
    emissive: new Color("#ffc27a"),
    emissiveIntensity: lit * LANTERN_SHARE,
  });
  lantern.name = "lantern";
  return {
    // Red Main sandstone, as the Gründerzeit rows of Sachsenhausen are trimmed: surrounds, bands,
    // cornice and plinth.
    stone: standard("#6e382d", 0.85, 0, "sandstone"),
    frame: standard("#858077", 0.6),
    glass: standard("#151c29", 0.25, 0.1),
    door: standard("#3d2b21", 0.7),
    slate: standard("#3a383e", 0.8, 0, "rooftile"),
    // A lit room seen through its window (two strengths, so not every room is the same), and
    // drawn curtains that catch its light at the sides.
    warm: glow("warm-window", "#241b15", "#f2b27a", WARM_SHARE),
    warmSoft: glow("warm-window", "#241b15", "#e9b88e", WARM_SHARE * 0.7),
    curtain: glow("curtain", "#4e4034", "#e0a878", WARM_SHARE * 0.45),
    awning: [standard("#3b5546", 0.9), standard("#a89c84", 0.9)],
    fascia: standard("#26302b", 0.7),
    lantern,
    iron: standard("#2c3034", 0.5, 0.6),
    steel: standard("#7a8084", 0.4, 0.6),
    bark: standard("#4a3a2e", 0.95),
    leaves: [standard("#34492f", 0.95), standard("#3e5536", 0.95)].map((m) => {
      m.flatShading = true;
      return m;
    }),
    // Main sandstone for the quays; the far land unlit and in the dusk's own tone, so it stays
    // quiet at any distance and under any light (as the dark row behind the street was).
    quay: standard("#7c5a4c", 0.85, 0, "sandstone"),
    land: new MeshBasicMaterial({ color: new Color("#1a2131") }),
  };
}

/** Storey lines shared with the house, so the row reads as one street: two, under the cornice. */
const FLOORS = [0, 2.9] as const;

/**
 * Glass with a lit room behind it (brightest under the lamp, in shade toward sill and sides), and
 * (if `curtains`) drawn curtains at the sides catching the light. `soft`: a dimmer room.
 */
function litPane(
  b: Batch,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  p: Palette,
  soft: boolean,
  curtains: boolean,
) {
  b.box([x0, y0, 0], [x1, y1, 0.02], soft ? p.warmSoft : p.warm, true);
  if (curtains) {
    const cw = Math.min(0.2, (x1 - x0) * 0.18);
    b.box([x0 + 0.05, y0 + 0.05, 0.02], [x0 + 0.05 + cw, y1 - 0.05, 0.032], p.curtain);
    b.box([x1 - 0.05 - cw, y0 + 0.05, 0.02], [x1 - 0.05, y1 - 0.05, 0.032], p.curtain);
  }
}

/**
 * A café's shopfront on a neighbour's ground floor: wide warm glazing in a stone surround over a
 * low stall riser, a dark fascia, and a striped awning above.
 */
function shopfront(b: Batch, sx0: number, sx1: number, p: Palette) {
  const [y0, y1] = [0.45, 2.5];
  b.box([sx0, 0, 0], [sx1, y0, 0.06], p.stone);
  litPane(b, sx0, sx1, y0, y1, p, false, false);
  for (const x of [sx0 + (sx1 - sx0) / 3, sx0 + ((sx1 - sx0) * 2) / 3]) {
    b.box([x - 0.03, y0, 0.02], [x + 0.03, y1, 0.05], p.frame);
  }
  b.box([sx0, 2.0, 0.02], [sx1, 2.05, 0.05], p.frame);
  b.box([sx0 - 0.16, 0, 0], [sx0, 2.5, 0.08], p.stone);
  b.box([sx1, 0, 0], [sx1 + 0.16, 2.5, 0.08], p.stone);
  b.box([sx0 - 0.16, 2.5, 0], [sx1 + 0.16, 2.76, 0.1], p.fascia);
  // Awning: canvas stripes sloping out from above the fascia, with a short valance.
  const [wallY, frontY, reach] = [3.3, 3.02, 1.0];
  const slope = Math.hypot(wallY - frontY, reach);
  const stripes = 7;
  const width = (sx1 - sx0 + 0.2) / stripes;
  for (let i = 0; i < stripes; i++) {
    const cx = sx0 - 0.1 + width * (i + 0.5);
    const canvas = new BoxGeometry(width, 0.03, slope);
    canvas.rotateX(Math.atan2(wallY - frontY, reach));
    canvas.translate(cx, (wallY + frontY) / 2, reach / 2);
    b.add(canvas, p.awning[i % 2] as Material);
    b.box(
      [cx - width / 2, frontY - 0.14, reach - 0.02],
      [cx + width / 2, frontY, reach + 0.01],
      p.awning[i % 2] as Material,
    );
  }
}

/**
 * A Gründerzeit neighbour of two storeys: plastered facade over a sandstone plinth, a storey
 * band and a deep cornice, three window axes with stone surrounds and white frames, and a flat
 * roof behind the cornice, so it stays below the house's eaves and the view across the river
 * stays open. `warm`
 * names the windows with a lit room behind them (storey, axis); the ground floor's middle axis
 * is the door; `shop` gives that floor's axis a café's shopfront instead of a window.
 */
function neighbour(
  name: string,
  side: { x0: number; x1: number; height: number },
  depth: number,
  plaster: string,
  warm: readonly (readonly [number, number])[],
  shop: number | null,
  p: Palette,
): Group {
  const { x0, x1, height: H } = side;
  const b = new Batch();
  const wall = standard(plaster, 0.92, 0, "plaster");
  // The side walls face the dusk key light; darker, so the gaps beside the house stay quiet.
  const flank = standard(`#${new Color(plaster).multiplyScalar(0.55).getHexString()}`, 0.95, 0, "plaster");
  b.box([x0, 0, -depth], [x1, H, 0], [flank, flank, p.slate, flank, wall, flank]);
  const axes = [0, 1, 2].map((i) => x0 + ((x1 - x0) * (i + 0.5)) / 3);
  const w = 1.1;
  const door = axes[1] as number;
  const shopAt = shop === null ? null : (axes[shop] as number);
  const shopSpan: [number, number] | null = shopAt === null ? null : [shopAt - 1.1, shopAt + 1.05];
  // Plinth, around the door and the shopfront.
  const gaps = [
    [door - 0.78, door + 0.78],
    ...(shopSpan === null ? [] : [[shopSpan[0] - 0.16, shopSpan[1] + 0.16]]),
  ].sort((a, b2) => (a[0] as number) - (b2[0] as number));
  let from = x0;
  for (const [g0, g1] of gaps as [number, number][]) {
    if (g0 > from) {
      b.box([from, 0, 0], [g0, 0.85, 0.06], p.stone);
    }
    from = g1;
  }
  if (from < x1) {
    b.box([from, 0, 0], [x1, 0.85, 0.06], p.stone);
  }
  if (shopSpan !== null) {
    shopfront(b, shopSpan[0], shopSpan[1], p);
  }
  for (const y of FLOORS.slice(1)) {
    b.box([x0, y - 0.1, 0], [x1, y + 0.08, 0.09], p.stone);
  }
  b.box([x0, H - 0.6, 0], [x1, H - 0.42, 0.12], p.stone);
  b.box([x0, H - 0.42, 0], [x1, H, 0.3], p.stone);
  for (const [storey, floor] of FLOORS.entries()) {
    for (const [axis, cx] of axes.entries()) {
      if (storey === 0 && axis === 1) {
        // The front door, with a glazed transom and a stone surround.
        b.box([cx - 0.6, 0, 0], [cx + 0.6, 2.35, 0.03], p.door);
        b.box([cx - 0.6, 2.4, 0], [cx + 0.6, 2.6, 0.02], p.glass);
        b.box([cx - 0.6, 2.35, 0.02], [cx + 0.6, 2.4, 0.05], p.frame);
        b.box([cx - 0.78, 0, 0], [cx - 0.6, 2.6, 0.08], p.stone);
        b.box([cx + 0.6, 0, 0], [cx + 0.78, 2.6, 0.08], p.stone);
        b.box([cx - 0.78, 2.6, 0], [cx + 0.78, 2.78, 0.1], p.stone);
        continue;
      }
      if (storey === 0 && axis === shop) {
        continue;
      }
      const y0 = floor + 1.0;
      const y1 = floor + 2.45;
      const lit = warm.findIndex(([s, a]) => s === storey && a === axis);
      if (lit < 0) {
        b.box([cx - w / 2, y0, 0], [cx + w / 2, y1, 0.02], p.glass);
      } else {
        // Every room a little different: dimmer or brighter, curtains drawn or not.
        litPane(b, cx - w / 2, cx + w / 2, y0, y1, p, lit % 2 === 1, lit !== 1);
      }
      // Frame: border, mullion, transom.
      b.box([cx - w / 2, y0, 0.02], [cx - w / 2 + 0.05, y1, 0.045], p.frame);
      b.box([cx + w / 2 - 0.05, y0, 0.02], [cx + w / 2, y1, 0.045], p.frame);
      b.box([cx - w / 2 + 0.05, y1 - 0.05, 0.02], [cx + w / 2 - 0.05, y1, 0.045], p.frame);
      b.box([cx - w / 2 + 0.05, y0, 0.02], [cx + w / 2 - 0.05, y0 + 0.05, 0.045], p.frame);
      b.box([cx - 0.025, y0 + 0.05, 0.02], [cx + 0.025, y1 - 0.05, 0.045], p.frame);
      const transom = y0 + (y1 - y0) * 0.72;
      b.box([cx - w / 2 + 0.05, transom, 0.02], [cx + 0.025 - 0.05, transom + 0.05, 0.045], p.frame);
      b.box([cx + 0.025, transom, 0.02], [cx + w / 2 - 0.05, transom + 0.05, 0.045], p.frame);
      // Stone surround: jambs, a lintel with a little hood, and a sill.
      b.box([cx - w / 2 - 0.14, y0, 0], [cx - w / 2, y1, 0.07], p.stone);
      b.box([cx + w / 2, y0, 0], [cx + w / 2 + 0.14, y1, 0.07], p.stone);
      b.box([cx - w / 2 - 0.2, y1, 0], [cx + w / 2 + 0.2, y1 + 0.22, 0.12], p.stone);
      b.box([cx - w / 2 - 0.16, y0 - 0.1, 0], [cx + w / 2 + 0.16, y0, 0.14], p.stone);
    }
  }
  return piece(name, ...b.meshes());
}

/**
 * The riverside behind the yards: our quay's sandstone coping, the Main as one calm sheet of the
 * flood's water colour (opaque, no reflection pass, nothing moves), and the far bank's quay wall
 * with flat land behind it out to the world's end.
 */
function riverside(p: Palette, quality: Quality): Group[] {
  const w = waterLook(quality);
  // The flood's water colour, dimmed to the dusk and matte: seen this low, a glossy sheet would
  // give back the whole bright sky at the grazing angle and outshine the house.
  const water = new MeshLambertMaterial({ color: new Color(w.color).multiplyScalar(RIVER_DUSK) });
  water.name = "river";
  const bed = RIVER.y - 2;
  const quay = new Batch().box([-SIDE, bed, RIVER.zNear], [SIDE, COPING.rise, BACK], p.quay);
  const river = new Batch().box([-SIDE, bed, FAR_BANK_Z], [SIDE, RIVER.y, RIVER.zNear], water);
  const wall = 1.2;
  const far = new Batch()
    .box([-SIDE, bed, FAR_BANK_Z - wall], [SIDE, HORIZON_Y, FAR_BANK_Z], p.quay)
    .box([-SIDE, HORIZON_Y - 1, WORLD_END], [SIDE, HORIZON_Y, FAR_BANK_Z - wall], p.land);
  return [piece("quay", ...quay.meshes()), piece("river", ...river.meshes()), piece("far-bank", ...far.meshes())];
}

/** A soft warm pool of lamplight on the pavement, kept to the pavement's own rectangle. */
function lightPool(x: number, z: number, x0: number, x1: number, z0: number, z1: number): Mesh {
  const [w, h] = [48, 40];
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const px = x0 + ((x1 - x0) * (i + 0.5)) / w;
      const pz = z1 - ((z1 - z0) * (j + 0.5)) / h;
      const d = Math.hypot(px - x, pz - z) / 2.2;
      const a = Math.max(0, 1 - d) ** 2;
      data.set([255, 255, 255, Math.round(a * 255)], (j * w + i) * 4);
    }
  }
  const texture = new DataTexture(data, w, h);
  texture.needsUpdate = true;
  const material = new MeshBasicMaterial({
    color: new Color("#ffb46e"),
    map: texture,
    transparent: true,
    opacity: 0.28,
    blending: AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const geometry = new PlaneGeometry(x1 - x0, z1 - z0);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((x0 + x1) / 2, 0.01, (z0 + z1) / 2);
  const mesh = new Mesh(geometry, material);
  mesh.name = "lamp-pool";
  mesh.userData.solids = [];
  return mesh;
}

/** A cast-iron street lamp with a warm lantern, and its pool of light on the pavement. */
function lamp(layout: SceneLayout, x: number, z: number, p: Palette): Group {
  const b = new Batch();
  const height = 4.2;
  b.add(new CylinderGeometry(0.16, 0.2, 0.5, 12).translate(x, 0.25, z), p.iron);
  b.add(new CylinderGeometry(0.05, 0.07, height, 10).translate(x, height / 2, z), p.iron);
  b.add(new CylinderGeometry(0.09, 0.06, 0.18, 10).translate(x, height + 0.06, z), p.iron);
  b.add(new CylinderGeometry(0.2, 0.13, 0.5, 6).translate(x, height + 0.4, z), p.lantern);
  b.add(new CylinderGeometry(0.03, 0.27, 0.22, 6).translate(x, height + 0.76, z), p.iron);
  const g = piece("lamp", ...b.meshes());
  g.add(lightPool(x, z, x - 2.2, Math.min(x + 2.2, layout.street.cut[0]), 0, layout.street.pavement));
  return g;
}

/** A street tree: a straight trunk, then a canopy of a few overlapping, gently irregular crowns. */
function tree(name: string, x: number, z: number, seed: number, p: Palette): Group {
  const b = new Batch();
  b.add(new CylinderGeometry(0.11, 0.16, 3.4, 9).translate(x, 1.7, z), p.bark);
  b.box([x - 0.6, 0, z - 0.6], [x + 0.6, 0.015, z + 0.6], p.iron);
  const crowns: readonly (readonly [number, number, number, number])[] = [
    [0, 4.4, 0, 1.45],
    [-0.75, 3.9, 0.2, 1.05],
    [0.7, 4.0, -0.15, 1.1],
    [0.1, 5.25, 0.05, 1.0],
  ];
  for (const [i, [dx, y, dz, r]] of crowns.entries()) {
    const crown = new IcosahedronGeometry(r, 1);
    const position = crown.getAttribute("position");
    for (let v = 0; v < position.count; v++) {
      // Same corner, same push: the faces stay closed.
      const key = Math.round(position.getX(v) * 97 + position.getY(v) * 89 + position.getZ(v) * 83);
      const k = 1 + 0.13 * wobble(seed * 31 + i * 7 + key);
      position.setXYZ(v, position.getX(v) * k, position.getY(v) * k * 0.85, position.getZ(v) * k);
    }
    crown.computeVertexNormals();
    crown.translate(x + dx, y, z + dz);
    b.add(crown, p.leaves[i % 2] as Material);
  }
  return piece(name, ...b.meshes());
}

/** Two bent-steel bike hoops on the pavement, set square to the kerb. */
function bikeStand(x: number, z: number, p: Palette): Group {
  const b = new Batch();
  for (const dx of [0, 0.6]) {
    const hoop = new TorusGeometry(0.38, 0.025, 6, 16, Math.PI);
    hoop.rotateY(Math.PI / 2);
    hoop.translate(x + dx, 0.42, z);
    b.add(hoop, p.steel);
    for (const end of [-0.38, 0.38]) {
      b.add(new CylinderGeometry(0.025, 0.025, 0.42, 6).translate(x + dx, 0.21, z + end), p.steel);
    }
  }
  return piece("bike-stand", ...b.meshes());
}

/** The street, ready to add to the scene; wears the house's textures (normal maps off the low tier). */
export default function buildStreet(layout: SceneLayout, textures: HouseTextures, quality: Quality): Group {
  const p = palette();
  const root = new Group();
  root.name = "street";
  const section = buildSection(layout, textures, quality);
  // The drain under the street, for the flood to follow when the street is in.
  root.userData.drain = section.drain;
  const { left, right, depth, pavement } = layout.street;
  root.add(
    section.group,
    neighbour(
      "neighbour-left",
      left,
      depth,
      "#59524a",
      [
        [0, 0],
        [1, 1],
        [1, 2],
      ],
      null,
      p,
    ),
    neighbour(
      "neighbour-right",
      right,
      depth,
      "#4c5251",
      [
        [0, 2],
        [1, 0],
        [1, 1],
      ],
      // The café's shopfront, behind its table on the pavement.
      0,
      p,
    ),
    ...riverside(p, quality),
    lamp(layout, left.x1 - 1.6, pavement - 0.45, p),
    tree("tree-left", left.x1 - 4.3, pavement - 0.6, 1, p),
    tree("tree-right", right.x1 - 2.3, pavement - 0.6, 2, p),
    bikeStand(left.x1 - 3.4, pavement / 2 - 0.1, p),
    // The street's name, a Wasserhäuschen, the tram, and the café's Apfelwein signs.
    buildFrankfurt(layout, textures, quality),
  );
  dressHouse(root, textures, quality);
  root.add(buildSkyline(quality));
  // The stage frees geometry and materials; the street's own maps (the lamp's pool, the window
  // glow, the skyline's window grid and river streaks, the signs and the Bembel) are freed here.
  root.userData.dispose = () => {
    root.traverse((o) => {
      const material = (o as Mesh).material;
      // Drawn maps only (the lamp's pool, the signs, the Bembel's glaze); the loaded set is the stage's.
      if (
        (material instanceof MeshBasicMaterial || material instanceof MeshStandardMaterial) &&
        material.map instanceof DataTexture
      ) {
        material.map.dispose();
      }
      if (material instanceof MeshStandardMaterial && material.emissiveMap instanceof DataTexture) {
        material.emissiveMap.dispose();
      }
    });
  };
  return root;
}
