/**
 * The architecture of the cut-away Altbau, drawn in code to fit the layout exactly:
 * structure in sandstone and plaster with an ink-dark section cut, each room's inner
 * surfaces in its own material (lit only by its own lamp), windows whose panes glow when
 * the room is insured, a tiled gable roof, the street with a café, and the earth around the cellar.
 */
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector3,
} from "three";
import { litByRoom, type RoomUniforms, roomUniforms } from "./roomLight";
import { type TextureName, worldUv } from "./textures";
import type { SceneLayout, SceneRoom } from "./types";

export type RoomRig = {
  room: SceneRoom;
  uniforms: RoomUniforms;
  /** Everything that belongs to the room; furniture and hazards are added here. */
  group: Group;
  /** Window glass and lamp shades: their glow follows the verdict. */
  glows: MeshStandardMaterial[];
  /** Invisible box for picking the room with a pointer. */
  hit: Mesh;
  /** The room's own clone of a shared material, lit by its lamp. */
  own: (material: Material) => Material;
};

/** `ground`: the simple ground the house stands on until (or unless) the street replaces it. */
export type Building = { root: Group; rigs: Map<string, RoomRig>; ridge: number; ground: Group };

/** Where a room's box ends toward the viewer: the cut face (z = 0), or its own front before it. */
export const frontOf = (room: SceneRoom): number => Math.max(0, room.max[2]);

/** The section ink of the cut faces. */
export const INK = "#2a2421";
const SANDSTONE = "#b47a62";
const PLASTER = "#d8cfc0";
const TILE = "#a4553d";
const EARTH = "#4b3a30";
const GRASS = "#5f7a4e";
const PAVEMENT = "#9d978c";
const FRAME = "#f2eee6";

/** A room's colours, and the texture each surface takes once textures are loaded. */
type Surface = {
  floor: string;
  wall: string;
  ceiling: string;
  floorTex: TextureName;
  wallTex: TextureName;
  ceilingTex: TextureName;
};
const SURFACES: Readonly<Record<string, Surface>> = {
  dach: { floor: "#cfa778", wall: "#eee2cc", ceiling: "#e6d6bc", ...dressed("oak", "plaster") },
  kueche: { floor: "#d8ccb6", wall: "#ede2cc", ceiling: "#f1e8d8", ...dressed("oak", "plaster") },
  bad: { floor: "#dfe5e2", wall: "#d3e2dc", ceiling: "#f1e8d8", ...dressed("tiles", "tiles") },
  terrasse: { floor: "#c08f5f", wall: "#eadbc2", ceiling: "#f1e8d8", ...dressed("oak", "plaster") },
  flur: { floor: "#a97b52", wall: "#e9dfcf", ceiling: "#f6f1e7", ...dressed("oak", "plaster") },
  keller: { floor: "#a39c90", wall: "#c6beb1", ceiling: "#b9b1a4", ...dressed("concrete", "concrete", "concrete") },
  cafe: { floor: "#b9b2a6", wall: "#efe2cf", ceiling: "#f6f1e7", ...dressed("cobbles", "plaster") },
};

function dressed(floorTex: TextureName, wallTex: TextureName, ceilingTex: TextureName = "plaster") {
  return { floorTex, wallTex, ceilingTex };
}

/** The kitchen's tiled splashback: from the worktop up, around the window. */
const SPLASHBACK = { place: "kueche", from: 0.88, to: 1.6, color: "#f3ede2" } as const;

/** Openings in the back wall: centre x, width, sill and head heights above the room floor. */
type Opening = { x: number; w: number; from: number; to: number; door: boolean };
const OPENINGS: Readonly<Record<string, Opening>> = {
  terrasse: { x: 3.9, w: 1.1, from: 0, to: 2.2, door: true },
  flur: { x: 7.25, w: 0.85, from: 0, to: 2.15, door: true },
  kueche: { x: 3.6, w: 1.0, from: 1.0, to: 2.3, door: false },
  bad: { x: 6.9, w: 0.7, from: 1.5, to: 2.3, door: false },
};

