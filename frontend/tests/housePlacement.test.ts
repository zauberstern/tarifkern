/**
 * Everything in its place: the house is built headless (geometry and materials, no
 * renderer), furnished from the packed models and given its hazards, then measured.
 * Checked at rest (all insured) and with every danger showing (nothing insured).
 */
import { readFileSync } from "node:fs";
import {
  Box3,
  Color,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
} from "three";
import { OBB } from "three/addons/math/OBB.js";
import { describe, expect, it } from "vitest";
import { ALTBAU, type Room } from "../src/kernel/houseLayout";
import { buildHouse, RAFTER_DEPTH, roofExtent, roofSurface, INK as SECTION_INK } from "../src/ui/house3d/building";
import { fitCamera, framing, orbit, VIEW } from "../src/ui/house3d/fit";
import { furnish, furnitureFrom } from "../src/ui/house3d/furnish";
import { actorFor } from "../src/ui/house3d/vignettes";

const TOUCH = 0.02;
const file = readFileSync(new URL("../public/house/furniture.glb", import.meta.url));
const models = furnitureFrom(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

type Piece = { place: string; name: string; object: Object3D };

function built(danger: boolean) {
  const building = buildHouse(ALTBAU);
  for (const rig of building.rigs.values()) {
    const placed = furnish(rig, models);
    actorFor(rig, { layout: ALTBAU, ridge: building.ridge, placed }).show(danger);
  }
  building.root.updateMatrixWorld(true);
  const pieces: Piece[] = [];
  building.root.traverse((object) => {
    const piece = object.userData.piece as { place: string; name: string } | undefined;
    if (piece !== undefined) {
      pieces.push({ ...piece, object });
    }
  });
  return { building, pieces };
}

const shown = (object: Object3D): boolean => object.visible && (object.parent === null || shown(object.parent));

/** The visible meshes of a piece, each with its precise world box. */
function boxes(piece: Piece): Box3[] {
  const out: Box3[] = [];
  piece.object.traverse((o) => {
    if ((o as Mesh).isMesh && shown(o)) {
      out.push(new Box3().expandByObject(o, true));
    }
  });
  return out.filter((b) => !b.isEmpty());
}

/** World positions of every vertex of a piece's visible meshes. */
function vertices(piece: Piece): Vector3[] {
  const out: Vector3[] = [];
  piece.object.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !shown(mesh)) {
      return;
    }
    const position = mesh.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      out.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    }
  });
  return out;
}

/**
 * The visible meshes of a piece as oriented boxes, each shrunk by half the touch tolerance
 * on every side: two of them meet only if the things overlap by more than TOUCH. Oriented,
 * so a sloping rafter is judged by its own shape, not by the box around its diagonal.
 */
function solids(piece: Piece): OBB[] {
  const out: OBB[] = [];
  piece.object.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !shown(mesh)) {
      return;
    }
    mesh.geometry.computeBoundingBox();
    const obb = new OBB().fromBox3(mesh.geometry.boundingBox as Box3).applyMatrix4(mesh.matrixWorld);
    obb.halfSize.subScalar(TOUCH / 2 + 0.001).max(new Vector3());
    out.push(obb);
  });
  return out;
}

const roomOf = (place: string) => ALTBAU.rooms.find((r) => r.place === place) as Room;
const nestedIn = (room: Room, a: string, b: string) =>
  (room.nested ?? []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
/** Water fills around what stands in it: the flood may hold the cellar's things. */
const FLUID = new Set(["flood"]);
/** Judged against the roof, not the room box. */
const ON_ROOF = (name: string) => name === "chimney" || name.startsWith("tile-");
/** The roof's own timbers: under the roof's underside, everything else under the timbers. */
const STRUCTURE = new Set(["truss", "kneewall"]);
const pitch = (ALTBAU.roofPitchDeg * Math.PI) / 180;

function clashes(pieces: Piece[]): string[] {
  const found: string[] = [];
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      const a = pieces[i] as Piece;
      const b = pieces[j] as Piece;
      if (a.place !== b.place || FLUID.has(a.name) || FLUID.has(b.name) || nestedIn(roomOf(a.place), a.name, b.name)) {
        continue;
      }
      const hit = solids(a).some((x) => solids(b).some((y) => x.intersectsOBB(y)));
      if (hit) {
        found.push(`${a.place}: ${a.name} ∩ ${b.name}`);
      }
    }
  }
  return found;
}

