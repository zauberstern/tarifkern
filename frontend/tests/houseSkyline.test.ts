/**
 * Frankfurt's skyline across the Main, built headless and measured: every tower there and
 * named, its windows never brighter than a lit room's, standing beyond the far bank and inside
 * the far plane from every camera pose, drawn in a handful of draw calls, and plain (no
 * transmission, no normal maps).
 */
import { type Box3, type Material, type Mesh, MeshStandardMaterial, type Object3D, Texture, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ALTBAU } from "../src/kernel/houseLayout";
import { framing, orbit, VIEW } from "../src/ui/house3d/fit";
import { RIVER } from "../src/ui/house3d/river";
import { roomLightParams } from "../src/ui/house3d/roomLight";
import { buildSkyline, TOWER_WINDOW_GLOW } from "../src/ui/house3d/skyline";
import buildStreet from "../src/ui/house3d/street";

const TOWERS = ["commerzbank", "maintower", "messeturm", "westend", "opernturm", "ezb", "europaturm", "dom"];
function skyline() {
  const group = buildSkyline();
  group.updateMatrixWorld(true);
  return group;
}

const meshesOf = (root: Object3D): Mesh[] => {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) {
      out.push(o as Mesh);
    }
  });
  return out;
};
const materialsOf = (mesh: Mesh): Material[] => ([] as Material[]).concat(mesh.material);

/** Every camera position the scene uses: each framing at phone and desktop aspects, at rest and at the tilt limits. */
function eyes(): Vector3[] {
  const out: Vector3[] = [];
  const { yaw, down, up } = VIEW.tilt;
  for (const aspect of [390 / 844, 0.8, 1.6]) {
    for (const room of [null, ...ALTBAU.rooms]) {
      const { target, distance } = framing(ALTBAU.bounds, room, aspect);
      for (const dy of [-yaw, 0, yaw]) {
        for (const dp of [-down, 0, up]) {
          out.push(new Vector3(...orbit(target, distance, VIEW.yaw + dy, VIEW.pitch + dp)));
        }
      }
    }
  }
  return out;
}