/** A plain material; `texture` names the map it takes once textures are loaded (see dressHouse). */
const standard = (color: string, roughness = 0.85, metalness = 0, texture?: TextureName) => {
  const material = new MeshStandardMaterial({ color: new Color(color), roughness, metalness });
  if (texture !== undefined) {
    material.userData.texture = texture;
  }
  return material;
};

/** A box from min to max corner; faces in BoxGeometry order px, nx, py, ny, pz, nz. */
function box(min: readonly number[], max: readonly number[], material: Material | Material[], shadows = true): Mesh {
  const size = [0, 1, 2].map((i) => (max[i] as number) - (min[i] as number));
  const mesh = new Mesh(new BoxGeometry(size[0], size[1], size[2]), material);
  mesh.position.set(
    ((min[0] as number) + (max[0] as number)) / 2,
    ((min[1] as number) + (max[1] as number)) / 2,
    ((min[2] as number) + (max[2] as number)) / 2,
  );
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  // UVs in metres from world position, so a texture runs on across neighbouring boxes.
  worldUv(mesh.geometry, 1, [mesh.position.x, mesh.position.y, mesh.position.z]);
  return mesh;
}

/** The section look: every face plain except the cut face toward the viewer, which is ink. */
const cut = (face: Material, ink: Material): Material[] => [face, face, face, face, ink, face];

/** A wall slab from x0 to x1 with rectangular holes, as boxes around them. */
function wallWithHoles(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  holes: readonly { x0: number; x1: number; y0: number; y1: number }[],
  material: Material | Material[],
): Mesh[] {
  const parts: Mesh[] = [];
  let x = x0;
  for (const h of [...holes].sort((a, b) => a.x0 - b.x0)) {
    if (h.x0 > x) {
      parts.push(box([x, y0, z0], [h.x0, y1, z1], material));
    }
    if (h.y0 > y0) {
      parts.push(box([h.x0, y0, z0], [h.x1, h.y0, z1], material));
    }
    if (h.y1 < y1) {
      parts.push(box([h.x0, h.y1, z0], [h.x1, y1, z1], material));
    }
    x = h.x1;
  }
  if (x < x1) {
    parts.push(box([x, y0, z0], [x1, y1, z1], material));
  }
  return parts;
}

function holeFor(room: SceneRoom) {
  const o = OPENINGS[room.place];
  return o === undefined
    ? null
    : { x0: o.x - o.w / 2, x1: o.x + o.w / 2, y0: room.min[1] + o.from, y1: room.min[1] + o.to, door: o.door };
}

/** Frame, mullions and glowing pane for a window or glazed door. */
function windowIn(hole: NonNullable<ReturnType<typeof holeFor>>, z: number, pane: Material, frame: Material): Group {
  const g = new Group();
  const t = 0.06;
  const { x0, x1, y0, y1 } = hole;
  g.add(box([x0, y0, z], [x0 + t, y1, z + 0.1], frame));
  g.add(box([x1 - t, y0, z], [x1, y1, z + 0.1], frame));
  g.add(box([x0, y1 - t, z], [x1, y1, z + 0.1], frame));
  g.add(box([x0, y0, z], [x1, y0 + t, z + 0.12], frame));
  if (!hole.door) {
    g.add(box([(x0 + x1) / 2 - t / 2, y0, z], [(x0 + x1) / 2 + t / 2, y1, z + 0.08], frame));
    g.add(box([x0, (y0 + y1) / 2 + 0.15, z], [x1, (y0 + y1) / 2 + 0.15 + t, z + 0.08], frame));
    g.add(box([x0, y0, z], [x1, y1, z + 0.02], pane, false));
  }
  return g;
}

