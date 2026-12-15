/**
 * The street around the house, built headless (geometry and materials, no renderer) and
 * measured: quieter than the house, clear of it and of the café, hiding no room from any
 * camera pose the scene uses, and with ground (or the skyline standing on it) under every
 * ray the camera sends below the horizon, so no frame shows a floating slab.
 */
import {
  Box3,
  type Material,
  type Mesh,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  Texture,
  Vector2,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { ALTBAU } from "../src/kernel/houseLayout";
import { buildHouse, roofExtent, roofSurface } from "../src/ui/house3d/building";
import { framing, orbit, VIEW } from "../src/ui/house3d/fit";
import { roomLightParams } from "../src/ui/house3d/roomLight";
import buildStreet from "../src/ui/house3d/street";
import type { HouseTextures } from "../src/ui/house3d/textures";
import type { SceneRoom } from "../src/ui/house3d/types";

const TOUCH = 0.02;
const ASPECTS = [0.8, 1.6] as const;
const building = buildHouse(ALTBAU);
// With the street in, the house's own simple ground is hidden.
building.ground.visible = false;
building.root.updateMatrixWorld(true);

/** Stand-in maps: every texture "loaded", with a normal map where the house has one. */
const FAKE: HouseTextures = Object.fromEntries(
  (["plaster", "sandstone", "cobbles", "concrete", "rooftile"] as const).map((n) => [
    n,
    { map: new Texture(), normalMap: new Texture() },
  ]),
);

function street(quality: "high" | "low" = "high") {
  const group = buildStreet(ALTBAU, FAKE, quality);
  group.updateMatrixWorld(true);
  return group;
}

const shown = (o: Object3D): boolean => o.visible && (o.parent === null || shown(o.parent));
const meshesOf = (root: Object3D): Mesh[] => {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh && shown(o)) {
      out.push(o as Mesh);
    }
  });
  return out;
};

const materialsOf = (mesh: Mesh): Material[] => ([] as Material[]).concat(mesh.material);

/** The solids of a mesh: the boxes a batched mesh was built from, else its world box. */
function solids(mesh: Mesh): Box3[] {
  const listed = mesh.userData.solids as Box3[] | undefined;
  return listed ?? [new Box3().setFromObject(mesh, true)];
}

const shrink = (box: Box3) => box.clone().expandByScalar(-TOUCH);

/** Every camera pose the scene uses: the whole house and each room, at the phone and desktop aspects. */
function poses() {
  const out: { name: string; camera: PerspectiveCamera; focus: string | null }[] = [];
  for (const aspect of ASPECTS) {
    for (const room of [null, ...ALTBAU.rooms]) {
      const { target, distance } = framing(ALTBAU.bounds, room, aspect);
      const camera = new PerspectiveCamera(VIEW.fovDeg, aspect, 0.1, 200);
      camera.position.set(...orbit(target, distance, VIEW.yaw, VIEW.pitch));
      camera.lookAt(new Vector3(...target));
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();
      out.push({ name: `${room?.place ?? "overview"} at ${aspect}`, camera, focus: room?.place ?? null });
    }
  }
  return out;
}

