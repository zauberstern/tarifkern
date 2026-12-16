/**
 * Each room's danger, shown still when the room is not insured, and played as a short
 * scene when the room is opened or a simulated claim lands there. Everything is built from
 * simple shapes in the house palette; particles come from a fixed seed so every run and
 * every rendered still is the same.
 */
import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import { ROOF_THICK, type RoomRig, rightSlope, roofExtent, TILE } from "./building";
import { bicycle } from "./furnish";
import { waterLook } from "./looks";
import type { Quality } from "./quality";
import { ease } from "./tween";
import type { DrainPath, SceneLayout } from "./types";

export const VIGNETTE_MS = 2400;

export type Actor = {
  /**
   * The still state: the danger visible (not insured) or not. `absent`: the household does
   * not have this (no bike in the hall, no laptop on the café table); the room stays quiet.
   */
  show(danger: boolean, absent?: boolean): void;
  /** The scene at progress 0..1. */
  play(progress: number): void;
  /** Back to the still state after a scene. */
  end(): void;
  /** The rendering tier changed (water refracts only above low). */
  quality?(q: Quality): void;
};

type Context = {
  layout: SceneLayout;
  ridge: number;
  placed: ReadonlyMap<string, Object3D>;
  /** The tier at build time; later changes come through `Actor.quality`. Default high. */
  quality?: Quality;
  /**
   * The street's drain, once the street is in: read as a scene starts, so it may arrive after
   * the cellar was built. Without it the flood simply rises in the cellar.
   */
  readonly drain?: DrainPath | undefined;
};

/** A small fixed-seed generator, so particles look the same every time. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return s / 4_294_967_296;
  };
}

/** A puddle: the flood's colour, plain alpha (too small to be worth a refraction pass). */
const water = () => {
  const w = waterLook("low");
  return new MeshStandardMaterial({
    color: w.color,
    roughness: w.roughness,
    transparent: true,
    opacity: w.opacity,
    depthWrite: false,
  });
};
const glow = (color: string) =>
  new MeshBasicMaterial({
    color: new Color(color),
    transparent: true,
    opacity: 0.9,
    blending: AdditiveBlending,
    depthWrite: false,
  });
/** How far progress `p` is through the stretch from `from` to `to`, as 0..1. */
const progressIn = (p: number, from: number, to: number) => Math.min(1, Math.max(0, (p - from) / (to - from)));

