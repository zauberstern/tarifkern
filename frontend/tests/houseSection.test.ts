/**
 * The ground below the street, built headless and measured as a drawing: every cut face square,
 * the strata at the same heights on every face, one bottom depth, no paving or yard below ground,
 * and the drain under the street (the sewer and the water main as circles in the front face, the
 * house connection from the cellar's floor drain to the sewer with the backflow valve on it just
 * outside the cellar wall).
 */
import {
  type BufferGeometry,
  type Material,
  type Mesh,
  type Object3D,
  PerspectiveCamera,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { ALTBAU } from "../src/kernel/houseLayout";
import { framing, orbit, VIEW } from "../src/ui/house3d/fit";
import { buildSection, SECTION_BOTTOM, STRATA } from "../src/ui/house3d/section";
import type { HouseTextures } from "../src/ui/house3d/textures";
import type { SceneRoom } from "../src/ui/house3d/types";

const EPS = 1e-6;
const FAKE: HouseTextures = Object.fromEntries(
  (["plaster", "sandstone", "cobbles", "concrete", "rooftile"] as const).map((n) => [
    n,
    { map: new Texture(), normalMap: new Texture() },
  ]),
);

const { group, drain } = buildSection(ALTBAU, FAKE, "high");
group.updateMatrixWorld(true);

const meshesOf = (root: Object3D): Mesh[] => {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) {
      out.push(o as Mesh);
    }
  });
  return out;
};
/** The piece a mesh belongs to (`userData.piece.name` on the nearest named ancestor). */
const pieceOf = (o: Object3D): string | undefined => {
  for (let p: Object3D | null = o; p !== null; p = p.parent) {
    const piece = p.userData.piece as { name: string } | undefined;
    if (piece !== undefined) {
      return piece.name;
    }
  }
  return undefined;
};
const materialsOf = (mesh: Mesh): Material[] => ([] as Material[]).concat(mesh.material);

/** Every triangle of a mesh in world space, with its face normal. */
function triangles(mesh: Mesh): { a: Vector3; b: Vector3; c: Vector3; n: Vector3 }[] {
  const geometry = mesh.geometry as BufferGeometry;
  const flat = geometry.index === null ? geometry : geometry.toNonIndexed();
  const position = flat.getAttribute("position");
  const out: { a: Vector3; b: Vector3; c: Vector3; n: Vector3 }[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) =>
      new Vector3().fromBufferAttribute(position, i + k).applyMatrix4(mesh.matrixWorld),
    );
    const n = new Vector3()
      .subVectors(c as Vector3, b as Vector3)
      .cross(new Vector3().subVectors(a as Vector3, b as Vector3))
      .normalize();
    out.push({ a: a as Vector3, b: b as Vector3, c: c as Vector3, n });
  }
  return out;
}

const all = meshesOf(group);
/** The drawn ground: everything but the round pipes lying in the notch. */
const drawn = all.filter((m) => m.userData.round !== true);
const keller = ALTBAU.rooms.find((r) => r.hazard === "flood") as SceneRoom;
const floor = keller.min[1] - ALTBAU.slab;

