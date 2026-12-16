/**
 * The street's building blocks: boxes and placed geometry gathered per material and merged into
 * one mesh each (a handful of draw calls), named pieces, and plain materials. Shared by the street
 * and the ground in section below it.
 */
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
} from "three";
import { type TextureName, worldUv } from "./textures";

export type V3 = readonly [number, number, number];
/** Materials per box face, in BoxGeometry order: px, nx, py, ny, pz, nz. */
export type Faces = Material | readonly Material[];
const isList = (faces: Faces): faces is readonly Material[] => Array.isArray(faces);

/** A plain material; `texture` names the map it takes once textures are loaded (see dressHouse). */
export const standard = (color: string, roughness = 0.9, metalness = 0, texture?: TextureName) => {
  const material = new MeshStandardMaterial({ color: new Color(color), roughness, metalness });
  if (texture !== undefined) {
    material.userData.texture = texture;
  }
  return material;
};

/** A small, repeatable wobble in -1..1, so trees and roofs differ without randomness. */
export const wobble = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

/**
 * Geometry gathered per material and merged into one mesh each. Boxes are given by corners in
 * world metres; their UVs run in metres like the house's, so the textures keep their scale.
 */
export class Batch {
  private readonly parts = new Map<Material, BufferGeometry[]>();
  private readonly solids: Box3[] = [];

  /** `ownUv`: keep the box's own 0..1 UVs on each face (for a map drawn per pane), not metres. */
  box(min: V3, max: V3, faces: Faces, ownUv = false): this {
    const geometry = new BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    geometry.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    this.solids.push(new Box3().setFromArray([...min, ...max]));
    return this.gather(geometry, faces, ownUv);
  }

  /** Any geometry already placed in the world, as one solid (its bounding box); `ownUv` as for boxes. */
  add(geometry: BufferGeometry, faces: Faces, ownUv = false): this {
    geometry.computeBoundingBox();
    this.solids.push((geometry.boundingBox as Box3).clone());
    return this.gather(geometry, faces, ownUv);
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
 * The three window axes of a neighbour's facade from x0 to x1, left to right; the middle one is
 * its front door. Shared, so what hangs over a door finds it.
 */
export const facadeAxes = (x0: number, x1: number): readonly [number, number, number] => [
  x0 + (x1 - x0) / 6,
  x0 + (x1 - x0) / 2,
  x0 + ((x1 - x0) * 5) / 6,
];

/** A named piece of the street (`userData.piece`, as the house's pieces are named). */
export function piece(name: string, ...children: Mesh[]): Group {
  const g = new Group();
  g.name = name;
  g.userData.piece = { place: "street", name };
  if (children.length > 0) {
    g.add(...children);
  }
  return g;
}