/** The room's own surfaces, just inside its box: floor, ceiling, back and side walls. */
function lining(room: SceneRoom, surface: Surface, own: RoomRig["own"], ink: Material): Mesh[] {
  const [x0, y0, z0] = room.min;
  const [x1, y1] = [room.max[0], room.max[1]];
  const t = 0.02;
  const floor = own(standard(surface.floor, 0.75, 0, surface.floorTex));
  const wall = own(standard(surface.wall, 0.92, 0, surface.wallTex));
  const ceiling = own(standard(surface.ceiling, 0.95, 0, surface.ceilingTex));
  const parts = [box([x0, y0, z0], [x1, y0 + t, frontOf(room)], cut(floor, ink), false)];
  if (room.place === "cafe") {
    return parts;
  }
  if (room.place === "dach") {
    // Under the roof the slopes and the gable are the walls; they are built with the roof.
    return parts;
  }
  const hole = holeFor(room);
  // The back wall faces the viewer: its whole face is the room's wall, no section cut.
  parts.push(...wallWithHoles(x0, x1, y0, y1, z0, z0 + t, hole === null ? [] : [hole], wall));
  if (room.place === SPLASHBACK.place) {
    const tiles = own(standard(SPLASHBACK.color, 0.5, 0, "tiles"));
    const [from, to] = [y0 + SPLASHBACK.from, y0 + SPLASHBACK.to];
    const around = hole === null ? [] : [{ ...hole, y0: Math.max(hole.y0, from), y1: Math.min(hole.y1, to) }];
    parts.push(...wallWithHoles(x0 + t, x1 - t, from, to, z0 + t, z0 + t + 0.008, around, tiles));
  }
  parts.push(box([x0, y0, z0], [x0 + t, y1, 0], cut(wall, ink), false));
  parts.push(box([x1 - t, y0, z0], [x1, y1, 0], cut(wall, ink), false));
  parts.push(box([x0, y1 - t, z0], [x1, y1, 0], cut(ceiling, ink), false));
  return parts;
}

function rigFor(room: SceneRoom): RoomRig {
  const uniforms = roomUniforms(room.light);
  const cache = new Map<Material, Material>();
  const own = (material: Material) => {
    const known = cache.get(material);
    if (known !== undefined) {
      return known;
    }
    const mine = litByRoom(material.clone(), uniforms);
    cache.set(material, mine);
    return mine;
  };
  const hit = box(
    room.min,
    [room.max[0], room.max[1], frontOf(room)],
    new MeshStandardMaterial({ visible: false }),
    false,
  );
  hit.receiveShadow = false;
  hit.userData.place = room.place;
  const group = new Group();
  group.name = room.place;
  return { room, uniforms, group, glows: [], hit, own };
}

function gableShape(left: number, right: number, base: number, ridge: number): Shape {
  const s = new Shape();
  s.moveTo(left, base);
  s.lineTo(right, base);
  s.lineTo((left + right) / 2, ridge);
  s.closePath();
  return s;
}

/** One roof side as a tilted slab, with tile courses as instanced battens on top. */
function roofSide(from: Vector3, to: Vector3, depth: number, top: Material, under: Material, ink: Material): Group {
  const g = new Group();
  const length = from.distanceTo(to);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const thick = ROOF_THICK;
  const slab = new Mesh(new BoxGeometry(length, thick, depth), [top, top, top, under, ink, top]);
  slab.castShadow = true;
  slab.receiveShadow = true;
  const normal = new Vector3(-Math.sin(angle), Math.cos(angle), 0);
  slab.position
    .copy(from)
    .add(to)
    .multiplyScalar(0.5)
    .addScaledVector(normal, thick / 2);
  slab.rotation.z = angle;
  // Tile courses run along the eave: u across the roof (z), v down the slope (local x).
  worldUv(slab.geometry, 1);
  swapUv(slab.geometry);
  g.add(slab);
  const courses = Math.floor(length / 0.32);
  const battenGeometry = new BoxGeometry(0.05, 0.06, depth);
  worldUv(battenGeometry, 1);
  swapUv(battenGeometry);
  const batten = new InstancedMesh(battenGeometry, top, courses);
  const m = new Matrix4();
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle);
  for (let i = 0; i < courses; i++) {
    const p = from
      .clone()
      .lerp(to, (i + 0.5) / courses)
      .addScaledVector(normal, thick + 0.02);
    batten.setMatrixAt(i, m.compose(p, q, new Vector3(1, 1, 1)));
  }
  batten.castShadow = true;
  batten.receiveShadow = true;
  g.add(batten);
  return g;
}