function strays(pieces: Piece[], ridge: number): string[] {
  const found: string[] = [];
  for (const piece of pieces) {
    if (ON_ROOF(piece.name)) {
      continue;
    }
    const room = roomOf(piece.place);
    const min = new Vector3(...room.min).subScalar(TOUCH);
    // The roof's timbers, like the walls, run to the section cut at z = 0.
    const front = STRUCTURE.has(piece.name) ? 0 : room.max[2];
    const max = new Vector3(room.max[0], room.max[1], front).addScalar(TOUCH);
    const out = vertices(piece).some((v) => {
      if (v.x < min.x || v.x > max.x || v.z < min.z || v.z > max.z || v.y < min.y) {
        return true;
      }
      if (piece.place === "dach") {
        const below = STRUCTURE.has(piece.name) ? 0 : RAFTER_DEPTH / Math.cos(pitch);
        return v.y > roofSurface(ALTBAU, ridge, v.x).inner - below + TOUCH;
      }
      return v.y > max.y;
    });
    if (out) {
      found.push(`${piece.place}: ${piece.name} outside room`);
    }
  }
  return found;
}

/**
 * From the resting camera, at the phone (4:5) and desktop (16:10) aspects, nothing in a walled room
 * hides behind the section cut of its side walls: seen through the cut face (z = 0), at
 * most 2 % of a thing's width lies behind a wall. Rugs and water run under the walls.
 */
function hidden(pieces: Piece[]): string[] {
  const found = new Map<string, string>();
  for (const aspect of [0.8, 1.6]) {
    const { target, distance } = fitCamera(ALTBAU.bounds.min, ALTBAU.bounds.max, aspect, VIEW.fovDeg, 0.06);
    const [cx, , cz] = orbit(target, distance, VIEW.yaw, VIEW.pitch);
    for (const piece of pieces) {
      const points = vertices(piece);
      const box = new Box3().setFromPoints(points);
      if (piece.place === "dach" || piece.place === "cafe" || FLUID.has(piece.name) || box.max.y - box.min.y < 0.05) {
        continue;
      }
      const room = roomOf(piece.place);
      const xs = points.map((v) => cx + (v.x - cx) * (cz / (cz - v.z)));
      const lo = Math.min(...xs);
      const hi = Math.max(...xs);
      const share = (Math.max(0, room.min[0] - lo) + Math.max(0, hi - room.max[0])) / (hi - lo);
      const key = `${piece.place}: ${piece.name}`;
      if (share > 0.02 && !found.has(key)) {
        found.set(key, `${key} ${Math.round(share * 100)} % behind a side wall at aspect ${aspect}`);
      }
    }
  }
  return [...found.values()];
}

/** The things at risk, which must show from the resting camera, not stand behind others. */
const AT_RISK: Readonly<Record<string, readonly string[]>> = {
  kueche: ["kitchenStove"],
  bad: ["toilet", "bathtub", "bathroomSink"],
  flur: ["bike"],
  cafe: ["laptop"],
};

/** At most a tenth of the vertices of a thing at risk may be hidden behind other things in its room. */
function covered(pieces: Piece[]): string[] {
  const found = new Map<string, string>();
  const ray = new Raycaster();
  for (const aspect of [0.8, 1.6]) {
    const { target, distance } = fitCamera(ALTBAU.bounds.min, ALTBAU.bounds.max, aspect, VIEW.fovDeg, 0.06);
    const eye = new Vector3(...orbit(target, distance, VIEW.yaw, VIEW.pitch));
    for (const piece of pieces) {
      if (!(AT_RISK[piece.place] ?? []).includes(piece.name)) {
        continue;
      }
      const others: Object3D[] = [];
      for (const other of pieces) {
        if (other !== piece && other.place === piece.place) {
          other.object.traverse((o) => {
            if ((o as Mesh).isMesh && shown(o)) {
              others.push(o);
            }
          });
        }
      }
      const points = vertices(piece);
      const hidden = points.filter((v) => {
        const to = v.clone().sub(eye);
        const length = to.length();
        ray.set(eye, to.normalize());
        ray.far = length - 0.01;
        return ray.intersectObjects(others, false).length > 0;
      }).length;
      const share = hidden / points.length;
      const key = `${piece.place}: ${piece.name}`;
      if (share > 0.1 && !found.has(key)) {
        found.set(key, `${key} ${Math.round(share * 100)} % hidden behind other things at aspect ${aspect}`);
      }
    }
  }
  return [...found.values()];
}

/** The canvas the gap is measured on: 1000 px tall, at the phone and desktop aspects. */
const CANVAS_HEIGHT = 1000;
/**
 * On a 1000 px tall canvas. The table is small for a laptop beside a centre pole: about 7 px
 * is what the tabletop allows from the resting camera on a phone (more on desktop, 20 px and up in the fly-in).
 */
const MIN_GAP_PX = 6;

/**
 * On screen, the smallest gap in pixels between the laptop and the parasol's pole, from the
 * resting camera and from the café fly-in: never so close that the pole seems to pierce it.
 */