describe("The street", () => {
  const group = street();
  const meshes = meshesOf(group);

  it("names its pieces like the house does", () => {
    const names = new Set<string>();
    group.traverse((o) => {
      const piece = o.userData.piece as { place: string; name: string } | undefined;
      if (piece !== undefined) {
        expect(piece.place).toBe("street");
        names.add(piece.name);
      }
    });
    for (const name of [
      "ground",
      "neighbour-left",
      "neighbour-right",
      "silhouettes",
      "pavement",
      "road",
      "lamp",
      "tree-left",
      "tree-right",
      "bike-stand",
      "skyline",
    ]) {
      expect(names.has(name), name).toBe(true);
    }
  });

  it("lights the neighbours' windows dimmer than a lit room's, three to five each", () => {
    const lit = roomLightParams("good", 1);
    for (const mesh of meshes) {
      for (const m of materialsOf(mesh)) {
        if (m instanceof MeshStandardMaterial && m.emissive.getHex() !== 0) {
          expect(m.emissiveIntensity, m.name).toBeLessThanOrEqual(lit.glow);
        }
      }
    }
    for (const side of ["neighbour-left", "neighbour-right"]) {
      const piece = group.getObjectByName(side) as Object3D;
      const warm = meshesOf(piece).filter((m) => materialsOf(m).some((x) => x.name === "warm-window"));
      // One box per warm pane: 12 triangles, 36 vertices.
      const panes = warm.reduce((n, m) => n + m.geometry.getAttribute("position").count / 36, 0);
      expect(panes, side).toBeGreaterThanOrEqual(3);
      expect(panes, side).toBeLessThanOrEqual(5);
    }
  });

  it("stands clear of the house and of the café", () => {
    const ridge = building.ridge;
    const roof = roofExtent(ALTBAU);
    const eave = roofSurface(ALTBAU, ridge, roof.x0).inner;
    const cafe = ALTBAU.rooms.find((r) => r.place === "cafe") as SceneRoom;
    const keep = [
      [
        "house",
        new Box3(new Vector3(-0.3, -2.5, -ALTBAU.depth - 0.02), new Vector3(ALTBAU.width + 0.3, ridge + 0.7, 0)),
      ],
      ["roof", new Box3(new Vector3(roof.x0, eave - 0.1, roof.z0), new Vector3(roof.x1, ridge + 0.7, roof.z1))],
      ["café", new Box3(new Vector3(...cafe.min), new Vector3(...cafe.max))],
    ] as const;
    const found: string[] = [];
    for (const mesh of meshes) {
      for (const solid of solids(mesh)) {
        for (const [name, box] of keep) {
          if (shrink(solid).intersectsBox(box)) {
            found.push(`${mesh.name || mesh.parent?.name} ∩ ${name}`);
          }
        }
      }
    }
    expect([...new Set(found)]).toEqual([]);
  });

  it("hides no room from the resting camera, nor the room a fly-in looks at", () => {
    const ray = new Raycaster();
    const found = new Set<string>();
    for (const { name, camera, focus } of poses()) {
      for (const room of ALTBAU.rooms.filter((r) => focus === null || r.place === focus)) {
        const front = Math.max(0, room.max[2]);
        for (let i = 0; i <= 4; i++) {
          for (let j = 0; j <= 3; j++) {
            for (const z of [room.min[2] + 0.1, front - 0.1]) {
              const x = room.min[0] + 0.15 + ((room.max[0] - room.min[0] - 0.3) * i) / 4;
              const y = room.min[1] + 0.1 + ((room.max[1] - room.min[1] - 0.2) * j) / 3;
              const to = new Vector3(x, y, z).sub(camera.position);
              ray.set(camera.position, to.clone().normalize());
              ray.far = to.length() - 0.01;
              const hit = ray.intersectObjects(meshes, false)[0];
              if (hit !== undefined) {
                found.add(`${room.place} behind ${hit.object.parent?.name ?? hit.object.name} (${name})`);
              }
            }
          }
        }
      }
    }
    expect([...found]).toEqual([]);
  });

  it("puts ground, or the skyline standing on it, under every ray below the horizon at the frame's edge", () => {
    const ray = new Raycaster();
    const targets = [...meshes, ...meshesOf(building.root)];
    const found: string[] = [];
    const edge: [number, number][] = [];
    for (let k = 0; k <= 20; k++) {
      const t = -1 + k / 10;
      edge.push([t, -1], [t, 1], [-1, t], [1, t]);
    }
    for (const { name, camera } of poses()) {
      for (const [x, y] of edge) {
        ray.setFromCamera(new Vector2(x, y), camera);
        ray.far = 190;
        if (ray.ray.direction.y >= -0.01) {
          continue; // the sky
        }
        if (ray.intersectObjects(targets, false).length === 0) {
          found.push(`${name}: nothing at (${x.toFixed(1)}, ${y.toFixed(1)})`);
        }
      }
    }
    expect(found.slice(0, 8)).toEqual([]);
  });

  it("keeps the cut face open: no street over the ground just before the house's section", () => {
    const ray = new Raycaster(undefined, new Vector3(0, 1, 0));
    const found: string[] = [];
    for (let x = 0.25; x <= ALTBAU.width - 0.25; x += 0.25) {
      for (const z of [0.05, 0.5, 1.5]) {
        ray.set(new Vector3(x, -2.4, z), new Vector3(0, 1, 0));
        const hit = ray.intersectObjects(meshes, false)[0];
        if (hit !== undefined) {
          found.push(`${hit.object.parent?.name} over (${x}, ${z})`);
        }
      }
    }
    expect(found.slice(0, 5)).toEqual([]);
  });

  it("wears the house's textures, with normal maps only off the low tier", () => {
    const maps = (root: Object3D, key: "map" | "normalMap") =>
      meshesOf(root).flatMap((mesh) => materialsOf(mesh).filter((m) => (m as MeshStandardMaterial)[key] != null));
    expect(maps(group, "map").length).toBeGreaterThan(0);
    expect(maps(group, "normalMap").length).toBeGreaterThan(0);
    expect(maps(street("low"), "normalMap")).toEqual([]);
  });
});