function swapUv(geometry: BufferGeometry): void {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    uv.setXY(i, uv.getY(i), u);
  }
}

function tree(x: number, z: number, height: number): Group {
  const g = new Group();
  const trunk = new Mesh(new CylinderGeometry(0.08, 0.12, height * 0.45, 8), standard("#5a4334"));
  trunk.position.set(x, height * 0.22, z);
  const crown = new Mesh(new IcosahedronGeometry(height * 0.32, 1), standard("#4f6e47", 0.9));
  crown.position.set(x, height * 0.68, z);
  crown.scale.set(1, 1.25, 1);
  for (const part of [trunk, crown]) {
    part.castShadow = true;
    part.receiveShadow = true;
    g.add(part);
  }
  return g;
}

/** Parasol with a ring of warm bulbs; the bulbs glow with the café's verdict. */
function parasol(room: SceneRoom, rig: RoomRig): Group {
  const g = new Group();
  const [x, , z] = room.light;
  const pole = new Mesh(new CylinderGeometry(0.03, 0.03, 2.3, 8), standard("#3b4644", 0.5, 0.6));
  pole.position.set(x, 1.15, z);
  g.userData.piece = { place: room.place, name: "parasol" };
  const canopy = new Mesh(new ConeGeometry(1.15, 0.45, 12, 1, true), standard("#c8543f", 0.85));
  (canopy.material as MeshStandardMaterial).side = DoubleSide;
  canopy.position.set(x, 2.42, z);
  const bulb = new MeshStandardMaterial({ color: "#ffe6b0", emissive: new Color("#ffc98a"), emissiveIntensity: 0 });
  rig.glows.push(bulb);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const b = new Mesh(new SphereGeometry(0.035, 8, 6), bulb);
    b.position.set(x + Math.cos(a) * 1.0, 2.22, z + Math.sin(a) * 1.0);
    g.add(b);
  }
  for (const part of [pole, canopy]) {
    part.castShadow = true;
    g.add(part);
  }
  return g;
}