describe("The ground in section", () => {
  it("cuts every face square", () => {
    const skew: string[] = [];
    for (const mesh of drawn) {
      for (const { a, b, c, n } of triangles(mesh)) {
        if (Math.min(a.y, b.y, c.y) >= -0.01) {
          continue;
        }
        const along = Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z));
        if (Math.abs(along - 1) > EPS) {
          skew.push(`${pieceOf(mesh)}/${mesh.name}: (${n.x.toFixed(3)}, ${n.y.toFixed(3)}, ${n.z.toFixed(3)})`);
        }
      }
    }
    expect(drawn.length).toBeGreaterThan(5);
    expect([...new Set(skew)].slice(0, 5)).toEqual([]);
  });

  it("lays the strata at the same heights on every face", () => {
    const names = STRATA.map((s) => s.name);
    expect(names).toEqual(["paving", "sand bed", "topsoil", "loam", "gravel", "groundwater"]);
    for (const [i, s] of STRATA.entries()) {
      const below = STRATA[i + 1]?.top ?? SECTION_BOTTOM;
      expect(below, s.name).toBeLessThan(s.top);
    }
    // The gravel the house connection is bedded in starts at the cellar's underside.
    expect(STRATA.find((s) => s.name === "gravel")?.top).toBeCloseTo(floor, 6);
    const tops = new Map<string, Set<string>>();
    const bottoms = new Map<string, Set<string>>();
    for (const mesh of drawn.filter((m) => typeof m.userData.stratum === "string")) {
      const name = mesh.userData.stratum as string;
      for (const { a, b, c, n } of triangles(mesh)) {
        if (Math.abs(n.y) > EPS) {
          continue; // only the cut faces: upright ones
        }
        const top = Math.max(a.y, b.y, c.y).toFixed(4);
        const bottom = Math.min(a.y, b.y, c.y).toFixed(4);
        tops.set(name, (tops.get(name) ?? new Set()).add(top));
        bottoms.set(name, (bottoms.get(name) ?? new Set()).add(bottom));
      }
    }
    for (const [i, s] of STRATA.entries()) {
      // The paving's top is the street's surface: the pavement's, or the road's a little below it.
      const top = s.name === "paving" ? [s.top, -ALTBAU.street.drop] : [s.top];
      const below = STRATA[i + 1]?.top ?? SECTION_BOTTOM;
      expect([...(tops.get(s.name) ?? [])].sort(), s.name).toEqual(expect.arrayContaining([s.top.toFixed(4)]));
      for (const y of tops.get(s.name) ?? []) {
        expect(
          top.map((t) => t.toFixed(4)),
          `${s.name} top ${y}`,
        ).toContain(y);
      }
      expect([...(bottoms.get(s.name) ?? [])], s.name).toEqual([below.toFixed(4)]);
    }
  });

  it("stops at one depth", () => {
    let lowest = Number.POSITIVE_INFINITY;
    for (const mesh of all) {
      const position = mesh.geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        lowest = Math.min(lowest, new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).y);
      }
    }
    expect(lowest).toBeCloseTo(SECTION_BOTTOM, 6);
    // Deep enough for the strata under the cellar, not a slab of dark earth.
    expect(SECTION_BOTTOM).toBeLessThan(floor - 1.5);
    expect(SECTION_BOTTOM).toBeGreaterThan(-8);
  });

  it("shows no paving or yard below ground level", () => {
    const low: string[] = [];
    for (const mesh of all) {
      if (!materialsOf(mesh).some((m) => m.name === "cobbles" || m.name === "yard")) {
        continue;
      }
      const position = mesh.geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        const y = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).y;
        if (y < -0.01) {
          low.push(`${pieceOf(mesh)} at ${y.toFixed(2)}`);
        }
      }
    }
    expect(low.slice(0, 5)).toEqual([]);
  });

  /** The upright +z faces of the strata: the front face of the notch and the faces beside the house. */
  const fronts = () =>
    drawn
      .filter((m) => typeof m.userData.stratum === "string")
      .flatMap((m) => triangles(m).filter(({ n }) => n.z > 1 - EPS))
      .map(({ a, b, c }) => ({
        z: a.z,
        x0: Math.min(a.x, b.x, c.x),
        x1: Math.max(a.x, b.x, c.x),
        y0: Math.min(a.y, b.y, c.y),
        y1: Math.max(a.y, b.y, c.y),
      }));

  /** A circle drawn flat in a face: centre, radius, and the face's z. */
  function circle(name: string) {
    const parts = all.filter((m) => m.name === name);
    expect(parts.length, name).toBeGreaterThan(0);
    const points: Vector3[] = [];
    for (const mesh of parts) {
      for (const { a, b, c, n } of triangles(mesh)) {
        expect(n.z, `${name} faces the viewer`).toBeCloseTo(1, 6);
        points.push(a, b, c);
      }
    }
    const z = points[0]?.z ?? 0;
    for (const p of points) {
      expect(p.z, `${name} lies flat`).toBeCloseTo(z, 6);
    }
    const x = (Math.min(...points.map((p) => p.x)) + Math.max(...points.map((p) => p.x))) / 2;
    const y = (Math.min(...points.map((p) => p.y)) + Math.max(...points.map((p) => p.y))) / 2;
    const radii = points.map((p) => Math.hypot(p.x - x, p.y - y));
    const r = Math.max(...radii);
    // Round: the outer vertices all lie on one circle.
    const rim = radii.filter((d) => d > r * 0.97);
    expect(rim.length, `${name} has a round rim`).toBeGreaterThanOrEqual(24);
    return { x, y, z, r };
  }

  it("draws the sewer and water main as circles in the front face", () => {
    const sewer = circle("sewer");
    const water = circle("water-main");
    expect(water.r).toBeLessThan(sewer.r * 0.6);
    const [cutL, cutR] = ALTBAU.street.cut;
    for (const [name, c] of [
      ["sewer", sewer],
      ["water-main", water],
    ] as const) {
      // In front of one upright face of the strata, a hair proud of it, and whole within it.
      const face = fronts().filter((f) => c.z - f.z > 0 && c.z - f.z < 0.03);
      expect(face.length, name).toBeGreaterThan(0);
      const [x0, x1] = [Math.min(...face.map((f) => f.x0)), Math.max(...face.map((f) => f.x1))];
      const [y0, y1] = [Math.min(...face.map((f) => f.y0)), Math.max(...face.map((f) => f.y1))];
      expect(c.x - c.r, name).toBeGreaterThan(x0);
      expect(c.x + c.r, name).toBeLessThan(x1);
      expect(c.y - c.r, name).toBeGreaterThan(y0);
      expect(c.y + c.r, name).toBeLessThan(y1);
      // The front face runs as one plane across the notch, below the cellar's floor.
      expect(x0, name).toBeCloseTo(cutL, 6);
      expect(x1, name).toBeCloseTo(cutR, 6);
      expect(y1, name).toBeCloseTo(floor, 6);
      expect(y0, name).toBeCloseTo(SECTION_BOTTOM, 6);
    }
    // The notch's floor, in front of the house, at the cellar's underside out to the front face.
    const notch = drawn
      .filter((m) => typeof m.userData.stratum === "string")
      .flatMap((m) => triangles(m))
      .filter(
        ({ a, b, c, n }) =>
          n.y > 1 - EPS &&
          Math.abs(a.y - floor) < EPS &&
          // It runs out from under the house.
          Math.max(a.z, b.z, c.z) > 0.01 &&
          Math.min(a.z, b.z, c.z) < 0.01 &&
          Math.min(a.x, b.x, c.x) > cutL - EPS &&
          Math.max(a.x, b.x, c.x) < cutR + EPS,
      );
    expect(notch.length).toBeGreaterThan(0);
    expect(Math.max(...notch.flatMap(({ a, b, c }) => [a.z, b.z, c.z]))).toBeCloseTo(sewer.z, 1);
  });

  it("never crops the sewer or the water main at the resting frame's edge, and shows both whole in the keller fly-in", () => {
    const cropped: string[] = [];
    for (const aspect of [1600 / 1000, 800 / 1000, 390 / 844]) {
      // Fly-ins to the rooms above frame the ground only at their bottom edge: those are let be.
      for (const room of [null, keller]) {
        const { target, distance } = framing(ALTBAU.bounds, room, aspect);
        const camera = new PerspectiveCamera(VIEW.fovDeg, aspect, VIEW.near, VIEW.far);
        camera.position.set(...orbit(target, distance, VIEW.yaw, VIEW.pitch));
        camera.lookAt(new Vector3(...target));
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();
        for (const name of ["sewer", "water-main"]) {
          const c = circle(name);
          const inside = Array.from({ length: 32 }, (_, k) => {
            const t = (2 * Math.PI * k) / 32;
            const p = new Vector3(c.x + c.r * Math.cos(t), c.y + c.r * Math.sin(t), c.z).project(camera);
            return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
          });
          const [some, whole] = [inside.some(Boolean), inside.every(Boolean)];
          // At rest: wholly in the frame or wholly out of it. In the keller fly-in: wholly in.
          if (room === null ? some && !whole : !whole) {
            cropped.push(`${name} at ${aspect.toFixed(2)}, ${room?.place ?? "rest"}`);
          }
        }
      }
    }
    expect(cropped).toEqual([]);
  });

  it("runs the house connection from the drain to the sewer with the valve outside the cellar wall", () => {
    const sewer = circle("sewer");
    const { points, valve } = drain;
    expect(points.length).toBeGreaterThanOrEqual(3);
    const [first, last] = [points[0] as Vector3, points[points.length - 1] as Vector3];
    // From the cellar's floor drain, inside the room, on its floor...
    expect(first.y).toBeCloseTo(keller.min[1], 6);
    expect(first.x).toBeGreaterThan(keller.min[0]);
    expect(first.x).toBeLessThan(keller.max[0]);
    expect(first.z).toBeGreaterThan(keller.min[2]);
    expect(first.z).toBeLessThan(keller.max[2]);
    // ...to the sewer's centre in the front face, always downhill.
    expect(last.distanceTo(new Vector3(sewer.x, sewer.y, sewer.z))).toBeLessThan(0.05);
    for (let i = 1; i < points.length; i++) {
      expect((points[i] as Vector3).y).toBeLessThanOrEqual((points[i - 1] as Vector3).y + EPS);
    }
    // The valve sits on the path, just outside the cellar wall (the cut face, z = 0).
    expect(valve.z).toBeGreaterThan(0);
    expect(valve.z).toBeLessThan(1);
    const onPath = points.slice(1).some((p, i) => {
      const a = points[i] as Vector3;
      const ab = new Vector3().subVectors(p, a);
      const t = Math.min(1, Math.max(0, new Vector3().subVectors(valve, a).dot(ab) / ab.lengthSq()));
      return a.clone().addScaledVector(ab, t).distanceTo(valve) < 1e-3;
    });
    expect(onPath).toBe(true);
    // The connection lies along the notch floor, half bedded in the gravel.
    const pipe = all.filter((m) => m.name === "house-connection");
    expect(pipe.length).toBeGreaterThan(0);
    for (const mesh of pipe) {
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox?.clone().applyMatrix4(mesh.matrixWorld);
      expect(box, "connection").toBeDefined();
      if (box !== undefined) {
        expect((box.min.y + box.max.y) / 2).toBeCloseTo(floor, 3);
        expect(box.min.z).toBeGreaterThanOrEqual(0);
        expect(box.max.z).toBeLessThanOrEqual(sewer.z + 1e-6);
      }
    }
    const valveMesh = all.filter((m) => m.name === "backflow-valve");
    expect(valveMesh.length).toBeGreaterThan(0);
  });

  it("wears no normal map or transmission on the low tier", () => {
    const low = buildSection(ALTBAU, FAKE, "low").group;
    const found: string[] = [];
    for (const mesh of meshesOf(low)) {
      for (const m of materialsOf(mesh)) {
        const s = m as Material & { normalMap?: unknown; transmission?: number };
        if (s.normalMap != null || (s.transmission ?? 0) > 0) {
          found.push(`${pieceOf(mesh)}/${m.name}`);
        }
      }
    }
    expect(found).toEqual([]);
  });
});
