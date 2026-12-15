/**
 * The street around the house, loaded as its own chunk once the house is drawn: two
 * Gründerzeit neighbours with a few dim warm windows, a dark row of houses behind, a soft
 * skyline far off, the pavement with its kerb, a strip of road, a street lamp, two street
 * trees and a bike stand, and ground out to every edge of the frame.
 *
 * The house stays the subject: the neighbours stand in the dusk (the key light comes from
 * behind), their windows glow far less than a lit room's, and in front of the house the
 * street is cut away like the house's front wall, so nothing stands before the section and
 * the cellar shows through it. Built from boxes batched per material: a handful of draw calls.
 */
import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  LinearFilter,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  TorusGeometry,
} from "three";
import type { Quality } from "./quality";
import { roomLightParams } from "./roomLight";
import { dressHouse, type HouseTextures, type TextureName, worldUv } from "./textures";
import type { SceneLayout } from "./types";

type V3 = readonly [number, number, number];
/** Materials per box face, in BoxGeometry order: px, nx, py, ny, pz, nz. */
type Faces = Material | readonly Material[];
const isList = (faces: Faces): faces is readonly Material[] => Array.isArray(faces);

/** How far the ground reaches: sideways, back to the skyline, and toward (past) the camera. */
const SIDE = 160;
const FAR = -126;
const NEAR = 70;
/** Deep enough that no camera pose looks under the earth's cut face. */
const DEEP = -24;
/** The gravel footing under the cellar slab, as the section shows it. */
const FOOTING = 0.35;
/** The sand bed under pavement and road, as the section shows it. */
const BED = 0.4;
/** The skyline's plane, just in front of the ground's far edge. */
const SKYLINE_Z = -120;
/** The house's cellar floor slab, under which the earth is whole. */
const CELLAR_BOTTOM = -2.5;
/** Warm windows next door glow at this share of a lit room's window, never more. */
const WARM_SHARE = 0.085;
/** The street lamp's lantern, at this share of a lit room's window. */
const LANTERN_SHARE = 0.7;

const standard = (color: string, roughness = 0.9, metalness = 0, texture?: TextureName) => {
  const material = new MeshStandardMaterial({ color: new Color(color), roughness, metalness });
  if (texture !== undefined) {
    material.userData.texture = texture;
  }
  return material;
};

/**
 * Geometry gathered per material and merged into one mesh each. Boxes are given by corners in
 * world metres; their UVs run in metres like the house's, so the textures keep their scale.
 */
class Batch {
  private readonly parts = new Map<Material, BufferGeometry[]>();
  private readonly solids: Box3[] = [];

  /** `ownUv`: keep the box's own 0..1 UVs on each face (for a map drawn per pane), not metres. */
  box(min: V3, max: V3, faces: Faces, ownUv = false): this {
    const geometry = new BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    geometry.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    this.solids.push(new Box3().setFromArray([...min, ...max]));
    return this.gather(geometry, faces, ownUv);
  }

  /** Any geometry already placed in the world, as one solid (its bounding box). */
  add(geometry: BufferGeometry, faces: Faces): this {
    geometry.computeBoundingBox();
    this.solids.push((geometry.boundingBox as Box3).clone());
    return this.gather(geometry, faces);
  }

  /** Splits a geometry by face material (box faces may each take their own) and keeps the parts. */
  private gather(geometry: BufferGeometry, faces: Faces, ownUv = false): this {
    if (!ownUv) {
      worldUv(geometry, 1);
    }
    const flat = geometry.index === null ? geometry : geometry.toNonIndexed();
    const groups: { start: number; count: number; materialIndex?: number | undefined }[] =
      flat.groups.length > 0 ? flat.groups : [{ start: 0, count: flat.getAttribute("position").count }];
    for (const [i, group] of groups.entries()) {
      const material = isList(faces) ? (faces[group.materialIndex ?? i] as Material) : faces;
      const part = new BufferGeometry();
      for (const name of ["position", "normal", "uv"]) {
        const source = flat.getAttribute(name);
        const size = source.itemSize;
        part.setAttribute(
          name,
          new BufferAttribute(
            (source.array as Float32Array).slice(group.start * size, (group.start + group.count) * size),
            size,
          ),
        );
      }
      const list = this.parts.get(material) ?? [];
      list.push(part);
      this.parts.set(material, list);
    }
    return this;
  }