export function buildHouse(layout: SceneLayout): Building {
  const root = new Group();
  const rigs = new Map<string, RoomRig>();
  const ink = standard(INK, 0.9);
  const plaster = standard(PLASTER, 0.9, 0, "plaster");
  const stone = standard(SANDSTONE, 0.85, 0, "sandstone");
  const tile = standard(TILE, 0.8, 0, "rooftile");
  const frame = standard(FRAME, 0.6);
  const { width: w, depth: d, slab } = layout;
  const back = -d;
  const wallT = 0.3;

  for (const room of layout.rooms) {
    const rig = rigFor(room);
    rigs.set(room.place, rig);
    const surface = SURFACES[room.place] ?? (SURFACES.terrasse as Surface);
    rig.group.add(...lining(room, surface, rig.own, ink));
    const hole = holeFor(room);
    if (hole !== null) {
      const pane = new MeshStandardMaterial({
        color: new Color("#22314a"),
        roughness: 0.15,
        emissive: new Color("#ffc98a"),
        emissiveIntensity: 0,
      });
      rig.glows.push(pane);
      rig.group.add(windowIn(hole, back + 0.02, pane, frame));
    }
    if (room.place === "cafe") {
      rig.group.add(parasol(room, rig));
    }
    rig.group.add(rig.hit);
    root.add(rig.group);
  }

  // Structure: storey slabs, outer walls, partitions and the back wall with its openings.
  const levels = [...new Set(layout.rooms.filter((r) => r.place !== "cafe").map((r) => r.min[1]))].sort(
    (a, b) => a - b,
  );
  const bottom = (levels[0] ?? 0) - slab;
  const attic = levels[levels.length - 1] ?? 0;
  // Slabs run between the outer walls: ends flush with the walls' outer faces would z-fight with them.
  // Top and underside in ink too: they show only in the strips between the rooms and the outer
  // walls, where bare plaster, lit by no room, read as a pale sliver beside a dark room.
  for (const y of levels) {
    root.add(box([0, y - slab, back], [w, y, 0], [plaster, plaster, ink, ink, ink, plaster]));
  }
  root.add(box([-wallT, bottom, back], [0, attic, 0], cut(stone, ink)));
  root.add(box([w, bottom, back], [w + wallT, attic, 0], cut(stone, ink)));
  for (const y of levels) {
    const storeyRooms = layout.rooms.filter((r) => r.min[1] === y && r.place !== "cafe");
    const top = Math.max(...storeyRooms.map((r) => r.max[1]));
    const holes = storeyRooms.flatMap((r) => {
      const h = holeFor(r);
      return h === null ? [] : [h];
    });
    if (y !== attic) {
      // Under the roof the gable is the back wall.
      root.add(...wallWithHoles(-wallT, w + wallT, y, top + slab, back - 0.02, back + 0.25, holes, cut(stone, ink)));
    }
    const sorted = [...storeyRooms].sort((a, b) => a.min[0] - b.min[0]);
    for (let i = 1; i < sorted.length; i++) {
      const left = sorted[i - 1] as SceneRoom;
      const right = sorted[i] as SceneRoom;
      root.add(box([left.max[0], y, back], [right.min[0], top, 0], cut(plaster, ink)));
    }
    for (const r of storeyRooms) {
      const hole = holeFor(r);
      if (hole?.door === true && r.place === "flur") {
        const leaf = box(
          [hole.x0 + 0.04, hole.y0, back + 0.02],
          [hole.x1 - 0.04, hole.y1 - 0.04, back + 0.08],
          standard("#6b4a33", 0.7),
        );
        root.add(leaf);
      }
    }
  }

  // Gable roof: back gable wall, two tiled slopes; the attic's lining is the underside.
  const pitch = (layout.roofPitchDeg * Math.PI) / 180;
  const ridge = attic + (w / 2 + wallT) * Math.tan(pitch);
  const gable = new Mesh(
    new ExtrudeGeometry(gableShape(-wallT, w + wallT, attic, ridge), { depth: 0.25, bevelEnabled: false }),
    stone,
  );
  gable.position.z = back - 0.02;
  worldUv(gable.geometry, 1, [0, 0, gable.position.z]);
  gable.castShadow = true;
  gable.receiveShadow = true;
  root.add(gable);
  const dach = rigs.get("dach");
  const under =
    dach === undefined ? plaster : dach.own(standard(SURFACES.dach?.ceiling ?? PLASTER, 0.95, 0, "plaster"));
  const inner = dach === undefined ? plaster : dach.own(standard(SURFACES.dach?.wall ?? PLASTER, 0.92, 0, "plaster"));
  const innerGable = new Mesh(
    new ExtrudeGeometry(gableShape(0.25, w - 0.25, attic, ridge - 0.3), { depth: 0.02, bevelEnabled: false }),
    inner,
  );
  innerGable.position.z = back + 0.25;
  worldUv(innerGable.geometry, 1, [0, 0, innerGable.position.z]);
  innerGable.receiveShadow = true;
  (dach?.group ?? root).add(innerGable);
  const extent = roofExtent(layout);
  const eaveY = roofSurface(layout, ridge, extent.x0).inner;
  const top = new Vector3(w / 2, ridge, 0);
  const leftSide = roofSide(new Vector3(extent.x0, eaveY, 0), top, extent.z1 - extent.z0, tile, under, ink);
  const rightSide = roofSide(top, new Vector3(extent.x1, eaveY, 0), extent.z1 - extent.z0, tile, under, ink);
  for (const side of [leftSide, rightSide]) {
    side.position.z = (extent.z0 + extent.z1) / 2;
    root.add(side);
  }
  root.add(box([w / 2 - 0.12, ridge + 0.1, back - 0.3], [w / 2 + 0.12, ridge + 0.32, 0.3], cut(tile, ink)));
  // A chimney, because an Altbau has one.
  root.add(chimney(layout, ridge, stone, ink));
  if (dach !== undefined) {
    dach.group.add(roofFrame(layout, ridge, dach, ink));
  }

  // Ground: earth around the cellar, grass on the left, pavement and café on the right.
  // The street (street.ts) hides this once it has loaded; without it, the house stands here.
  const ground = new Group();
  ground.name = "ground";
  const earth = standard(EARTH, 0.95);
  const grass = standard(GRASS, 0.95);
  const pavement = standard(PAVEMENT, 0.9, 0, "cobbles");
  const deep = bottom - 3.5;
  const cafe = layout.rooms.find((r) => r.place === "cafe");
  // The pavement reaches under the café, which stands before the facades.
  const front = cafe === undefined ? 0 : frontOf(cafe) + 0.3;
  ground.add(box([-4.5, deep, back - 1.5], [14.5, bottom, 0], cut(earth, ink)));
  ground.add(box([-4.5, bottom, back - 1.5], [-wallT, -0.08, 0], [earth, earth, grass, earth, ink, earth]));
  ground.add(box([w + wallT, deep, back - 1.5], [14.5, 0, front], [earth, ink, pavement, earth, ink, earth]));
  ground.add(tree(-2.4, -3.6, 4.2), tree(-1.2, -1.6, 2.6));
  root.add(ground);

  return { root, rigs, ridge, ground };
}

