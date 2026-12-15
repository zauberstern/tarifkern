/**
 * The cellar's flood, built headless (geometry and materials, no renderer) and played step by
 * step. With the street's drain in, sewer water rises up the house connection and out of the
 * floor drain before the floor floods; in an insured cellar the backflow valve holds. Without a
 * drain (street not loaded, or its chunk missing) the flood plays exactly as it always has.
 */
import { readFileSync } from "node:fs";
import { Box3, type Mesh, type Object3D, type Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ALTBAU } from "../src/kernel/houseLayout";
import { buildHouse } from "../src/ui/house3d/building";
import { furnish, furnitureFrom } from "../src/ui/house3d/furnish";
import { buildSection } from "../src/ui/house3d/section";
import type { DrainPath } from "../src/ui/house3d/types";
import { actorFor, VIGNETTE_MS } from "../src/ui/house3d/vignettes";

const file = readFileSync(new URL("../public/house/furniture.glb", import.meta.url));
const models = furnitureFrom(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const { drain } = buildSection(ALTBAU, {}, "high");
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
  /** How high the floor water stands, in metres (0 when none is drawn). */
  const depth = () => (shown(surface) ? surface.position.y - floor : 0);
  return { rig, actor, pipe, depth, flood, surface, placed };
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
    const pipeAt = first(play, () => k.pipe().visible);
    const floorAt = first(play, () => k.depth() > 0.005);
    // The pipe water reaches the floor drain (in the cellar, behind the house front) ...
    const drainTop = drain.points[0] as Vector3;
    const reached = first(play, () => {
      const { visible, box } = k.pipe();
      return visible && box.min.z <= drainTop.z + 0.05 && box.max.y >= drainTop.y - 0.05;
    });
    expect(pipeAt).toBeLessThan(floorAt);
    expect(reached).toBeLessThanOrEqual(floorAt);
    // ... and the floor water is full before the scene ends: all of it inside VIGNETTE_MS.
    const full = first(play, () => k.depth() > 0.1);
    expect(full).toBeLessThan(STEPS);
    expect((full / STEPS) * VIGNETTE_MS).toBeLessThan(VIGNETTE_MS);
    // While it plays, the pipe stays full.
    k.actor.play(0.9);
    expect(k.pipe().visible).toBe(true);
    // At rest no pipe water is drawn, and the still flood stands as before.
    k.actor.end();
    expect(k.pipe().visible).toBe(false);
    expect(k.depth()).toBeGreaterThan(0.1);
  });

  it("a covered cellar's valve holds", () => {
    const k = keller({ drain });
    k.actor.show(false);
    let furthest = Number.POSITIVE_INFINITY;
    let seen = false;
    for (let i = 0; i <= STEPS; i++) {
      k.actor.play(Math.min(i / STEPS, 0.999));
      expect(k.depth()).toBe(0);
      const { visible, box } = k.pipe();
      if (visible) {
        seen = true;
        furthest = Math.min(furthest, box.min.z);
      }
    }
    // The water came up from the sewer and stood at the valve, never past it into the house.
    expect(seen).toBe(true);
    expect(furthest).toBeLessThanOrEqual(drain.valve.z + 0.05);
    expect(furthest).toBeGreaterThanOrEqual(drain.valve.z - 0.13);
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