  /** One mesh per material; each lists the boxes it was built from (`userData.solids`). */
  meshes(): Mesh[] {
    return [...this.parts].map(([material, list]) => {
      const count = list.reduce((n, g) => n + g.getAttribute("position").count, 0);
      const merged = new BufferGeometry();
      for (const name of ["position", "normal", "uv"]) {
        const size = name === "uv" ? 2 : 3;
        const array = new Float32Array(count * size);
        let offset = 0;
        for (const g of list) {
          const source = g.getAttribute(name).array as Float32Array;
          array.set(source, offset);
          offset += source.length;
        }
        merged.setAttribute(name, new BufferAttribute(array, size));
      }
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new Mesh(merged, material);
      mesh.receiveShadow = true;
      mesh.userData.solids = this.solids;
      return mesh;
    });
  }
}

/**
 * An upright prism: a floor plan of (x, z) corners, from y0 up to y1. Its caps (group 0) take
 * the first material, its sides (group 1) the second.
 */
function prism(corners: readonly (readonly [number, number])[], y0: number, y1: number): BufferGeometry {
  const shape = new Shape();
  for (const [i, [x, z]] of corners.entries()) {
    if (i === 0) {
      shape.moveTo(x, z);
    } else {
      shape.lineTo(x, z);
    }
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  // Shape y becomes world z; the extrusion runs down from y1.
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, y1, 0);
  return geometry;
}

/** A named piece of the street (`userData.piece`, as the house's pieces are named). */
function piece(name: string, ...children: Mesh[]): Group {
  const g = new Group();
  g.name = name;
  g.userData.piece = { place: "street", name };
  if (children.length > 0) {
    g.add(...children);
  }
  return g;
}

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
    soil: standard("#4a3b30", 0.97, 0, "concrete"),
    sand: standard("#8a7d6a", 0.95, 0, "concrete"),
    footing: standard("#8f8676", 0.9, 0, "concrete"),
    // Earth in section: warm and legible near the top, fading into the dark further down.
    strata: [
      { top: 0, color: "#7a5d45" },
      { top: -1.1, color: "#6c513d" },
      { top: -2.9, color: "#5a4433" },
      { top: -5.2, color: "#433328" },
      { top: -8.5, color: "#2c231c" },
    ].map(({ top, color }) => ({ top, material: standard(color, 0.97, 0, "concrete") })),
    yard: standard("#3f4b38", 0.95),
    cobbles: standard("#8a8378", 0.9, 0, "cobbles"),
    kerb: standard("#8f8a82", 0.85, 0, "concrete"),
    road: standard("#4b4a4b", 0.95, 0, "concrete"),
    stone: standard("#5e4036", 0.85, 0, "sandstone"),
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
    row: new MeshBasicMaterial({ color: new Color("#161d2d") }),
    skyline: new MeshBasicMaterial({ color: new Color("#28344f") }),
  };
}

/**
 * Earth around the cellar, cut at z = 0 like the house; the yards behind; and toward the viewer,
 * on each side of the section, pavement, kerb, road, kerb and the far pavement out past the camera.
 */