/** How deep the rafters are, measured square to the slope. */
export const RAFTER_DEPTH = 0.2;

/** Thickness of a roof slope, measured square to it. */
export const ROOF_THICK = 0.24;

/** The roof's footprint: eave to eave in x, back overhang to front overhang in z. */
export function roofExtent(layout: SceneLayout): { x0: number; x1: number; z0: number; z1: number } {
  const wall = 0.3;
  const overhang = 0.55;
  return { x0: -wall - overhang, x1: layout.width + wall + overhang, z0: -layout.depth - 0.3, z1: 0.3 };
}

/** Heights of the roof's underside and its top face at x (either slope). */
export function roofSurface(layout: SceneLayout, ridge: number, x: number): { inner: number; outer: number } {
  const pitch = (layout.roofPitchDeg * Math.PI) / 180;
  const inner = ridge - Math.abs(x - layout.width / 2) * Math.tan(pitch);
  return { inner, outer: inner + ROOF_THICK / Math.cos(pitch) };
}

/**
 * The right slope as a frame: `top` is the underside's line at the ridge, `down` runs down
 * the slope, `normal` points out of the roof, `angle` is its rotation about z.
 */
export function rightSlope(layout: SceneLayout, ridge: number) {
  const pitch = (layout.roofPitchDeg * Math.PI) / 180;
  return {
    top: new Vector3(layout.width / 2, ridge, 0),
    down: new Vector3(Math.cos(pitch), -Math.sin(pitch), 0),
    normal: new Vector3(Math.sin(pitch), Math.cos(pitch), 0),
    angle: -pitch,
  };
}

/** Sandstone chimney rising out of the left slope: its foot follows the slope inside the slab. */
function chimney(layout: SceneLayout, ridge: number, stone: Material, ink: Material): Group {
  const g = new Group();
  const [x0, x1, z0, z1] = [1.6, 2.2, -3.2, -2.6];
  const top = ridge + 0.6;
  const foot = (x: number) => roofSurface(layout, ridge, x).inner + 0.06;
  const shape = new Shape();
  shape.moveTo(x0, foot(x0));
  shape.lineTo(x1, foot(x1));
  shape.lineTo(x1, top);
  shape.lineTo(x0, top);
  shape.closePath();
  const body = new Mesh(new ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false }), stone);
  body.position.z = z0;
  worldUv(body.geometry, 1, [0, 0, z0]);
  const cap = box(
    [x0 - 0.07, top, z0 - 0.07],
    [x1 + 0.07, top + 0.08, z1 + 0.07],
    [stone, stone, ink, stone, stone, stone],
  );
  const flue = box([x0 + 0.18, top + 0.08, z0 + 0.18], [x1 - 0.18, top + 0.2, z1 - 0.18], ink);
  for (const part of [body, cap, flue]) {
    part.castShadow = true;
    part.receiveShadow = true;
    g.add(part);
  }
  g.userData.piece = { place: "dach", name: "chimney" };
  return g;
}