function laptopToPole(pieces: Piece[]): string[] {
  const laptop = pieces.find((p) => p.name === "laptop");
  const parasol = pieces.find((p) => p.name === "parasol");
  const cafe = roomOf("cafe");
  if (laptop === undefined || parasol === undefined) {
    return ["laptop or parasol missing"];
  }
  const [px, , pz] = cafe.light;
  const found: string[] = [];
  for (const aspect of [0.8, 1.6]) {
    for (const room of [null, cafe]) {
      const { target, distance } = framing(ALTBAU.bounds, room, aspect);
      const camera = new PerspectiveCamera(VIEW.fovDeg, aspect, 0.1, 200);
      camera.position.set(...orbit(target, distance, VIEW.yaw, VIEW.pitch));
      camera.lookAt(new Vector3(...target));
      camera.updateMatrixWorld(true);
      const screen = (v: Vector3) => {
        const n = v.clone().project(camera);
        return new Vector2(((n.x + 1) / 2) * CANVAS_HEIGHT * aspect, ((1 - n.y) / 2) * CANVAS_HEIGHT);
      };
      // The pole as seen: from the tabletop the laptop sits on, up (below it, the table hides it).
      const tabletop = cafe.furniture.find((f) => f.model === "laptop")?.at[1] ?? 0;
      const foot = screen(new Vector3(px, tabletop, pz));
      const head = screen(new Vector3(px, 2.3, pz));
      const radius = screen(new Vector3(px + 0.03, 1, pz)).distanceTo(screen(new Vector3(px, 1, pz)));
      const axis = head.clone().sub(foot);
      const gap = Math.min(
        ...vertices(laptop).map((v) => {
          const q = screen(v);
          const t = Math.max(0, Math.min(1, q.clone().sub(foot).dot(axis) / axis.lengthSq()));
          return q.distanceTo(foot.clone().addScaledVector(axis, t)) - radius;
        }),
      );
      if (gap < MIN_GAP_PX) {
        found.push(`${gap.toFixed(1)} px between laptop and pole (${room === null ? "at rest" : "café"} at ${aspect})`);
      }
    }
  }
  return found;
}

/** The section ink of the cut faces. */
const INK = new Color(SECTION_INK);
const inRig = (object: Object3D, rigs: Iterable<{ group: Object3D }>): boolean =>
  [...rigs].some((rig) => {
    let o: Object3D | null = object;
    while (o !== null) {
      if (o === rig.group) {
        return true;
      }
      o = o.parent;
    }
    return false;
  });

/**
 * From the resting camera, what shows in the strip between a room and the outer wall,
 * on its floor and its ceiling: only the room's own surfaces or the section ink. A bare
 * structural face there (a slab's plaster top or underside) is lit by neither the room
 * nor the cut, so it reads as a pale sliver of light beside a dark room.
 */
function bareStrips(building: ReturnType<typeof buildHouse>): string[] {
  const meshes: Object3D[] = [];
  building.root.traverse((o) => {
    if ((o as Mesh).isMesh && shown(o) && (o as Mesh).material !== undefined) {
      meshes.push(o);
    }
  });
  const found = new Set<string>();
  const ray = new Raycaster();
  for (const aspect of [0.8, 1.6]) {
    const { target, distance } = framing(ALTBAU.bounds, null, aspect);
    const eye = new Vector3(...orbit(target, distance, VIEW.yaw, VIEW.pitch));
    for (const room of ALTBAU.rooms) {
      if (room.place === "cafe" || room.place === "dach") {
        continue;
      }
      // The middle of each strip: from the outer wall's inner face (x = 0, x = width) to the room.
      const strips = [
        ...(room.min[0] > 0 ? [room.min[0] / 2] : []),
        ...(room.max[0] < ALTBAU.width ? [(ALTBAU.width + room.max[0]) / 2] : []),
      ];
      for (const x of strips) {
        for (const [edge, y] of [
          ["floor", room.min[1]],
          ["ceiling", room.max[1]],
        ] as const) {
          for (const z of [-0.5, -1.5, -2.5, -3.5]) {
            const to = new Vector3(x, y, z).sub(eye);
            ray.set(eye, to.clone().normalize());
            ray.far = to.length() + 0.05;
            const hit = ray.intersectObjects(meshes, false)[0];
            if (hit === undefined || inRig(hit.object, building.rigs.values())) {
              continue;
            }
            const material = (hit.object as Mesh).material;
            const face = Array.isArray(material) ? material[hit.face?.materialIndex ?? 0] : material;
            const color = (face as MeshStandardMaterial).color;
            if (color !== undefined && !color.equals(INK)) {
              found.add(
                `${room.place} ${x < room.min[0] ? "left" : "right"} ${edge}: #${color.getHexString()} at aspect ${aspect}`,
              );
            }
          }
        }
      }
    }
  }
  return [...found];
}