function points(count: number, size: number, color: string): Points<BufferGeometry, PointsMaterial> {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
  const p = new Points(
    geometry,
    new PointsMaterial({ color, size, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  p.visible = false;
  p.frustumCulled = false;
  return p;
}

function roofActor(rig: RoomRig, ctx: Context): Actor {
  const group = new Group();
  const [ax] = rig.room.anchor;
  const slope = rightSlope(ctx.layout, ctx.ridge);
  const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), slope.angle);
  const up = new Vector3(0, 1, 0);
  // Resting on the tile battens (gap 0.02, height 0.06): half a tile above their tops.
  const lift = ROOF_THICK + 0.08 + 0.025;
  const eave = (roofExtent(ctx.layout).x1 - ctx.layout.width / 2) / slope.down.x;
  const tiles: Mesh[] = [];
  const tileMat = new MeshStandardMaterial({ color: TILE, roughness: 0.8 });
  for (let i = 0; i < 5; i++) {
    const t = new Mesh(new BoxGeometry(0.32, 0.05, 0.42), tileMat);
    t.castShadow = true;
    t.userData.piece = { place: rig.room.place, name: `tile-${i}` };
    t.userData.along = (ax - 1.0 + i * 0.5 - ctx.layout.width / 2) / slope.down.x;
    // Near the roof's front edge, where the resting camera sees them on the slope; turned, a
    // tile reaches 0.27 m from its centre, so it stays that far inside the front overhang.
    t.userData.z = roofExtent(ctx.layout).z1 - 0.27 - (i % 2) * 0.24;
    tiles.push(t);
    group.add(t);
  }
  /** Each tile slid `slide` metres down the slope and turned in its plane; past the eave it falls. */
  const loosen = (slide: number, turn: number) => {
    tiles.forEach((t, i) => {
      const along = (t.userData.along as number) + slide * (1 + i * 0.35);
      // Laid tiles are the roof itself: only loose ones are drawn.
      t.visible = slide > 0;
      const on = Math.min(along, eave);
      const over = Math.max(0, along - eave);
      t.position
        .copy(slope.top)
        .addScaledVector(slope.down, on)
        .addScaledVector(slope.normal, lift)
        .add(new Vector3(over * 0.6, -over * over * 1.5, 0));
      t.position.z = t.userData.z as number;
      t.quaternion
        .copy(tilt)
        .multiply(new Quaternion().setFromAxisAngle(up, turn * (0.6 + i * 0.3) * (i % 2 ? -1 : 1)));
      if (over > 0) {
        t.rotateZ(-over * 1.2);
      }
    });
  };
  const rain = new LineSegments(
    new BufferGeometry(),
    new LineBasicMaterial({ color: "#9fb8d6", transparent: true, opacity: 0.6 }),
  );
  const rand = seeded(11);
  const drops = Array.from({ length: 70 }, () => [
    rig.room.min[0] + rand() * (rig.room.max[0] - rig.room.min[0]),
    rand(),
    rig.room.min[2] + rand() * (-rig.room.min[2] - 0.4),
  ]);
  rain.visible = false;
  rain.frustumCulled = false;
  group.add(rain);
  rig.group.add(group);
  let danger = false;
  return {
    show(on) {
      danger = on;
      loosen(on ? 0.25 : 0, on ? 1 : 0);
    },
    play(p) {
      const k = ease(progressIn(p, 0, 0.75));
      loosen(0.25 + k * (eave + 1.2), 1 + k * 0.8);
      rain.visible = p > 0.25 && p < 0.98;
      const top = rig.room.max[1];
      const fall = (p * 3) % 1;
      const pos: number[] = [];
      for (const [x, phase, z] of drops) {
        const y = top - (((phase as number) + fall) % 1) * (top - rig.room.min[1]);
        pos.push(x as number, y, z as number, (x as number) + 0.02, y - 0.25, z as number);
      }
      rain.geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
    },
    end() {
      rain.visible = false;
      loosen(danger ? 0.25 : 0, danger ? 1 : 0);
    },
  };
}

function doorActor(rig: RoomRig): Actor {
  const [ax, , az] = rig.room.anchor;
  const hinge = new Group();
  hinge.position.set(ax - 0.55, 0, az + 0.06);
  const wood = new MeshStandardMaterial({ color: "#f2eee6", roughness: 0.6 });
  const leaf = new Group();
  const parts = [
    [0, 0, 0.06, 2.18],
    [1.04, 0, 1.1, 2.18],
    [0, 2.12, 1.1, 2.18],
    [0, 0, 1.1, 0.4],
    [0.52, 0.4, 0.58, 2.12],
  ] as const;
  for (const [x0, y0, x1, y1] of parts) {
    const m = new Mesh(new BoxGeometry(x1 - x0, y1 - y0, 0.06), wood);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    m.castShadow = true;
    leaf.add(m);
  }
  const pane = new MeshStandardMaterial({
    color: "#22314a",
    roughness: 0.1,
    emissive: new Color("#ffc98a"),
    emissiveIntensity: 0,
  });
  rig.glows.push(pane);
  const glass = new Mesh(new BoxGeometry(1.0, 1.72, 0.02), pane);
  glass.position.set(0.55, 1.26, 0);
  leaf.add(glass);
  hinge.add(leaf);
  const torch = new Mesh(new ConeGeometry(0.7, 2.6, 24, 1, true), glow("#fff1c4"));
  (torch.material as MeshBasicMaterial).opacity = 0;
  // Hidden while idle: the AO pass draws even fully transparent meshes.
  torch.visible = false;
  torch.rotation.x = Math.PI / 2;
  torch.position.set(ax, 1.2, az + 1.5);
  rig.group.add(hinge, torch);
  let danger = false;
  return {
    show(on) {
      danger = on;
      hinge.rotation.y = on ? -0.55 : 0;
    },
    play(p) {
      hinge.rotation.y =
        -1.35 * ease(progressIn(p, 0.05, 0.35)) - Math.sin(p * 40) * 0.03 * (1 - progressIn(p, 0.05, 0.4));
      (torch.material as MeshBasicMaterial).opacity = 0.22 * Math.sin(Math.PI * progressIn(p, 0.3, 1));
      torch.visible = p > 0.3;
      torch.rotation.z = Math.sin(p * 9) * 0.35;
    },
    end() {
      (torch.material as MeshBasicMaterial).opacity = 0;
      torch.visible = false;
      hinge.rotation.y = danger ? -0.55 : 0;
    },
  };
}

function fireActor(rig: RoomRig): Actor {
  const [ax, ay, az] = rig.room.anchor;
  const fire = new Group();
  fire.position.set(ax, ay, az);
  fire.userData.piece = { place: rig.room.place, name: "fire" };
  const pan = new Mesh(
    new SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new MeshStandardMaterial({ color: "#2f3735", metalness: 0.6, roughness: 0.4 }),
  );
  // A bowl standing on the hob: the lower half of a sphere, seen from inside too.
  (pan.material as MeshStandardMaterial).side = DoubleSide;
  pan.position.y = 0.2;
  fire.add(pan);
  const flames = [glow("#ff8a3d"), glow("#ffd27a")].map((m, i) => {
    const f = new Mesh(new ConeGeometry(0.16 - i * 0.06, 0.5 - i * 0.18, 12), m);
    f.position.y = 0.32;
    fire.add(f);
    return f;
  });
  const smoke = Array.from({ length: 6 }, (_, i) => {
    const s = new Mesh(
      new SphereGeometry(0.18, 10, 8),
      new MeshStandardMaterial({ color: "#4a4643", transparent: true, opacity: 0, depthWrite: false }),
    );
    s.userData.offset = i / 6;
    fire.add(s);
    return s;
  });
  rig.group.add(fire);
  const power = rig.uniforms.uRoomPower;
  const tint = rig.uniforms.uRoomColor;
  const saved = { power: 0, color: new Color() };
  let danger = false;
  const flame = (size: number, t: number) => {
    flames.forEach((f, i) => {
      f.visible = size > 0;
      const flicker = 1 + Math.sin(t * 31 + i) * 0.12 + Math.sin(t * 53) * 0.08;
      f.scale.set(size, size * flicker, size);
      f.position.y = 0.2 + 0.12 * size * flicker;
    });
  };
  return {
    show(on) {
      danger = on;
      fire.visible = on;
      flame(on ? 0.75 : 0, 0);
      for (const s of smoke) {
        (s.material as MeshStandardMaterial).opacity = 0;
        s.visible = false;
      }
    },
    play(p) {
      if (p === 0 || saved.power === 0) {
        saved.power = power.value;
        saved.color.copy(tint.value);
      }
      fire.visible = true;
      const size = 0.75 + ease(progressIn(p, 0, 0.5)) * 2.5 - ease(progressIn(p, 0.85, 1)) * 2.5;
      flame(size, p * 10);
      power.value = saved.power + 1.6 * size * (0.85 + Math.sin(p * 70) * 0.15);
      tint.value.copy(saved.color).lerp(new Color("#ff7a2e"), Math.min(1, size / 2));
      for (const s of smoke) {
        const k = ((s.userData.offset as number) + p * 1.6) % 1;
        s.visible = p > 0.1 && p < 0.98;
        s.position.set(Math.sin(k * 7) * 0.2, 0.5 + k * 1.4, 0.1);
        s.scale.setScalar(0.6 + k * 1.8);
        (s.material as MeshStandardMaterial).opacity =
          0.55 * Math.sin(Math.PI * k) * progressIn(p, 0.1, 0.3) * (1 - progressIn(p, 0.9, 1));
      }
    },
    end() {
      power.value = saved.power;
      tint.value.copy(saved.color);
      saved.power = 0;
      this.show(danger);
    },
  };
}

function bikeActor(rig: RoomRig): Actor {
  const bike = bicycle(rig.own);
  const [ax, ay, az] = rig.room.anchor;
  bike.position.set(ax, ay, az);
  // Leaning a little onto its stand.
  bike.rotation.x = -0.06;
  rig.group.add(bike);
  let danger = false;
  let gone = false;
  return {
    show(on, absent = false) {
      danger = on;
      gone = absent;
      bike.visible = !on && !absent;
      bike.position.x = ax;
      bike.scale.setScalar(1);
    },
    play(p) {
      bike.visible = !gone && p < 0.82;
      const move = ease(progressIn(p, 0.15, 0.8));
      bike.position.x = ax + move * 1.15;
      bike.scale.setScalar(1 - progressIn(p, 0.6, 0.82) * 0.9);
    },
    end() {
      this.show(danger, gone);
    },
  };
}

function pipeActor(rig: RoomRig): Actor {
  const [ax, ay, az] = rig.room.anchor;
  const floor = rig.room.min[1] + 0.03;
  const puddle = new Mesh(new CircleGeometry(0.7, 32), water());
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.set(ax, floor, az + 1.0);
  const spray = points(120, 0.05, "#a9d0ee");
  const rand = seeded(7);
  const jets = Array.from({ length: 120 }, () => [rand() * 1.6 - 0.8, rand() * 1.4 + 0.6, rand()]);
  rig.group.add(puddle, spray);
  let danger = false;
  return {
    show(on) {
      danger = on;
      puddle.visible = on;
      puddle.scale.setScalar(1);
    },
    play(p) {
      puddle.visible = true;
      puddle.scale.setScalar(0.2 + ease(progressIn(p, 0.1, 0.9)) * 1.6);
      spray.visible = p < 0.92;
      const pos = spray.geometry.getAttribute("position");
      jets.forEach(([vx, vz, phase], i) => {
        const t = ((phase as number) + p * 4) % 1;
        pos.setXYZ(i, ax + (vx as number) * t, ay + 1.4 * t - 2.6 * t * t, az + 0.05 + (vz as number) * t);
      });
      pos.needsUpdate = true;
    },
    end() {
      spray.visible = false;
      this.show(danger);
    },
  };
}

/** Flood water for a tier: refracting on high and medium, plain alpha on low. */
function floodWater(material: MeshPhysicalMaterial, q: Quality): void {
  const w = waterLook(q);
  material.color.set(w.color);
  material.opacity = w.opacity;
  material.transmission = w.transmission;
  material.roughness = w.roughness;
}

/** Cardboard floats: these stand in the cellar and rise with the water. */
const FLOATS = ["cardboardBoxClosed", "cardboardBoxOpen"] as const;
/** How deep a floating box sits in the water, in metres. */
const DRAFT = 0.07;
/** The swell of standing water, in metres: enough for its facets to catch the light. */
const STILL_SWELL = 0.012;

/** How far the floor-drain puddle spreads before the floor floods, in metres. */
const SPREAD = 0.45;

/**
 * Sewer water backing up the drain, drawn where the section cuts it, as the section draws its
 * pipes: the sewer's bore filling from the bottom, then the water climbing the connection's drop,
 * flat on the cut face inside the stoneware. The buried run stays hidden in its pipe. In the
 * cellar it comes out of the floor drain as a thin spreading puddle. `set(bore, drop, spread)`:
 * how full the bore and the drop are (0..1), and the puddle's radius in metres.
 */
function backflow(drain: DrainPath) {
  // Unlit, as the section's own faces are, in the flood's colour: water seen in a cut.
  const cutWater = new MeshBasicMaterial({
    color: new Color(waterLook("low").color),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const { z, sewer, bore, half, drop } = drain.cut;
  const face = z + 0.003;
  const disc = new CircleGeometry(bore, 32).translate(sewer.x, sewer.y, face);
  const round = Float32Array.from(disc.getAttribute("position").array);
  const inBore = new Mesh(disc, cutWater);
  const strip = new Mesh(new PlaneGeometry(2 * half, 1).translate(0, 0.5, 0), cutWater);
  strip.userData.drop = true;
  strip.position.set(sewer.x, drop[0], face);
  const out = drain.points[0] as Vector3;
  const puddle = new Mesh(new CircleGeometry(1, 24).rotateX(-Math.PI / 2), water());
  // On the floor lining (0.02 m thick), under where the flood's surface starts.
  puddle.position.set(out.x, out.y + 0.024, out.z);
  const group = new Group();
  for (const m of [inBore, strip, puddle]) {
    m.name = "drain-water";
    group.add(m);
  }
  const set = (full: number, up: number, spread: number) => {
    // The bore's water line: every vertex of the disc above it pressed down onto it.
    const line = sewer.y - bore + 2 * bore * full;
    const pos = disc.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, Math.min(round[i * 3 + 1] as number, line));
    }
    pos.needsUpdate = true;
    inBore.visible = full > 0.005;
    strip.visible = up > 0.005;
    strip.scale.y = Math.max(up, 0.001) * (drop[1] - drop[0]);
    puddle.visible = spread > 0.005;
    puddle.scale.setScalar(Math.max(spread, 0.001));
  };
  set(0, 0, 0);
  return { group, set };
}

function floodActor(rig: RoomRig, ctx: Context): Actor {
  const { min, max } = rig.room;
  const full = waterLook("high").height;
  const floor = min[1] + 0.02;
  const front = -0.25;
  const back = min[2] + 0.03;
  const width = max[0] - min[0] - 0.06;
  const material = new MeshPhysicalMaterial({
    transparent: true,
    depthWrite: false,
    ior: 1.33,
    thickness: 0.3,
    attenuationColor: new Color("#2f5a63"),
    attenuationDistance: 0.8,
    flatShading: true,
    side: DoubleSide,
  });
  floodWater(material, ctx.quality ?? "high");
  const flood = new Group();
  flood.userData.piece = { place: rig.room.place, name: "flood" };
  // The surface: a thin sheet with enough facets to ripple, low-poly like the rest.
  const sheet = new PlaneGeometry(width, front - back, 18, 10);
  sheet.rotateX(-Math.PI / 2);
  const surface = new Mesh(sheet, material);
  surface.position.set((min[0] + max[0]) / 2, floor, (front + back) / 2);
  // Where the section cuts the water: its depth, seen edge on, lighter than the surface the
  // way a glass tank's side is, so it reads as a body of water and not as a slab.
  const side = new MeshStandardMaterial({
    color: "#6fa3ba",
    roughness: 0.1,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const edge = new Mesh(new PlaneGeometry(width, 1), side);
  edge.position.set(surface.position.x, floor, front);
  flood.add(surface, edge);
  const flat = Float32Array.from(sheet.getAttribute("position").array);
  const ripple = (amplitude: number, t: number) => {
    const pos = sheet.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const x = flat[i * 3] as number;
      const z = flat[i * 3 + 2] as number;
      pos.setY(i, amplitude * (Math.sin(x * 4.5 + t) + Math.cos(z * 3.7 - t * 1.3)) * 0.5);
    }
    pos.needsUpdate = true;
  };
  const boxes = FLOATS.flatMap((name, i) => {
    const box = ctx.placed.get(name);
    return box === undefined
      ? []
      : [{ box, home: box.position.clone(), turn: box.rotation.clone(), side: i % 2 ? -1 : 1 }];
  });
  const level = (h: number, t: number, bob: number) => {
    flood.visible = h > 0.005;
    surface.position.y = floor + h;
    edge.scale.y = Math.max(h, 0.001);
    edge.position.y = floor + h / 2;
    for (const { box, home, turn, side } of boxes) {
      const lift = Math.max(0, floor + h - DRAFT - home.y);
      const afloat = Math.min(1, lift / 0.05);
      box.position.y = home.y + lift + Math.sin(t * 1.7 + side) * 0.012 * bob;
      box.rotation.set(
        turn.x + afloat * 0.08 * side + Math.sin(t * 1.3) * 0.04 * bob,
        turn.y + afloat * 0.25 * side,
        turn.z + afloat * 0.1 * side + Math.cos(t * 1.1 + side) * 0.05 * bob,
      );
    }
  };
  rig.group.add(flood);
  let danger = false;
  // Built the first time a scene plays with the street's drain in.
  let pipe: ReturnType<typeof backflow> | null = null;
  // The drain as this scene started: a street arriving mid-scene waits for the next one.
  let started = false;
  let drain: DrainPath | undefined;
  return {
    show(on) {
      danger = on;
      started = false;
      pipe?.set(0, 0, 0);
      // Standing water is never quite flat: a frozen swell catches the light (no frames at rest).
      ripple(STILL_SWELL, 0);
      level(on ? full : 0, 0, 0);
    },
    play(p) {
      // The ripple swells and settles inside the scene: at rest the water lies flat.
      const t = p * 16;
      const calm = Math.sin(Math.PI * p);
      ripple(STILL_SWELL + 0.03 * calm, t);
      if (!started) {
        started = true;
        drain = ctx.drain;
      }
      if (drain === undefined) {
        // In an insured cellar the water drains again before the scene ends.
        const rise = ease(progressIn(p, 0, 0.6)) - (danger ? 0 : ease(progressIn(p, 0.75, 1)));
        level(rise * full, t, calm);
        return;
      }
      if (pipe === null) {
        pipe = backflow(drain);
        rig.group.add(pipe.group);
      }
      // The sewer backs up: its bore fills, then the water climbs the drop; at the end it sinks
      // back the way it came. In an insured cellar the valve holds and nothing more comes.
      // Uninsured, it wells out of the floor drain, spreads, and the floor floods.
      const sink = (from: number, to: number) => 1 - ease(progressIn(p, from, to));
      const bore = ease(progressIn(p, 0, 0.12)) * sink(0.9, 1);
      const up = ease(progressIn(p, 0.12, 0.32)) * sink(0.8, 0.9);
      if (danger) {
        pipe.set(bore, up, ease(progressIn(p, 0.32, 0.46)) * SPREAD * sink(0.8, 0.95));
        level(ease(progressIn(p, 0.42, 0.85)) * full, t, calm);
      } else {
        pipe.set(bore, up, 0);
        level(0, t, 0);
      }
    },
    end() {
      this.show(danger);
    },
    quality(q) {
      floodWater(material, q);
    },
  };
}

function snatchActor(ctx: Context): Actor {
  const laptop = ctx.placed.get("laptop");
  const chair = ctx.placed.get("chairRounded");
  const home = laptop?.position.clone();
  const chairTilt = chair?.rotation.z ?? 0;
  const chairHome = chair?.position.clone();
  // The chair tips over its front edge (toward the viewer), so it never sinks into the ground.
  const edge = chair === undefined ? 0 : new Box3().setFromObject(chair).max.z - (chairHome?.z ?? 0);
  let danger = false;
  let gone = false;
  const place = (out: number, tip: number) => {
    if (laptop !== undefined && home !== undefined) {
      laptop.position.set(home.x + out * 2.4, home.y + Math.sin(out * Math.PI) * 0.3, home.z + out * 0.8);
      laptop.visible = !gone && out < 0.95;
    }
    if (chair !== undefined && chairHome !== undefined) {
      const a = tip * 1.25;
      chair.rotation.z = chairTilt + a;
      chair.position.set(chairHome.x, chairHome.y + edge * Math.sin(a), chairHome.z + edge * (1 - Math.cos(a)));
    }
  };
  return {
    show(on, absent = false) {
      danger = on;
      gone = absent;
      place(on ? 1 : 0, on ? 1 : 0);
    },
    play(p) {
      place(ease(progressIn(p, 0.15, 0.7)), ease(progressIn(p, 0.1, 0.35)));
    },
    end() {
      this.show(danger, gone);
    },
  };
}

export function actorFor(rig: RoomRig, ctx: Context): Actor {
  switch (rig.room.hazard) {
    case "roof":
      return roofActor(rig, ctx);
    case "door":
      return doorActor(rig);
    case "fire":
      return fireActor(rig);
    case "bike":
      return bikeActor(rig);
    case "pipe":
      return pipeActor(rig);
    case "flood":
      return floodActor(rig, ctx);
    case "snatch":
      return snatchActor(ctx);
  }
}