describe("The skyline", () => {
  const group = skyline();

  it("builds every tower, named", () => {
    const names = new Map<string, Object3D>();
    group.traverse((o) => {
      const piece = o.userData.piece as { place: string; name: string } | undefined;
      if (piece !== undefined) {
        expect(piece.place).toBe("street");
        names.set(piece.name, o);
      }
    });
    for (const id of TOWERS) {
      const tower = names.get(`tower-${id}`);
      expect(tower, id).toBeDefined();
      // Each tower has a body: a box of its own, not an empty name.
      const box = (tower as Object3D).userData.box as Box3 | undefined;
      expect(box?.isEmpty() === false, id).toBe(true);
    }
  });

  it("no tower window glows brighter than a lit room's window", () => {
    const lit = roomLightParams("good", 1).glow;
    expect(TOWER_WINDOW_GLOW).toBeGreaterThan(0);
    expect(TOWER_WINDOW_GLOW).toBeLessThanOrEqual(lit);
    for (const mesh of meshesOf(group)) {
      for (const m of materialsOf(mesh)) {
        if (m instanceof MeshStandardMaterial && m.emissive.getHex() !== 0) {
          // Warning lights and the floodlit cathedral included.
          expect(m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b), m.name).toBeLessThanOrEqual(
            lit,
          );
        }
      }
    }
  });

  it("stands every tower beyond the far bank and below the far plane", () => {
    const all = eyes();
    for (const id of TOWERS) {
      const box = (group.getObjectByName(`tower-${id}`) as Object3D).userData.box as Box3;
      expect(box.max.z, id).toBeLessThan(RIVER.zFar);
      const corners = [box.min, box.max].flatMap((a) =>
        [box.min, box.max].flatMap((b) => [box.min, box.max].map((c) => new Vector3(a.x, b.y, c.z))),
      );
      for (const eye of all) {
        for (const corner of corners) {
          expect(eye.distanceTo(corner), id).toBeLessThan(VIEW.far * 0.98);
        }
      }
    }
    // And every corner of the whole skyline, the low city between the towers too.
    const v = new Vector3();
    for (const mesh of meshesOf(group)) {
      const position = mesh.geometry.getAttribute("position");
      for (const eye of all) {
        let far = 0;
        for (let i = 0; i < position.count; i++) {
          far = Math.max(far, eye.distanceTo(v.fromBufferAttribute(position, i)));
        }
        expect(far, mesh.name).toBeLessThan(VIEW.far * 0.98);
      }
    }
  });

  it("winds every face the way its normal points, so none is culled from the front", () => {
    const [a, b, c, n, e1, e2] = [
      new Vector3(),
      new Vector3(),
      new Vector3(),
      new Vector3(),
      new Vector3(),
      new Vector3(),
    ];
    const wrong: string[] = [];
    for (const mesh of meshesOf(group)) {
      const position = mesh.geometry.getAttribute("position");
      const normal = mesh.geometry.getAttribute("normal");
      for (let i = 0; i < position.count; i += 3) {
        a.fromBufferAttribute(position, i);
        b.fromBufferAttribute(position, i + 1);
        c.fromBufferAttribute(position, i + 2);
        const face = e1.subVectors(b, a).cross(e2.subVectors(c, a));
        if (face.lengthSq() > 1e-9 && face.dot(n.fromBufferAttribute(normal, i)) <= 0) {
          wrong.push(`${mesh.name} #${i / 3}`);
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("shows the Commerzbank Tower as itself: sky gardens up the shaft, the yellow band on the crown, the mast", () => {
    const tower = (group.getObjectByName("tower-commerzbank") as Object3D).userData.box as Box3;
    const heights = (name: string): number[] => {
      const mesh = group.getObjectByName(`skyline-${name}`) as Mesh | undefined;
      expect(mesh, name).toBeDefined();
      const position = (mesh as Mesh).geometry.getAttribute("position");
      const v = new Vector3();
      const ys: number[] = [];
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i);
        expect(tower.containsPoint(v), name).toBe(true);
        ys.push(Math.round(v.y));
      }
      return [...new Set(ys)].sort((a, b) => a - b);
    };
    // At least four gardens, each its own band (a bottom and a top edge per garden).
    expect(heights("garden").length).toBeGreaterThanOrEqual(8);
    // The band sits on the crown, above every garden.
    expect(Math.min(...heights("crown"))).toBeGreaterThan(Math.max(...heights("garden")));
    // The antenna reaches its real 300 m above the base.
    expect(tower.max.y - tower.min.y).toBeGreaterThan(295);
  });

  it("draws the whole skyline in at most 8 draw calls", () => {
    const calls = meshesOf(group).reduce((n, m) => n + Math.max(1, m.geometry.groups.length), 0);
    expect(calls).toBeGreaterThan(0);
    expect(calls).toBeLessThanOrEqual(8);
  });

  it("is freed with the street: its window grid and river streaks go with the street's dispose", () => {
    const built = buildStreet(ALTBAU, {}, "high");
    const maps = new Set<Texture>();
    for (const mesh of meshesOf(built.getObjectByName("skyline") as Object3D)) {
      for (const m of materialsOf(mesh)) {
        for (const map of [(m as MeshStandardMaterial).emissiveMap, (m as MeshStandardMaterial).map]) {
          if (map instanceof Texture) {
            maps.add(map);
          }
        }
      }
    }
    expect(maps.size).toBeGreaterThanOrEqual(2);
    const freed = new Set<Texture>();
    for (const map of maps) {
      map.addEventListener("dispose", () => freed.add(map));
    }
    (built.userData.dispose as () => void)();
    expect(freed.size).toBe(maps.size);
  });

  it("uses no transmission and no normalMap", () => {
    for (const mesh of meshesOf(group)) {
      for (const m of materialsOf(mesh)) {
        expect((m as MeshStandardMaterial).normalMap ?? null, m.name).toBeNull();
        expect((m as { transmission?: number }).transmission ?? 0, m.name).toBe(0);
      }
    }
  });
});
