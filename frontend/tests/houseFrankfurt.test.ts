/**
 * The Sachsenhausen details on the street, built headless and measured: each one named, each
 * standing where it would on a real street and clear of the house, the café's plot and the
 * section's cut; none hiding a room; the Bembel and its glass on the café table, clear of the
 * laptop and the parasol's pole on screen; plain materials on the low tier; and the neighbours'
 * trim in red Main sandstone.
 */
import { readFileSync } from "node:fs";
import {
  Box3,
  DataTexture,
  type Material,
  type Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import type { PlaceId } from "../src/kernel/house";
import { ALTBAU, type Room } from "../src/kernel/houseLayout";
import { MARGIN, NOTE_GAP } from "../src/kernel/houseNotes";
import { buildHouse, roofExtent, roofSurface } from "../src/ui/house3d/building";
import { framing, orbit, VIEW } from "../src/ui/house3d/fit";
import { buildFrankfurt, STOP_NAME, STREET_NAME } from "../src/ui/house3d/frankfurt";
import { furnish, furnitureFrom } from "../src/ui/house3d/furnish";
import { roomLightParams } from "../src/ui/house3d/roomLight";
import buildStreet from "../src/ui/house3d/street";
import type { HouseTextures } from "../src/ui/house3d/textures";

const TOUCH = 0.02;
const ASPECTS = [390 / 844, 0.8, 1.6] as const;
const PIECES = ["sign-strasse", "kiosk", "haltestelle", "rails", "bembel", "glass", "wreath"] as const;
const TABLEWARE = ["bembel", "glass"] as const;

const FAKE: HouseTextures = Object.fromEntries(
  (["plaster", "sandstone", "cobbles", "concrete", "rooftile", "oak"] as const).map((n) => [
    n,
    { map: new Texture(), normalMap: new Texture() },
  ]),
);

const file = readFileSync(new URL("../public/house/furniture.glb", import.meta.url));
const models = furnitureFrom(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const building = buildHouse(ALTBAU);
const placed = new Map<string, Object3D>();
for (const rig of building.rigs.values()) {
  for (const [name, object] of furnish(rig, models)) {
    placed.set(name, object);
  }
}
building.root.updateMatrixWorld(true);

function frankfurt(quality: "high" | "low" = "high") {
  const group = buildFrankfurt(ALTBAU, FAKE, quality);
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
const solids = (mesh: Mesh): Box3[] =>
  (mesh.userData.solids as Box3[] | undefined) ?? [new Box3().setFromObject(mesh, true)];
const shrink = (box: Box3) => box.clone().expandByScalar(-TOUCH);
const pieceOf = (root: Object3D, name: string) => root.getObjectByName(name) as Object3D;

/** World positions of every vertex of an object's visible meshes. */
function vertices(root: Object3D): Vector3[] {
  const out: Vector3[] = [];
  for (const mesh of meshesOf(root)) {
    const position = mesh.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      out.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    }
  }
  return out;
}

function cameraAt(target: readonly [number, number, number], distance: number, aspect: number) {
  const camera = new PerspectiveCamera(VIEW.fovDeg, aspect, VIEW.near, VIEW.far);
  camera.position.set(...orbit(target, distance, VIEW.yaw, VIEW.pitch));
  camera.lookAt(new Vector3(...target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

/** The resting camera and every fly-in, at the phone, tall and desktop aspects. */
function poses() {
  const out: { name: string; camera: PerspectiveCamera; aspect: number; focus: string | null }[] = [];
  for (const aspect of ASPECTS) {
    for (const room of [null, ...ALTBAU.rooms]) {
      const { target, distance } = framing(ALTBAU.bounds, room, aspect);
      out.push({
        name: `${room?.place ?? "overview"} at ${aspect.toFixed(2)}`,
        camera: cameraAt(target, distance, aspect),
        aspect,
        focus: room?.place ?? null,
      });
    }
  }
  return out;
}

/** Convex hull of screen points (monotone chain). */
function hull(points: Vector2[]): Vector2[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Vector2, a: Vector2, b: Vector2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Vector2[]) => {
    const out: Vector2[] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2] as Vector2, out[out.length - 1] as Vector2, q) <= 0) {
        out.pop();
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

const toSegment = (q: Vector2, a: Vector2, b: Vector2) => {
  const ab = b.clone().sub(a);
  const t = ab.lengthSq() === 0 ? 0 : Math.max(0, Math.min(1, q.clone().sub(a).dot(ab) / ab.lengthSq()));
  return q.distanceTo(a.clone().addScaledVector(ab, t));
};
const inside = (q: Vector2, poly: Vector2[]) =>
  poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length] as Vector2;
    return (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) >= 0;
  });

/** Screen distance between two convex outlines: 0 when they overlap. */
function gap(a: Vector2[], b: Vector2[]): number {
  if (a.some((q) => inside(q, b)) || b.some((q) => inside(q, a))) {
    return 0;
  }
  let best = Number.POSITIVE_INFINITY;
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    for (const q of from) {
      for (let i = 0; i < to.length; i++) {
        best = Math.min(best, toSegment(q, to[i] as Vector2, to[(i + 1) % to.length] as Vector2));
      }
    }
  }
  return best;
}

