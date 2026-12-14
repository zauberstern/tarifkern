/**
 * Everything in its place: the house is built headless (geometry and materials, no
 * renderer), furnished from the packed models and given its hazards, then measured.
 * Checked at rest (all insured) and with every danger showing (nothing insured).
 */
import { readFileSync } from "node:fs";
import { Box3, type Mesh, type Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ALTBAU, type Room } from "../src/kernel/houseLayout";
import { buildHouse, roofSurface } from "../src/ui/house3d/building";
import { fitCamera, orbit, VIEW } from "../src/ui/house3d/fit";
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

const deepOverlap = (a: Box3, b: Box3) =>
  (["x", "y", "z"] as const).every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > TOUCH);

const roomOf = (place: string) => ALTBAU.rooms.find((r) => r.place === place) as Room;
const nestedIn = (room: Room, a: string, b: string) =>
  (room.nested ?? []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
/** Water fills around what stands in it: the flood may hold the cellar's things. */
const FLUID = new Set(["flood"]);
/** Judged against the roof, not the room box. */
const ON_ROOF = (name: string) => name === "chimney" || name.startsWith("tile-");
/** The attic's things stay under the rafters, which hang this far below the roof's underside. */
const RAFTER_DEPTH = 0.16;

function clashes(pieces: Piece[]): string[] {
  const found: string[] = [];
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      const a = pieces[i] as Piece;
      const b = pieces[j] as Piece;
      if (a.place !== b.place || FLUID.has(a.name) || FLUID.has(b.name) || nestedIn(roomOf(a.place), a.name, b.name)) {
        continue;
      }
      const hit = boxes(a).some((x) => boxes(b).some((y) => deepOverlap(x, y)));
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
    const max = new Vector3(room.max[0], room.max[1], room.max[2]).addScalar(TOUCH);
    const out = vertices(piece).some((v) => {
      if (v.x < min.x || v.x > max.x || v.z < min.z || v.z > max.z || v.y < min.y) {
        return true;
      }
      if (piece.place === "dach") {
        return v.y > roofSurface(ALTBAU, ridge, v.x).inner - RAFTER_DEPTH + TOUCH;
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

describe.each([
  ["at rest", false],
  ["with every danger showing", true],
])("The furnished Altbau %s", (_, danger) => {
  const { building, pieces } = built(danger);
  const visible = pieces.filter((p) => boxes(p).length > 0);

  it("tags every placed thing, the code-built ones included", () => {
    const names = new Set(pieces.map((p) => p.name));
    for (const name of ["bike", "parasol", "chimney", "flood", "fire", "tile-0", "laptop", "toilet"]) {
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
    const pitch = (ALTBAU.roofPitchDeg * Math.PI) / 180;
    const off = tiles.flatMap((tile) => {
      const far = Math.max(
        ...vertices(tile).map((v) => Math.abs(v.y - roofSurface(ALTBAU, building.ridge, v.x).outer) * Math.cos(pitch)),
      );
      return far > 0.15 ? [`${tile.name} ${far.toFixed(2)} m off the roof`] : [];
    });
    expect(off).toEqual([]);
  });
});