function ground(layout: SceneLayout, p: Palette): Group[] {
  const { pavement: P, kerb: K, road: R, drop, cut } = layout.street;
  const [cutL, cutR] = cut;
  const back = -layout.depth - 0.02;
  const earth = new Batch();
  // Cut faces of the ground show it in section: strata of soil, under a bed of sand below the paving.
  const cutAt = (top: Material, face: Material): Material[] => [face, face, top, face, face, face];
  /** Calls `add` once per stratum that the span y0..y1 crosses, with that stratum's material. */
  const strata = (y0: number, y1: number, add: (from: number, to: number, soil: Material) => void) => {
    for (const [i, { top, material }] of p.strata.entries()) {
      const bottom = p.strata[i + 1]?.top ?? DEEP;
      const [from, to] = [Math.max(y0, bottom), Math.min(y1, top)];
      if (to > from) {
        add(from, to, material);
      }
    }
  };
  // Under the cellar: the footing it stands on, then whole earth.
  earth.box([cutL, CELLAR_BOTTOM - FOOTING, FAR], [cutR, CELLAR_BOTTOM, 0], p.footing);
  strata(DEEP, CELLAR_BOTTOM - FOOTING, (from, to, soil) => earth.box([cutL, from, FAR], [cutR, to, 0], soil));
  // Beside it in the gap, and behind the house.
  strata(CELLAR_BOTTOM, 0, (from, to, soil) =>
    earth.box([cutL, from, FAR], [-0.3, to, 0], to === 0 ? cutAt(p.yard, soil) : soil),
  );
  earth.box([-0.3, CELLAR_BOTTOM, FAR], [layout.width + 0.3, 0, back], cutAt(p.yard, p.soil));
  if (cutR > layout.width + 0.3) {
    earth.box([layout.width + 0.3, CELLAR_BOTTOM, FAR], [cutR, 0, 0], cutAt(p.yard, p.soil));
  }
  const pavement = new Batch();
  const road = new Batch();
  // In front of the house the street is cut away; the cut's sides lean in toward the viewer,
  // along the resting camera's sight, so its cut faces stay (nearly) edge-on, and meet where
  // the far pavement runs whole again.
  const [inL, inR] = layout.street.taper;
  const edge = (side: 0 | 1, z: number) => (side === 0 ? cutL + inL * z : cutR - inR * z);
  const close = (cutR - cutL) / (inL + inR);
  const strip = (side: 0 | 1, z0: number, z1: number, y0: number, y1: number): BufferGeometry => {
    const outer = side === 0 ? -SIDE : SIDE;
    return prism(
      [
        [outer, z0],
        [edge(side, z0), z0],
        [edge(side, z1), z1],
        [outer, z1],
      ],
      y0,
      y1,
    );
  };
  const zKerb = P;
  const zRoad = P + K;
  const zFarKerb = P + K + R;
  const zFar = zFarKerb + K;
  for (const side of [0, 1] as const) {
    const [x0, x1] = side === 0 ? [-SIDE, cutL] : [cutR, SIDE];
    earth.box([x0, DEEP, FAR], [x1, 0, 0], cutAt(p.yard, p.soil));
    // Under the street: soil in strata, then the sand bed the paving lies in.
    strata(DEEP, -BED, (from, to, soil) => earth.add(strip(side, 0, close, from, to), soil));
    pavement.add(strip(side, 0, zKerb, -BED, 0), [p.cobbles, p.sand]);
    pavement.add(strip(side, zKerb, zRoad, -BED, 0), [p.kerb, p.kerb]);
    road.add(strip(side, zRoad, zFarKerb, -BED, -drop), [p.road, p.sand]);
    pavement.add(strip(side, zFarKerb, zFar, -BED, 0), [p.kerb, p.kerb]);
    pavement.add(strip(side, zFar, close, -BED, 0), [p.cobbles, p.sand]);
  }
  // Past the point where the cut closes, the far pavement runs whole.
  earth.box([-SIDE, DEEP, close], [SIDE, -BED, NEAR], p.soil);
  pavement.box([-SIDE, -BED, close], [SIDE, 0, NEAR], cutAt(p.cobbles, p.sand));
  return [piece("ground", ...earth.meshes()), piece("pavement", ...pavement.meshes()), piece("road", ...road.meshes())];
}

/** Storey lines shared with the house, so the row reads as one street. */
const FLOORS = [0, 2.9, 5.8] as const;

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
 * A Gründerzeit neighbour: plastered facade over a sandstone plinth, storey bands and a deep
 * cornice, three window axes with stone surrounds and white frames, a slate mansard. `warm`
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
  b.box([x0, 0, -depth], [x1, H, 0], [flank, flank, p.slate, p.soil, wall, flank]);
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
  // Mansard: a steep slate face rising back from the cornice, then a low flat top.
  const rise = 1.5;
  const run = 1.3;
  const slope = new BoxGeometry(x1 - x0 - 0.2, 0.12, Math.hypot(rise, run));
  slope.rotateX(Math.atan2(rise, run));
  slope.translate((x0 + x1) / 2, H + rise / 2 + 0.05, -run / 2 - 0.05);
  b.add(slope, p.slate);
  b.box([x0 + 0.1, H, -depth + 0.4], [x1 - 0.1, H + rise, -run - 0.05], p.slate);
  return piece(name, ...b.meshes());
}