/**
 * The attic's timber: on each side a low knee wall carrying a wall plate along the eave,
 * and three trusses (a rafter pair with a collar tie) from the cut face back, each rafter
 * landing on its plate and meeting its partner at the ridge.
 */
function roofFrame(layout: SceneLayout, ridge: number, dach: RoomRig, ink: Material): Group {
  const g = new Group();
  const wood = dach.own(standard("#8a5f40", 0.8, 0, "oak"));
  const wall = dach.own(standard(SURFACES.dach?.wall ?? PLASTER, 0.92, 0, "plaster"));
  const pitch = (layout.roofPitchDeg * Math.PI) / 180;
  const deep = RAFTER_DEPTH;
  const wide = 0.12;
  const plateWidth = 0.25;
  const plateHeight = 0.14;
  const floor = dach.room.min[1];
  const [back, mid] = [dach.room.min[2], layout.width / 2];
  for (const [from, sign] of [
    [dach.room.min[0], 1],
    [dach.room.max[0], -1],
  ] as const) {
    // The height of the rafter's lowest corner, where it sits on the plate.
    const footY = roofSurface(layout, ridge, from).inner - Math.cos(pitch) * deep;
    const [px0, px1] = sign > 0 ? [from, from + plateWidth] : [from - plateWidth, from];
    const kneewall = new Group();
    // The wall a little thinner than the plate it carries, set back on the room side.
    const [wx0, wx1] = sign > 0 ? [px0, px1 - 0.05] : [px0 + 0.05, px1];
    kneewall.add(box([wx0, floor, back], [wx1, footY - plateHeight, 0], cut(wall, ink)));
    kneewall.add(box([px0, footY - plateHeight, back], [px1, footY, 0], cut(wood, ink)));
    kneewall.userData.piece = { place: dach.room.place, name: "kneewall" };
    g.add(kneewall);
  }
  const collarY = ridge - 1.45;
  for (const z of [-0.1, -2.1, back + 0.2]) {
    const truss = new Group();
    for (const [from, sign] of [
      [dach.room.min[0], 1],
      [dach.room.max[0], -1],
    ] as const) {
      const length = Math.abs(mid - from) / Math.cos(pitch);
      const rafterGeometry = new BoxGeometry(length, deep, wide);
      worldUv(rafterGeometry, 1);
      const rafter = new Mesh(rafterGeometry, wood);
      const inner = roofSurface(layout, ridge, (from + mid) / 2).inner;
      // Hung under the underside: its centre half a depth below, square to the slope.
      rafter.position.set(
        (from + mid) / 2 + sign * Math.sin(pitch) * (deep / 2),
        inner - Math.cos(pitch) * (deep / 2),
        z,
      );
      rafter.rotation.z = sign * pitch;
      truss.add(rafter);
    }
    const half = (ridge - collarY) / Math.tan(pitch) - deep * 0.6;
    truss.add(box([mid - half, collarY - 0.16, z - wide / 2], [mid + half, collarY, z + wide / 2], wood));
    truss.userData.piece = { place: dach.room.place, name: "truss" };
    g.add(truss);
  }
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return g;
}

export const roomCentre = (room: SceneRoom): Vector3 =>
  new Vector3((room.min[0] + room.max[0]) / 2, (room.min[1] + room.max[1]) / 2, room.min[2] / 2);
