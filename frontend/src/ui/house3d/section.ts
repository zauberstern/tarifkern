/**
 * The ground below the street, drawn as one architect's section: every cut face square, the
 * strata as even bands at the same heights on every face with thin ink lines between them, and
 * one bottom depth with a crisp edge.
 *
 * In front of the house the street is cut away in one rectangular notch, as wide as the house's
 * section cut: its floor at the cellar's underside out to the front face, a single plane across
 * the notch below that floor. Beyond the front face, toward the viewer, the cut runs on down to
 * the section's bottom, so every camera looks into the drawing and never under it.
 *
 * Under the street lies its drain: the house connection runs from the cellar's floor drain along
 * the notch floor, half bedded in the gravel, with the backflow valve (Rückstauklappe) just
 * outside the cellar wall, and drops into the sewer (Mischwasserkanal); the sewer and, beside it,
 * the water main show as circles in the front face. Pipes in calm colours, outlined in the
 * house's section ink.
 */
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
} from "three";
import { Batch, piece, standard, type V3 } from "./batch";
import { INK, WALL } from "./building";
import type { Quality } from "./quality";
import { BACK, NEAR, SIDE } from "./river";
import { dressHouse, type HouseTextures } from "./textures";
import type { DrainPath, SceneLayout } from "./types";

/**
 * The strata, top down: the street's paving and the sand bed it lies in, then four even bands of
 * a metre each: topsoil, the Main's loam, its gravel (from the cellar's underside, so the house
 * connection lies bedded in it) and the gravel under groundwater.
 */
export const STRATA = [
  { name: "paving", top: 0 },
  { name: "sand bed", top: -0.2 },
  { name: "topsoil", top: -0.5 },
  { name: "loam", top: -1.5 },
  { name: "gravel", top: -2.5 },
  { name: "groundwater", top: -3.5 },
] as const satisfies readonly { name: string; top: number }[];
/** Where the section stops: one depth everywhere, a band below the sewer. */
export const SECTION_BOTTOM = -4.5;

/**
 * The flat colours of the strata in section, as the front faces show them: unlit, so a band reads
 * the same on every face of its kind. The side faces of the notch take them a step darker (in
 * shade, so they recede), and the floors a step lighter (lit from above, so they read as floors).
 */
const STRATUM_COLOUR: Record<(typeof STRATA)[number]["name"], string> = {
  paving: "#3d3a37",
  "sand bed": "#5c5141",
  topsoil: "#2e251e",
  loam: "#503c2b",
  gravel: "#46423d",
  groundwater: "#2d363d",
};

/** The side faces of the notch, and the floors, against the front faces. */
const SHADE = 0.72;
const FLOOR_LIGHT = 1.28;
/**
 * The front face of the notch, this far in front of the facades: close, so the whole sewer stays
 * in the resting frame, with room before it for the valve.
 */
const FRONT = 0.6;
/**
 * Where the cut ends toward the viewer: across the whole street and on, until every fly-in
 * looks into it over the street's edge rather than under it. Past it the street runs whole, so
 * no camera sees the cut's floor, only its front face.
 */
const END = 22;
/** Ink lines: their width, and how far they stand proud of the face they are drawn on. */
const LINE = 0.03;
const PROUD = 0.006;
/** The pipes, as radii: the sewer (inside, wall), the water main (inside, wall), the house connection. */
const SEWER = { inner: 0.2, outer: 0.25, depth: 0.33 } as const;
const MAIN = { inner: 0.06, outer: 0.08, aside: 1.1, depth: 0.27 } as const;
const CONNECTION = 0.075;
/** The ink rim around a pipe's cut, and the outline around a pipe lying in the notch. */
const RIM = 0.03;
const HULL = 0.014;
/** The backflow valve's housing: half its width and height, and its run along the connection. */
const VALVE = { half: 0.12, from: 0.1, to: 0.34 } as const;

const flat = (color: string, name: string) => {
  const material = new MeshBasicMaterial({ color: new Color(color) });
  material.name = name;
  return material;
};