describe.each([
  ["at rest", false],
  ["with every danger showing", true],
])("The furnished Altbau %s", (_, danger) => {
  const { building, pieces } = built(danger);
  const visible = pieces.filter((p) => boxes(p).length > 0);

  it("tags every placed thing, the code-built ones included", () => {
    const names = new Set(pieces.map((p) => p.name));
    for (const name of [
      "bike",
      "parasol",
      "chimney",
      "flood",
      "fire",
      "tile-0",
      "laptop",
      "toilet",
      "truss",
      "kneewall",
    ]) {
      expect(names.has(name), name).toBe(true);
    }
    for (const room of ALTBAU.rooms) {
      for (const f of room.furniture) {
        expect(
          pieces.some((p) => p.place === room.place && p.name === f.model),
          `${room.place} ${f.model}`,
        ).toBe(true);
      }
    }
  });

  it("has no two things inside each other unless declared nested", () => {
    expect(clashes(visible)).toEqual([]);
  });

  it("keeps everything inside its room (the attic: under the rafters)", () => {
    expect(strays(visible, building.ridge)).toEqual([]);
  });

  it("hides nothing behind the side walls from the resting camera", () => {
    expect(hidden(visible)).toEqual([]);
  });

  it("shows no bare slab between a room and the outer walls", () => {
    expect(bareStrips(building)).toEqual([]);
  });

  it("keeps a clear gap on screen between the laptop and the parasol's pole", () => {
    // When the café is not insured the laptop is snatched; then there is nothing to measure.
    const shownLaptop = visible.some((p) => p.name === "laptop");
    expect(shownLaptop ? laptopToPole(visible) : []).toEqual([]);
  });

  it("shows the things at risk, not behind other things", () => {
    expect(covered(visible)).toEqual([]);
  });

  it("stands the chimney on the slope and lifts it above the ridge", () => {
    const chimney = visible.find((p) => p.name === "chimney") as Piece;
    const points = vertices(chimney);
    const box = new Box3().setFromPoints(points);
    // The shaft where it meets the roof: the part below the ridge (the cap sits above it).
    const shaft = new Box3().setFromPoints(points.filter((v) => v.y < building.ridge));
    const problems: string[] = [];
    for (const edge of [shaft.min.x, shaft.max.x]) {
      const low = Math.min(...points.filter((v) => Math.abs(v.x - edge) < 1e-3).map((v) => v.y));
      const roof = roofSurface(ALTBAU, building.ridge, edge);
      if (low > roof.outer) {
        problems.push(`chimney floats above the roof at x ${edge.toFixed(2)}`);
      }
      if (low < roof.inner - TOUCH) {
        problems.push(`chimney pokes into the attic at x ${edge.toFixed(2)}`);
      }
    }
    if (box.max.y <= building.ridge) {
      problems.push("chimney top below the ridge");
    }
    expect(problems).toEqual([]);
  });

  it("sets the pan on the hob", () => {
    const fire = pieces.find((p) => p.name === "fire") as Piece;
    const stove = pieces.find((p) => p.name === "kitchenStove") as Piece;
    if (!danger) {
      expect(boxes(fire)).toEqual([]);
      return;
    }
    const pan = new Box3().setFromPoints(vertices(fire));
    const hob = new Box3().setFromPoints(vertices(stove));
    expect(Math.abs(pan.min.y - hob.max.y)).toBeLessThan(TOUCH);
  });

  it("keeps the loose tiles on the roof surface", () => {
    const tiles = visible.filter((p) => p.name.startsWith("tile-"));
    // Laid (insured) tiles are part of the roof and not drawn; loose ones must show.
    expect(tiles.length).toBe(danger ? 5 : 0);
    const roof = roofExtent(ALTBAU);
    const off = tiles.flatMap((tile) => {
      const points = vertices(tile);
      const far = Math.max(
        ...points.map((v) => Math.abs(v.y - roofSurface(ALTBAU, building.ridge, v.x).outer) * Math.cos(pitch)),
      );
      const problems = far > 0.15 ? [`${tile.name} ${far.toFixed(2)} m off the roof`] : [];
      // Its whole footprint over the roof: inside the overhangs front and back, not past the eave.
      const over = points.some((v) => v.z < roof.z0 || v.z > roof.z1 || v.x > roof.x1 || v.x < ALTBAU.width / 2);
      return over ? [...problems, `${tile.name} hangs off the roof`] : problems;
    });
    expect(off).toEqual([]);
  });
});
