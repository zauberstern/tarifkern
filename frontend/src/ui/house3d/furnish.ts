/**
 * Furniture from the packed Kenney models (CC0), placed per the layout, each room with its
 * own material clones so its lamp lights only its own things; plus the bicycle, built in
 * code in the same style because the kit has none.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  TorusGeometry,
  Vector3,
} from "three";
import type { RoomRig } from "./building";
import { type GlbMaterial, parseGlb } from "./glb";

/** Fetches and builds the packed furniture. */
export async function loadFurniture(url: string): Promise<Map<string, Object3D>> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`furniture: ${response.status}`);
  }
  return furnitureFrom(await response.arrayBuffer());
}

/** Builds the packed furniture from the file's bytes: one Group per model, materials shared by name. */
export function furnitureFrom(buffer: ArrayBuffer): Map<string, Object3D> {
  const shared = new Map<string, MeshStandardMaterial>();
  const materialFor = (m: GlbMaterial) => {
    const known = shared.get(m.name);
    if (known !== undefined) {
      return known;
    }
    const made = new MeshStandardMaterial({
      name: m.name,
      color: new Color().setRGB(m.color[0], m.color[1], m.color[2]),
      roughness: m.roughness,
      metalness: m.metalness,
      transparent: m.blend,
      opacity: m.color[3],
      depthWrite: !m.blend,
    });
    if (m.emissive !== null) {
      made.emissive.setRGB(...m.emissive);
    }
    shared.set(m.name, made);
    return made;
  };
  const models = new Map<string, Object3D>();
  for (const model of parseGlb(buffer)) {
    const group = new Group();
    group.name = model.name;
    for (const part of model.parts) {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(part.positions, 3));
      geometry.setAttribute("normal", new BufferAttribute(part.normals, 3));
      geometry.setIndex(new BufferAttribute(part.indices, 1));
      group.add(new Mesh(geometry, materialFor(part.material)));
    }
    models.set(model.name, group);
  }
  return models;
}

const materialsOf = (mesh: Mesh): Material[] => ([] as Material[]).concat(mesh.material);

/** Places the room's furniture; lamp shades join the room's glowing materials. */
export function furnish(rig: RoomRig, models: ReadonlyMap<string, Object3D>): Map<string, Object3D> {
  const placed = new Map<string, Object3D>();
  for (const item of rig.room.furniture) {
    const source = models.get(item.model);
    if (source === undefined) {
      continue;
    }
    const copy = source.clone(true);
    copy.position.set(...item.at);
    copy.rotation.y = item.rotY;
    copy.userData.piece = { place: rig.room.place, name: item.model };
    copy.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) {
        return;
      }
      const own = materialsOf(mesh).map((m) => rig.own(m));
      mesh.material = own.length === 1 ? (own[0] as Material) : own;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      for (const m of own) {
        if (m.name === "lamp" && !rig.glows.includes(m as MeshStandardMaterial)) {
          rig.glows.push(m as MeshStandardMaterial);
        }
      }
    });
    rig.group.add(copy);
    placed.set(item.model, copy);
  }
  return placed;
}

/** A city bike in the kit's palette: red frame, dark wheels, cream saddle. Faces +x. */
export function bicycle(own: (m: Material) => Material): Group {
  const bike = new Group();
  bike.userData.piece = { place: "flur", name: "bike" };
  const frame = own(new MeshStandardMaterial({ color: "#b8543f", roughness: 0.5, metalness: 0.2 }));
  const dark = own(new MeshStandardMaterial({ color: "#2f3735", roughness: 0.6, metalness: 0.4 }));
  const cream = own(new MeshStandardMaterial({ color: "#ece6da", roughness: 0.8 }));
  const r = 0.34;
  for (const x of [-0.55, 0.55]) {
    const wheel = new Mesh(new TorusGeometry(r, 0.03, 8, 32), dark);
    wheel.position.set(x, r, 0);
    bike.add(wheel);
  }
  const tube = (ax: number, ay: number, bx: number, by: number, mat: Material, radius = 0.025) => {
    const length = Math.hypot(bx - ax, by - ay);
    const m = new Mesh(new CylinderGeometry(radius, radius, length, 8), mat);
    m.position.set((ax + bx) / 2, (ay + by) / 2, 0);
    m.rotation.z = Math.atan2(by - ay, bx - ax) - Math.PI / 2;
    bike.add(m);
  };
  const crank = [-0.05, r] as const;
  const seat = [-0.18, 0.86] as const;
  const head = [0.38, 0.84] as const;
  tube(-0.55, r, ...crank, frame);
  tube(-0.55, r, ...seat, frame);
  tube(...crank, ...seat, frame);
  tube(...crank, ...head, frame);
  tube(...seat, ...head, frame);
  tube(...head, 0.55, r, frame);
  tube(head[0], head[1], 0.34, 1.0, dark);
  const bar = new Mesh(new CylinderGeometry(0.02, 0.02, 0.5, 8), dark);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(0.34, 1.0, 0);
  const saddle = new Mesh(new BoxGeometry(0.24, 0.05, 0.12), cream);
  saddle.position.set(seat[0] - 0.02, seat[1] + 0.05, 0);
  bike.add(bar, saddle);
  // A side stand from the crank down to the floor, splayed toward the back.
  const foot = new Vector3(-0.2, -r - 0.03, -0.16);
  const stand = new Mesh(new CylinderGeometry(0.015, 0.015, foot.length(), 6), dark);
  stand.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), foot.clone().normalize());
  stand.position.set(crank[0] + foot.x / 2, crank[1] + foot.y / 2, foot.z / 2);
  bike.add(stand);
  // Tyres touch the floor: the tube's thickness lifts everything.
  for (const part of bike.children) {
    part.position.y += 0.03;
  }
  bike.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return bike;
}