describe("A Sachsenhausen street", () => {
  const group = frankfurt();
  const meshes = meshesOf(group);
  const cafe = ALTBAU.rooms.find((r) => r.place === "cafe") as Room;
  const table = placed.get("tableRound") as Object3D;
  const tableBox = new Box3().setFromObject(table, true);

  it("names every Frankfurt piece, and the street carries them", () => {
    for (const name of PIECES) {
      const piece = pieceOf(group, name);
      expect(piece, name).toBeDefined();
      expect(piece.userData.piece).toEqual({ place: "street", name });
      expect(meshesOf(piece).length, name).toBeGreaterThan(0);
    }
    const street = buildStreet(ALTBAU, FAKE, "high");
    for (const name of PIECES) {
      expect(street.getObjectByName(name), `street has ${name}`).toBeDefined();
    }
  });

  it("writes the street's name and the stop in German, in white on Frankfurt blue and green on yellow", () => {
    expect(STREET_NAME).toBe("Schweizer Straße");
    expect(STOP_NAME).toBe("Haltestelle");
    const texts = new Set<string>();
    group.traverse((o) => {
      if (typeof o.userData.text === "string") {
        texts.add(o.userData.text);
      }
    });
    expect([...texts].sort()).toEqual(["Haltestelle", "Schweizer Straße"]);
    // The street sign's face: mostly blue, with white lettering and border.
    const face = meshesOf(pieceOf(group, "sign-strasse"))
      .flatMap(materialsOf)
      .find((m) => (m as MeshStandardMaterial).map instanceof DataTexture) as MeshStandardMaterial;
    const { data } = (face.map as DataTexture).image as { data: Uint8Array };
    let [blue, white] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i] as number, data[i + 1] as number, data[i + 2] as number];
      if (b > 90 && r < 60 && b > g + 30) {
        blue++;
      } else if (r > 220 && g > 220 && b > 220) {
        white++;
      }
    }
    const texels = data.length / 4;
    expect(blue / texels).toBeGreaterThan(0.55);
    expect(white / texels).toBeGreaterThan(0.1);
  });

  it("keeps them clear of the house, the café plot, the cut face and the street's own pieces", () => {
    const roof = roofExtent(ALTBAU);
    const eave = roofSurface(ALTBAU, building.ridge, roof.x0).inner;
    const [cutL, cutR] = ALTBAU.street.cut;
    const keep = [
      [
        "house",
        new Box3(
          new Vector3(-0.3, -2.5, -ALTBAU.depth - 0.02),
          new Vector3(ALTBAU.width + 0.3, building.ridge + 0.7, 0),
        ),
      ],
      [
        "roof",
        new Box3(new Vector3(roof.x0, eave - 0.1, roof.z0), new Vector3(roof.x1, building.ridge + 0.7, roof.z1)),
      ],
      ["café", new Box3(new Vector3(...cafe.min), new Vector3(...cafe.max))],
      // The notch in front of the house and its cut faces, down to the section's bottom and out past the camera.
      ["cut", new Box3(new Vector3(cutL, -12, 0), new Vector3(cutR, 12, 100))],
    ] as const;
    const street = buildStreet(ALTBAU, FAKE, "high");
    street.updateMatrixWorld(true);
    const others: [string, Box3][] = [];
    for (const name of ["neighbour-left", "neighbour-right", "lamp", "tree-left", "tree-right", "bike-stand"]) {
      for (const mesh of meshesOf(pieceOf(street, name))) {
        for (const box of solids(mesh)) {
          others.push([name, box]);
        }
      }
    }
    const found: string[] = [];
    for (const name of PIECES) {
      for (const mesh of meshesOf(pieceOf(group, name))) {
        for (const solid of solids(mesh)) {
          for (const [what, box] of keep) {
            // The Bembel and its glass stand on the café's table, inside its plot, by design.
            if (what === "café" && (TABLEWARE as readonly string[]).includes(name)) {
              continue;
            }
            if (shrink(solid).intersectsBox(box)) {
              found.push(`${name} ∩ ${what}`);
            }
          }
          for (const [what, box] of others) {
            if (shrink(solid).intersectsBox(box)) {
              found.push(`${name} ∩ ${what}`);
            }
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
                found.add(`${room.place} behind ${hit.object.parent?.name} (${name})`);
              }
            }
          }
        }
      }
    }
    expect([...found]).toEqual([]);
  });

  it("sets the Bembel and the glass on the café table, clear of the laptop and the pole", () => {
    const [px, , pz] = cafe.light;
    const tableRadius = (tableBox.max.x - tableBox.min.x) / 2;
    for (const name of TABLEWARE) {
      const box = new Box3().setFromObject(pieceOf(group, name), true);
      // Standing on the top: its foot on the tabletop, every part within the round top's rim.
      expect(Math.abs(box.min.y - tableBox.max.y), `${name} on the tabletop`).toBeLessThan(0.01);
      for (const v of vertices(pieceOf(group, name)).filter((q) => q.y < box.min.y + 0.02)) {
        expect(Math.hypot(v.x - px, v.z - pz), `${name} within the rim`).toBeLessThan(tableRadius - 0.03);
      }
    }
    // A Bembel is about 25 cm tall; a Gerippter about 12.
    const height = (name: string) => {
      const b = new Box3().setFromObject(pieceOf(group, name), true);
      return b.max.y - b.min.y;
    };
    expect(height("bembel")).toBeGreaterThan(0.2);
    expect(height("bembel")).toBeLessThan(0.28);
    expect(height("glass")).toBeGreaterThan(0.09);
    expect(height("glass")).toBeLessThan(0.15);

    const laptop = placed.get("laptop") as Object3D;
    const tableware = TABLEWARE.flatMap((n) => meshesOf(pieceOf(group, n)));
    const found: string[] = [];
    const ray = new Raycaster();
    for (const { name, camera, aspect, focus } of poses()) {
      if (focus !== null && focus !== "cafe") {
        continue;
      }
      const screen = (v: Vector3) => {
        const n = v.clone().project(camera);
        return new Vector2(((n.x + 1) / 2) * 1000 * aspect, ((1 - n.y) / 2) * 1000);
      };
      const laptopHull = hull(vertices(laptop).map(screen));
      // The pole as seen: from the tabletop up, as wide as it is.
      const r = 0.03;
      const pole = hull(
        [
          [px - r, tableBox.max.y, pz],
          [px + r, tableBox.max.y, pz],
          [px - r, 2.3, pz],
          [px + r, 2.3, pz],
        ].map(([x, y, z]) => screen(new Vector3(x, y, z))),
      );
      for (const piece of TABLEWARE) {
        const own = hull(vertices(pieceOf(group, piece)).map(screen));
        const toLaptop = gap(own, laptopHull);
        const toPole = gap(own, pole);
        if (toLaptop < 6) {
          found.push(`${toLaptop.toFixed(1)} px between ${piece} and laptop (${name})`);
        }
        if (toPole < 6) {
          found.push(`${toPole.toFixed(1)} px between ${piece} and pole (${name})`);
        }
      }
      // And none of the laptop behind them.
      const hidden = vertices(laptop).filter((v) => {
        const to = v.clone().sub(camera.position);
        ray.set(camera.position, to.clone().normalize());
        ray.far = to.length() - 0.01;
        return ray.intersectObjects(tableware, false).length > 0;
      }).length;
      if (hidden > 0) {
        found.push(`${hidden} laptop vertices behind the tableware (${name})`);
      }
    }
    expect(found).toEqual([]);
  });

  it("keeps the street sign clear of the notes beside the house at 1600×1000 at rest", () => {
    // The scene box at 1600×1000 is 702×438 px (measured in the app). A room with a MARGIN on
    // the left stands its note there at its anchor's height (placeNotes: x = house's left −
    // NOTE_GAP − width), at most 9rem (144 px) wide; the tallest note at rest is four rows,
    // 54 px. The sign stays a step (8 px) clear of every such note, so none half-hides it.
    const [w, h] = [702, 438];
    const [noteW, noteH, clearance] = [144, 54, 8];
    const { target, distance } = framing(ALTBAU.bounds, null, w / h);
    const camera = cameraAt(target, distance, w / h);
    const px = (v: Vector3) => {
      const p = v.clone().project(camera);
      return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h] as const;
    };
    // The house's left wall on screen: the rooms' cut faces (z = 0), as the scene reports them.
    const house = ALTBAU.rooms.filter((r) => r.place !== "cafe");
    const left = Math.min(...house.flatMap((r) => [r.min[1], r.max[1]].map((y) => px(new Vector3(r.min[0], y, 0))[0])));
    const sign = new Box3().setFromObject(pieceOf(group, "sign-strasse"), true);
    const corners = [sign.min.x, sign.max.x].flatMap((x) =>
      [sign.min.y, sign.max.y].flatMap((y) => [sign.min.z, sign.max.z].map((z) => px(new Vector3(x, y, z)))),
    );
    const s = {
      x0: Math.min(...corners.map(([x]) => x)),
      x1: Math.max(...corners.map(([x]) => x)),
      y0: Math.min(...corners.map(([, y]) => y)),
      y1: Math.max(...corners.map(([, y]) => y)),
    };
    // On screen at all, in the margin beside the house.
    expect(s.x1).toBeGreaterThan(0);
    expect(s.x1).toBeLessThan(left);
    const hits: string[] = [];
    // The rooms whose notes take the left margin at rest: the Küche (its room is too small for
    // a note) and the Keller. The Wohnzimmer has a left MARGIN too, but its wide room holds its
    // note at rest (underinsured, the only state that shows it, measured in the app).
    const atRest: PlaceId[] = ["kueche", "keller"];
    expect(atRest.every((p) => MARGIN[p] === "left")).toBe(true);
    for (const place of atRest) {
      const room = ALTBAU.rooms.find((r) => r.place === place) as Room;
      const [, ay] = px(new Vector3(...room.note));
      const n = { x0: left - NOTE_GAP - noteW, x1: left - NOTE_GAP, y0: ay - noteH / 2, y1: ay + noteH / 2 };
      const apart = Math.max(n.x0 - s.x1, s.x0 - n.x1, n.y0 - s.y1, s.y0 - n.y1);
      if (apart < clearance) {
        hits.push(
          `${place}: ${apart.toFixed(1)} px (sign y ${s.y0.toFixed(1)}–${s.y1.toFixed(1)}, note y ${n.y0.toFixed(1)}–${n.y1.toFixed(1)})`,
        );
      }
    }
    expect(hits).toEqual([]);
  });

  it("uses no transmission and no normalMap on the low tier", () => {
    const low = meshesOf(frankfurt("low")).flatMap(materialsOf);
    expect(low.length).toBeGreaterThan(0);
    for (const m of low) {
      expect((m as MeshStandardMaterial).normalMap ?? null, m.name).toBeNull();
      expect(m instanceof MeshPhysicalMaterial && m.transmission > 0, m.name).toBe(false);
    }
  });

  it("lights the kiosk's hatch no brighter than a lit room's window", () => {
    const lit = roomLightParams("good", 1).glow;
    const glowing = meshes
      .flatMap(materialsOf)
      .filter((m) => m instanceof MeshStandardMaterial && m.emissive.getHex() !== 0) as MeshStandardMaterial[];
    expect(
      meshesOf(pieceOf(group, "kiosk")).some((m) => materialsOf(m).some((x) => glowing.includes(x as never))),
    ).toBe(true);
    for (const m of glowing) {
      expect(m.emissiveIntensity, m.name).toBeLessThanOrEqual(lit);
    }
  });

  it("lays the rails flush in the road, either side of the cut", () => {
    const box = new Box3().setFromObject(pieceOf(group, "rails"), true);
    expect(box.max.y).toBeGreaterThan(-ALTBAU.street.drop);
    expect(box.max.y).toBeLessThan(-ALTBAU.street.drop + 0.01);
    const roadNear = ALTBAU.street.pavement + ALTBAU.street.kerb;
    expect(box.min.z).toBeGreaterThan(roadNear);
    expect(box.max.z).toBeLessThan(roadNear + ALTBAU.street.road);
  });
});

describe("The neighbours' trim", () => {
  it("is Main sandstone: the sandstone texture, tinted red", () => {
    const street = buildStreet(ALTBAU, {}, "high");
    const trim = meshesOf(pieceOf(street, "neighbour-left"))
      .flatMap(materialsOf)
      .filter((m) => m.userData.texture === "sandstone") as MeshStandardMaterial[];
    expect(trim.length).toBeGreaterThan(0);
    for (const m of trim) {
      const hsl = { h: 0, s: 0, l: 0 };
      m.color.getHSL(hsl, SRGBColorSpace);
      // Red: hue within 15° of red, clearly saturated, and still dark enough to stay in the dusk.
      expect(Math.min(hsl.h, 1 - hsl.h) * 360, m.name).toBeLessThan(15);
      expect(hsl.s, m.name).toBeGreaterThan(0.35);
      expect(hsl.l, m.name).toBeLessThan(0.36);
    }
  });
});