/** Calls `add` once per stratum that the span y0..y1 crosses, with that stratum's index. */
function layers(y0: number, y1: number, add: (from: number, to: number, i: number) => void) {
  for (const [i, { top }] of STRATA.entries()) {
    const bottom = STRATA[i + 1]?.top ?? SECTION_BOTTOM;
    const [from, to] = [Math.max(y0, bottom), Math.min(y1, top)];
    if (to > from) {
      add(from, to, i);
    }
  }
}

/** A flat ring (or disc, with `inner` 0) in a z-plane, centred on (x, y). */
function disc(name: string, x: number, y: number, z: number, inner: number, outer: number, m: Material, n: number) {
  // Built here rather than with three's ring and circle, which the street would otherwise add to
  // the 3D chunk's copy of three.
  const position: number[] = [];
  for (let k = 0; k < n; k++) {
    const [a, b] = [(2 * Math.PI * k) / n, (2 * Math.PI * (k + 1)) / n];
    const at = (r: number, t: number) => [x + r * Math.cos(t), y + r * Math.sin(t), z];
    if (inner > 0) {
      position.push(
        ...at(inner, a),
        ...at(outer, a),
        ...at(outer, b),
        ...at(inner, a),
        ...at(outer, b),
        ...at(inner, b),
      );
    } else {
      position.push(x, y, z, ...at(outer, a), ...at(outer, b));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, m);
  mesh.name = name;
  return mesh;
}

/** The section's ground, its ink, and the drain under the street. */
export function buildSection(
  layout: SceneLayout,
  textures: HouseTextures,
  quality: Quality,
): { group: Group; drain: DrainPath } {
  const { width: w, depth, slab, street } = layout;
  const { pavement: P, kerb: K, road: R, drop } = street;
  const [cutL, cutR] = street.cut;
  const living = layout.rooms.filter((r) => r.min[2] < 0);
  const lowest = Math.min(...living.map((r) => r.min[1]));
  /** The cellar's underside: the notch's floor. */
  const floor = lowest - slab;
  const cellar = living.find((r) => r.min[1] === lowest) ?? living[0];
  const [hx0, hx1] = [-WALL, w + WALL];
  const behind = -depth - 0.02;
  const bottom = SECTION_BOTTOM;

  const ink = flat(INK, "section-ink");
  const tone = (k: number) =>
    STRATA.map(({ name }) => flat(`#${new Color(STRATUM_COLOUR[name]).multiplyScalar(k).getHexString()}`, name));
  const [strata, shaded, lit] = [tone(1), tone(SHADE), tone(FLOOR_LIGHT)];
  const yard = standard("#3f4b38", 0.95);
  yard.name = "yard";
  const cobbles = standard("#8a8378", 0.9, 0, "cobbles");
  cobbles.name = "cobbles";
  const kerb = standard("#8f8a82", 0.85, 0, "concrete");
  kerb.name = "kerb";
  const asphalt = standard("#4b4a4b", 0.95, 0, "concrete");
  asphalt.name = "road";
  // The cut's floor past the front face: the groundwater band's tone, lit from above like the
  // notch floor, so it reads as the drawing's base, not a hole.
  const base = flat(
    `#${new Color(STRATUM_COLOUR.groundwater).multiplyScalar(FLOOR_LIGHT).getHexString()}`,
    "section-base",
  );

  const earth = new Batch();
  const pavement = new Batch();
  const road = new Batch();
  /**
   * A box of one stratum: its faces toward the viewer in the stratum's colour, its sides (the
   * notch's side faces) in shade, and its top lit (the stratum's own, or `top`).
   */
  const band = (b: Batch, min: V3, max: V3, i: number, top?: Material, inShade = false) => {
    const side = shaded[i] as Material;
    const face = inShade ? side : (strata[i] as Material);
    b.box(min, max, [side, side, top ?? (lit[i] as Material), face, face, face]);
  };
  const fill = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    y0: number,
    y1: number,
    surface = yard,
    inShade = false,
  ) => {
    if (x1 > x0 && z1 > z0) {
      layers(y0, y1, (from, to, i) =>
        band(earth, [x0, from, z0], [x1, to, z1], i, to === 0 ? surface : undefined, inShade),
      );
    }
  };
  // The yards behind the facades, beside and behind the house, down to the cellar's underside; the
  // passages between the house and its neighbours paved like the pavement they open off, their
  // faces in the cut in shade, so they recede with the notch's side faces rather than step out.
  const [lx, rx] = [Math.min(street.left.x1, hx0), Math.max(street.right.x0, hx1)];
  fill(-SIDE, lx, BACK, 0, floor, 0);
  fill(lx, hx0, BACK, 0, floor, 0, cobbles, true);
  fill(hx1, rx, BACK, 0, floor, 0, cobbles, true);
  fill(rx, SIDE, BACK, 0, floor, 0);
  fill(hx0, hx1, BACK, behind, floor, 0);
  // Below it, whole earth: under the house and the notch out to the front face, and on either side.
  fill(cutL, cutR, BACK, FRONT, bottom, floor);
  fill(-SIDE, cutL, BACK, NEAR, bottom, floor);
  fill(cutR, SIDE, BACK, NEAR, bottom, floor);
  fill(cutL, cutR, END, NEAR, bottom, floor);
  // Under the street on either side of the notch: earth, the sand bed, and the paving.
  const sand = STRATA[1].top;
  const zRoad = P + K;
  const zFarKerb = P + K + R;
  const zFar = zFarKerb + K;
  for (const [x0, x1, from] of [
    [-SIDE, cutL, 0],
    [cutR, SIDE, 0],
    [cutL, cutR, END],
  ] as const) {
    fill(x0, x1, from, NEAR, floor, STRATA[2].top);
    band(earth, [x0, STRATA[2].top, from], [x1, sand, NEAR], 1);
    for (const [z0, z1, top, b, surface] of [
      [0, P, 0, pavement, cobbles],
      [P, zRoad, 0, pavement, kerb],
      [zRoad, zFarKerb, -drop, road, asphalt],
      [zFarKerb, zFar, 0, pavement, kerb],
      [zFar, NEAR, 0, pavement, cobbles],
    ] as const) {
      if (Math.min(z1, NEAR) > Math.max(z0, from)) {
        band(b, [x0, sand, Math.max(z0, from)], [x1, top, z1], 0, surface);
      }
    }
  }
  // Beyond the front face the cut runs on to the section's bottom: a dark base, the drawing's edge.
  const floorPlate = new PlaneGeometry(cutR - cutL, END - FRONT);
  floorPlate.rotateX(-Math.PI / 2);
  floorPlate.translate((cutL + cutR) / 2, bottom, (FRONT + END) / 2);
  earth.add(floorPlate, base);

  // Ink: a thin line along every band's top on every face, and along the section's edges.
  const lines = new Batch();
  const tops = STRATA.slice(1).map((s) => s.top);
  type Edge = "above" | "below" | "on";
  /** A line's heights at y: just below it, just above it, or centred on it. */
  const heights = (y: number, edge: Edge): [number, number] =>
    edge === "below" ? [y - LINE, y] : edge === "above" ? [y, y + LINE] : [y - LINE / 2, y + LINE / 2];
  /** The x span of a line standing proud of the face x = at, facing `dir`. */
  const proudOf = (at: number, dir: 1 | -1): [number, number] => (dir > 0 ? [at, at + PROUD] : [at - PROUD, at]);
  /** A line at height y on the face z = at (facing +z), from x0 to x1. */
  const acrossZ = (at: number, x0: number, x1: number, y: number, edge: Edge) => {
    const [y0, y1] = heights(y, edge);
    lines.box([x0, y0, at], [x1, Math.min(y1, -0.002), at + PROUD], ink);
  };
  /** A line at height y on the face x = at, facing `dir`, from z0 to z1. */
  const alongX = (at: number, dir: 1 | -1, z0: number, z1: number, y: number, edge: Edge) => {
    const [y0, y1] = heights(y, edge);
    const [x0, x1] = proudOf(at, dir);
    lines.box([x0, y0, z0], [x1, Math.min(y1, -0.002), z1], ink);
  };
  // The front face, across the notch.
  acrossZ(FRONT, cutL, cutR, floor, "below");
  for (const y of tops.filter((t) => t < floor)) {
    acrossZ(FRONT, cutL, cutR, y, "on");
  }
  acrossZ(FRONT, cutL, cutR, bottom, "above");
  // The notch's two side faces, square to the street, out past the camera.
  for (const [at, dir] of [
    [cutL, 1],
    [cutR, -1],
  ] as const) {
    alongX(at, dir, 0, zRoad, 0, "below");
    alongX(at, dir, zRoad, zFarKerb, -drop, "below");
    alongX(at, dir, zFarKerb, END, 0, "below");
    for (const z of [zRoad, zFarKerb]) {
      const [x0, x1] = proudOf(at, dir);
      lines.box([x0, -drop, z - LINE / 2], [x1, -0.002, z + LINE / 2], ink);
    }
    for (const y of tops.filter((t) => t > floor)) {
      alongX(at, dir, 0, END, y, "on");
    }
    alongX(at, dir, 0, END, floor, "on");
    for (const y of tops.filter((t) => t < floor)) {
      alongX(at, dir, FRONT, END, y, "on");
    }
    alongX(at, dir, FRONT, END, bottom, "above");
    // The corner where the side face meets the front face.
    const [x0, x1] = proudOf(at, dir);
    lines.box([x0, bottom, FRONT], [x1, floor, FRONT + LINE], ink);
    const [f0, f1] = dir > 0 ? [at, at + LINE] : [at - LINE, at];
    lines.box([f0, bottom, FRONT], [f1, floor, FRONT + PROUD], ink);
  }
  // The faces beside the house, in the gaps to the neighbours, above the notch floor.
  for (const [x0, x1] of [
    [cutL, hx0],
    [hx1, cutR],
  ] as const) {
    if (x1 - x0 > LINE) {
      for (const y of tops.filter((t) => t > floor)) {
        acrossZ(0, x0, x1, y, "on");
      }
      acrossZ(0, x0, x1, floor, "above");
      acrossZ(0, x0, x1, 0, "below");
      const corner = x0 === cutL ? x0 : x1 - LINE;
      lines.box([corner, floor, 0], [corner + LINE, -0.002, PROUD], ink);
    }
  }

  const strataOf = new Map<Material, string>(
    [strata, shaded, lit].flatMap((set) => set.map((m, i) => [m, STRATA[i]?.name as string] as const)),
  );
  const tag = (meshes: Mesh[]) => {
    for (const mesh of meshes) {
      const name = strataOf.get(mesh.material as Material);
      if (name !== undefined) {
        mesh.userData.stratum = name;
      }
    }
    return meshes;
  };
  const ground = piece("ground", ...tag(earth.meshes()), ...lines.meshes());
  const group = new Group();
  group.name = "section";
  group.add(ground, piece("pavement", ...tag(pavement.meshes())), piece("road", ...tag(road.meshes())));

  // The drain: from the cellar's floor drain, a little in from its front and right, to the sewer.
  const x = (cellar?.max[0] ?? w) - 1.55;
  const zDrain = (cellar?.max[2] ?? 0) - 0.8;
  const sewerY = floor - SEWER.depth;
  const segments = quality === "low" ? 24 : 48;
  const pipes = piece("drain");
  const concrete = flat("#5e5952", "sewer-wall");
  // The bores: a deep slate, a shade darker toward the rim, never black.
  const hollow = flat("#2c3338", "pipe-inside");
  const rimShade = flat("#22282c", "pipe-inside-shade");
  const blue = flat("#3d5a73", "water-main-wall");
  // Unlit like the section, so the cellar's lamp does not turn the stoneware copper.
  const stoneware = flat("#5a3d2b", "stoneware");
  const stonewareCut = flat("#5e3d2a", "stoneware-cut");
  const iron = flat("#3f4447", "valve");
  const hullInk = new MeshBasicMaterial({ color: new Color(INK), side: BackSide });
  hullInk.name = "pipe-ink";
  const zFace = FRONT + PROUD + 0.002;
  // The sewer and the water main, cut by the front face.
  pipes.add(
    disc("sewer", x, sewerY, zFace, 0, SEWER.inner * 0.8, hollow, segments),
    disc("sewer", x, sewerY, zFace, SEWER.inner * 0.8, SEWER.inner, rimShade, segments),
    disc("sewer", x, sewerY, zFace, SEWER.inner, SEWER.outer, concrete, segments),
    disc("sewer", x, sewerY, zFace, SEWER.outer, SEWER.outer + RIM, ink, segments),
  );
  const mainY = floor - MAIN.depth;
  pipes.add(
    disc("water-main", x - MAIN.aside, mainY, zFace, 0, MAIN.inner * 0.8, hollow, segments),
    disc("water-main", x - MAIN.aside, mainY, zFace, MAIN.inner * 0.8, MAIN.inner, rimShade, segments),
    disc("water-main", x - MAIN.aside, mainY, zFace, MAIN.inner, MAIN.outer, blue, segments),
    disc("water-main", x - MAIN.aside, mainY, zFace, MAIN.outer, MAIN.outer + RIM * 0.7, ink, segments),
  );
  // The connection's drop into the sewer, cut lengthwise by the front face.
  const drops = new Batch();
  const crown = sewerY + SEWER.outer;
  drops.box([x - CONNECTION, crown, zFace], [x + CONNECTION, floor, zFace + 0.001], stonewareCut);
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? x - CONNECTION - RIM / 2 : x + CONNECTION - RIM / 2;
    drops.box([x0, crown, zFace], [x0 + RIM, floor, zFace + 0.0015], ink);
  }
  for (const mesh of drops.meshes()) {
    mesh.name = "sewer-drop";
    pipes.add(mesh);
  }
  // The connection along the notch floor, half bedded in the gravel, outlined in ink.
  const run = FRONT - 0.02;
  for (const [radius, material, name] of [
    [CONNECTION, stoneware, "house-connection"],
    [CONNECTION + HULL, hullInk, "house-connection-ink"],
  ] as const) {
    const geometry = new CylinderGeometry(radius, radius, run, segments / 2, 1, false);
    geometry.rotateX(Math.PI / 2);
    geometry.translate(x, floor, 0.02 + run / 2);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.userData.round = true;
    mesh.castShadow = name === "house-connection";
    pipes.add(mesh);
  }
  // The backflow valve on it, just outside the cellar wall: an iron housing outlined in ink.
  const valveAt = new Vector3(x, floor, (VALVE.from + VALVE.to) / 2);
  for (const [grow, material, name] of [
    [0, iron, "backflow-valve"],
    [HULL, hullInk, "backflow-valve-ink"],
  ] as const) {
    const h = VALVE.half + grow;
    const geometry = new BoxGeometry(2 * h, 2 * h, VALVE.to - VALVE.from + 2 * grow);
    geometry.translate(valveAt.x, valveAt.y, valveAt.z);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    pipes.add(mesh);
  }
  group.add(pipes);
  dressHouse(group, textures, quality);

  const drain: DrainPath = {
    valve: valveAt,
    points: [
      new Vector3(x, lowest, zDrain),
      new Vector3(x, floor, zDrain),
      new Vector3(x, floor, 0),
      new Vector3(x, floor, FRONT),
      new Vector3(x, sewerY, FRONT),
    ],
    cut: {
      z: zFace,
      sewer: new Vector3(x, sewerY, zFace),
      bore: SEWER.inner,
      // Inside the drop's ink lines, which straddle its stoneware edges.
      half: CONNECTION - RIM / 2,
      drop: [crown, floor],
    },
  };
  return { group, drain };
}