/** A dark row of houses behind the street: blocks of varying height, some gabled, some with a flat roof storey. */
function silhouettes(p: Palette): Group {
  const b = new Batch();
  let x = -SIDE;
  for (let i = 0; x < SIDE; i++) {
    const w = 6 + 4 * Math.abs(wobble(i));
    const h = 9 + 2.5 * Math.abs(wobble(i + 50));
    const z0 = -24 - 2 * Math.abs(wobble(i + 90));
    b.box([x, 0, z0], [x + w, h, -17], p.row);
    const roof = wobble(i + 7);
    if (roof > 0.2) {
      // A gable toward the street.
      const gable = new Shape();
      gable.moveTo(x, h);
      gable.lineTo(x + w, h);
      gable.lineTo(x + w / 2, h + w * 0.42);
      gable.closePath();
      b.add(new ExtrudeGeometry(gable, { depth: -17 - z0, bevelEnabled: false }).translate(0, 0, z0), p.row);
    } else if (roof < -0.3) {
      b.box([x + 0.6, h, z0 + 1], [x + w - 0.6, h + 1.3, -18.2], p.row);
    }
    x += w;
  }
  return piece("silhouettes", ...b.meshes());
}

/**
 * A generic skyline far behind: a low band of city with a few towers, flat and hazy, standing
 * on the ground. No real building: plain stepped blocks.
 */
function skyline(p: Palette): Group {
  const towers: readonly (readonly [number, number, number])[] = [
    [-74, 6, 18],
    [-58, 8, 21],
    [-44, 5, 17],
    [-27, 7, 20],
    [-6, 6, 19],
    [9, 5, 22],
    [17, 8, 18],
    [36, 6, 21],
    [52, 9, 17.5],
    [71, 5, 20],
    [88, 7, 18],
    [104, 6, 21],
  ];
  const base = 14;
  const shape = new Shape();
  shape.moveTo(-2 * SIDE, -1);
  shape.lineTo(-2 * SIDE, base);
  for (const [x, w, h] of towers) {
    shape.lineTo(x, base);
    shape.lineTo(x, h);
    // A setback near the top of every other tower.
    if (h > 19.5) {
      shape.lineTo(x + w * 0.2, h);
      shape.lineTo(x + w * 0.2, h + 1.6);
      shape.lineTo(x + w * 0.8, h + 1.6);
      shape.lineTo(x + w * 0.8, h);
    }
    shape.lineTo(x + w, h);
    shape.lineTo(x + w, base);
  }
  shape.lineTo(2 * SIDE, base);
  shape.lineTo(2 * SIDE, -1);
  shape.closePath();
  const geometry = new ShapeGeometry(shape);
  geometry.translate(0, 0, SKYLINE_Z);
  const mesh = new Mesh(geometry, p.skyline);
  return piece("skyline", mesh);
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
  const { left, right, depth, pavement } = layout.street;
  root.add(
    ...ground(layout, p),
    neighbour(
      "neighbour-left",
      left,
      depth,
      "#59524a",
      [
        [0, 0],
        [1, 1],
        [2, 2],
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
        [1, 2],
        [2, 0],
        [2, 1],
      ],
      // The café's shopfront, behind its table on the pavement.
      0,
      p,
    ),
    silhouettes(p),
    skyline(p),
    lamp(layout, left.x1 - 1.6, pavement - 0.45, p),
    tree("tree-left", left.x1 - 4.3, pavement - 0.6, 1, p),
    tree("tree-right", right.x1 - 2.3, pavement - 0.6, 2, p),
    bikeStand(left.x1 - 3.4, pavement / 2 - 0.1, p),
  );
  dressHouse(root, textures, quality);
  // The stage frees geometry and materials; the street's own map (the lamp's pool) is freed here.
  root.userData.dispose = () => {
    root.traverse((o) => {
      const material = (o as Mesh).material;
      if (material instanceof MeshBasicMaterial && material.map instanceof DataTexture) {
        material.map.dispose();
      }
      if (material instanceof MeshStandardMaterial && material.emissiveMap instanceof DataTexture) {
        material.emissiveMap.dispose();
      }
    });
  };
  return root;
}
