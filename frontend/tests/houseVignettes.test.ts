/**
 * The cellar's flood, built headless (geometry and materials, no renderer) and played step by
 * step. With the street's drain in, sewer water rises up the house connection and out of the
 * floor drain before the floor floods; in an insured cellar the backflow valve holds. Without a
 * drain (street not loaded, or its chunk missing) the flood plays exactly as it always has.
 */
import { readFileSync } from "node:fs";
import { Box3, type Mesh, type Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ALTBAU } from "../src/kernel/houseLayout";
import { buildHouse } from "../src/ui/house3d/building";
import { furnish, furnitureFrom } from "../src/ui/house3d/furnish";
import { buildSection } from "../src/ui/house3d/section";
import type { DrainPath } from "../src/ui/house3d/types";
import { actorFor, VIGNETTE_MS } from "../src/ui/house3d/vignettes";

const file = readFileSync(new URL("../public/house/furniture.glb", import.meta.url));
const models = furnitureFrom(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const { drain, group: section } = buildSection(ALTBAU, {}, "high");
/** The scene sampled every 1/120 of its run (20 ms). */
const STEPS = 120;

function keller(ctx: { drain?: DrainPath } = {}) {
  const building = buildHouse(ALTBAU);
  const rig = building.rigs.get("keller");
  if (rig === undefined) {
    throw new Error("no keller");
  }
  const placed = furnish(rig, models);
  const context = Object.assign(ctx, { layout: ALTBAU, ridge: building.ridge, placed });
  const actor = actorFor(rig, context);
  let flood: Object3D | undefined;
  rig.group.traverse((o) => {
    if ((o.userData.piece as { name?: string } | undefined)?.name === "flood") {
      flood = o;
    }
  });
  if (flood === undefined) {
    throw new Error("no flood");
  }
  const surface = flood.children[0] as Mesh;
  const floor = rig.room.min[1] + 0.02;
  const shown = (o: Object3D): boolean => o.visible && (o.parent === null || shown(o.parent));
  /** The pipe water's visible meshes, in world space. */
  const pipe = () => {
    building.root.updateMatrixWorld(true);
    const meshes: Mesh[] = [];
    rig.group.traverse((o) => {
      if (o.name === "drain-water" && shown(o)) {
        meshes.push(o as Mesh);
      }
    });
    const box = new Box3();
    for (const m of meshes) {
      box.expandByObject(m, true);
    }
    return { visible: meshes.length > 0 && !box.isEmpty(), box };
  };
  const visible = () => {
    building.root.updateMatrixWorld(true);
    const out: Mesh[] = [];
    rig.group.traverse((o) => {
      if (o.name === "drain-water" && shown(o)) {
        out.push(o as Mesh);
      }
    });
    return out;
  };
  /** The pipe water drawn on the section's cut face (the bore and the drop). */
  const cut = () => visible().filter((m) => new Box3().expandByObject(m, true).min.z >= drain.cut.z);
  /** Water out of the floor drain: drawn at the drain, on the cellar floor. */
  const well = () => {
    const at = drain.points[0] as Vector3;
    return visible().some((m) => {
      const b = new Box3().expandByObject(m, true);
      return b.containsPoint(new Vector3(at.x, b.min.y, at.z)) && Math.abs(b.min.y - at.y) < 0.05;
    });
  };
  /** How far up the drop the water stands, in metres. */
  const dropHeight = () => {
    const strip = cut().find((m) => m.userData.drop === true);
    return strip === undefined ? 0 : new Box3().expandByObject(strip, true).max.y - drain.cut.drop[0];
  };
  /** How high the floor water stands, in metres (0 when none is drawn). */
  const depth = () => (shown(surface) ? surface.position.y - floor : 0);
  return { rig, actor, pipe, depth, flood, surface, placed, visible, cut, well, dropHeight };
}

/** First progress (in steps) at which `test` holds, or Infinity. */
function first(play: (p: number) => void, test: () => boolean): number {
  for (let i = 0; i < STEPS; i++) {
    play(i / STEPS);
    if (test()) {
      return i;
    }
  }
  return Number.POSITIVE_INFINITY;
}

describe("the cellar floods from the drain", () => {
  it("with a drain, an uncovered cellar's flood first rises in the pipe, then from the floor drain", () => {
    const k = keller({ drain });
    k.actor.show(true);
    const play = (p: number) => k.actor.play(p);
    // Up the sewer and the drop on the section's face, then out of the floor drain, then the floor.
    const cutAt = first(play, () => k.cut().length > 0);
    const wellAt = first(play, () => k.well());
    const floorAt = first(play, () => k.depth() > 0.005);
    expect(cutAt).toBeLessThan(wellAt);
    expect(wellAt).toBeLessThan(floorAt);
    // The climb up the drop is seen: it takes a good part of a second.
    const dropStart = first(play, () => k.cut().some((m) => m.name === "drain-water" && m.userData.drop === true));
    const dropFull = first(play, () => k.dropHeight() > 0.99 * (drain.cut.drop[1] - drain.cut.drop[0]));
    expect(((dropFull - dropStart) / STEPS) * VIGNETTE_MS).toBeGreaterThan(300);
    // The floor water is full before the scene ends.
    expect(first(play, () => k.depth() > 0.2)).toBeLessThan(STEPS);
    // At the end the pipe water sinks back over the last frames rather than vanishing in one.
    k.actor.play(0.85);
    const late = k.dropHeight();
    k.actor.play(0.7);
    expect(late).toBeLessThan(k.dropHeight());
    k.actor.play(0.95);
    expect(k.cut().length).toBeGreaterThan(0);
    k.actor.play(0.999);
    expect(k.pipe().visible).toBe(false);
    // At rest no pipe water is drawn, and the still flood stands as before.
    k.actor.end();
    expect(k.pipe().visible).toBe(false);
    expect(k.depth()).toBeGreaterThan(0.1);
  });

  it("draws the water in the pipe, as the section draws it: on the cut face, inside the drop's stoneware", () => {
    const k = keller({ drain });
    k.actor.show(true);
    k.actor.play(0.6);
    const drop = new Box3();
    section.updateMatrixWorld(true);
    section.traverse((o) => {
      if (o.name === "sewer-drop") {
        drop.expandByObject(o, true);
      }
    });
    const strip = k.cut().find((m) => m.userData.drop === true);
    expect(strip).toBeDefined();
    const box = new Box3().expandByObject(strip as Mesh, true);
    // Inside the ink lines on the drop's edges (each a rim of 0.03 m straddling the edge) ...
    expect(box.min.x).toBeGreaterThanOrEqual(drop.min.x + 0.03 - 1e-6);
    expect(box.max.x).toBeLessThanOrEqual(drop.max.x - 0.03 + 1e-6);
    expect(box.min.y).toBeGreaterThanOrEqual(drop.min.y - 1e-6);
    expect(box.max.y).toBeLessThanOrEqual(drop.max.y + 1e-6);
    // ... and flat on the face, just in front of it, never standing proud of it.
    expect(box.min.z).toBeGreaterThan(drop.max.z);
    expect(box.max.z - box.min.z).toBeLessThan(1e-6);
    expect(box.min.z - drop.max.z).toBeLessThan(0.005);
    // Nothing of it is drawn on the buried run, between the face and the house.
    for (const m of k.visible()) {
      const b = new Box3().expandByObject(m, true);
      expect(b.min.z >= drain.cut.z || b.max.z < 0).toBe(true);
    }
  });

  it("a covered cellar's valve holds", () => {
    const k = keller({ drain });
    k.actor.show(false);
    let seen = false;
    for (let i = 0; i <= STEPS; i++) {
      k.actor.play(Math.min(i / STEPS, 0.999));
      // The floor stays dry and nothing comes out of the floor drain.
      expect(k.depth()).toBe(0);
      expect(k.well()).toBe(false);
      seen ||= k.cut().length > 0;
      // The water never shows inside the house.
      for (const m of k.visible()) {
        expect(new Box3().expandByObject(m, true).min.z).toBeGreaterThanOrEqual(drain.cut.z);
      }
    }
    // The valve sits on the buried run, between the cut face and the house: water it holds
    // shows up to the top of the drop, and no further.
    expect(drain.valve.z).toBeGreaterThan(0);
    expect(drain.valve.z).toBeLessThan(drain.cut.z);
    // It came up from the sewer, stood in the drop and sank back.
    expect(seen).toBe(true);
    k.actor.play(0.6);
    expect(k.dropHeight()).toBeGreaterThan(0.99 * (drain.cut.drop[1] - drain.cut.drop[0]));
    k.actor.play(0.999);
    expect(k.pipe().visible).toBe(false);
    k.actor.end();
    expect(k.pipe().visible).toBe(false);
    expect(k.depth()).toBe(0);
  });

  it("takes a drain that arrives after the cellar was built, from the next scene on", () => {
    const ctx: { drain?: DrainPath } = {};
    const k = keller(ctx);
    k.actor.show(true);
    k.actor.play(0.1);
    expect(k.pipe().visible).toBe(false);
    // Mid-scene, the scene plays on as it began ...
    ctx.drain = drain;
    k.actor.play(0.2);
    expect(k.pipe().visible).toBe(false);
    // ... and the next scene comes up the drain.
    k.actor.end();
    k.actor.play(0.1);
    expect(k.pipe().visible).toBe(true);
  });

  it("without a drain, the flood is unchanged", () => {
    const record = (danger: boolean) => {
      const k = keller();
      const before = k.rig.group.children.length;
      k.actor.show(danger);
      const r = (n: number) => Math.round(n * 1e4) / 1e4;
      const state = () => {
        const out: (number | boolean)[] = [k.flood.visible, r(k.surface.position.y)];
        const edge = k.flood.children[1] as Mesh;
        out.push(r(edge.scale.y), r(edge.position.y));
        const pos = k.surface.geometry.getAttribute("position");
        out.push(r(pos.getY(0)), r(pos.getY(37)), r(pos.getY(pos.count - 1)));
        for (const name of ["cardboardBoxClosed", "cardboardBoxOpen"]) {
          const o = k.placed.get(name);
          if (o !== undefined) {
            out.push(r(o.position.y), r(o.rotation.x), r(o.rotation.y), r(o.rotation.z));
          }
        }
        return out;
      };
      const frames = [state()];
      for (const p of [0, 0.05, 0.2, 0.35, 0.5, 0.6, 0.7, 0.8, 0.9, 0.99]) {
        k.actor.play(p);
        frames.push(state());
      }
      k.actor.end();
      frames.push(state());
      expect(k.pipe().visible).toBe(false);
      expect(k.rig.group.children.length).toBe(before);
      return frames;
    };
    expect(record(true)).toMatchSnapshot("uncovered");
    expect(record(false)).toMatchSnapshot("covered");
  });
});
