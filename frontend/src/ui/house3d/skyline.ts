/**
 * Frankfurt across the Main, as seen from Schweizer Straße at dusk, in its real order from west
 * to east: the Europaturm thin at the left edge, the Messeturm, the banking towers (Westendturm,
 * Opernturm, Main Tower, the Commerzbank Tower with its sky gardens and yellow crown), the Kaiserdom's spire lower and nearer, the ECB's
 * twin slabs far to the east, and a low city between them. Real heights at real-ish distances
 * (1–2.7 km); the camera's field of view does the rest. The banking towers stand just right of
 * the house's ridge: the one stretch of sky that is open at rest on a desktop, a tall frame and a
 * phone alike, clear of the chimney, the ridge and the roof's label.
 *
 * The skyline is backdrop: silhouettes in the dusk, window grids glowing well below a lit room's
 * window, small red warning lights on the tops, and faint streaks of their light on the river.
 * No names or logos. The one brand colour is the plain yellow band on the Commerzbank Tower's
 * crown, without which that tower is not recognisable. Everything is merged per material: seven
 * draw calls. The
 * window grid is drawn into a pixel buffer at build time, so nothing is downloaded.
 */
import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from "three";
import { HORIZON_Y, RIVER } from "./river";

/**
 * The towers' lit windows glow at this emissive intensity (their map is at most white): well
 * below a lit room's window (`roomLightParams("good", 1).glow`), so the city never outshines
 * the house.
 */
export const TOWER_WINDOW_GLOW = 0.55;
/** Red aircraft-warning lights: small, and no brighter than a lit room's window. */
const WARNING_GLOW = 1.2;
/** The cathedral's floodlit sandstone, faint. */
const DOM_GLOW = 0.1;
const GARDEN_GLOW = 0.16;
const CROWN_GLOW = 0.9;
/** The towers' light on the river: additive, warm, in broken dashes. */
const REFLECTION_OPACITY = 0.6;
/**
 * The streaks' colour and strength: amber, strong enough to stay warm over the blue water rather
 * than greying it. At its peak (strength x opacity, 1.08) still below a lit room's window glow.
 */
const REFLECTION_COLOR = "#ff8a3a";
const REFLECTION_STRENGTH = 1.8;

/**
 * Where the skyline is laid out from: the resting camera's eye on the desktop frame, in plan
 * (x, z). Bearings are degrees east of straight across the river (-z); towers stand at a
 * bearing and a distance from here.
 */
const EYE = { x: 2, z: 26 } as const;
/** The facades between the windows, glowing faintly in the dusk's blue: distance haze (sRGB, 0..255). */
const HAZE = [24, 32, 52, 255] as const;
/** A storey and a window bay, in metres; the window map holds TILE of each before it repeats. */
const STOREY = 3.8;
const BAY = 3.2;
const TILE = 64;
/** Pixels per window cell in the map. */
const CELL = 4;

type Plan = readonly (readonly [number, number])[];
type Kind = "facade" | "dark" | "warning" | "dom" | "garden" | "crown" | "reflection";

/** A small, repeatable random in 0..1: the same skyline on every build. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Triangles gathered per material, merged into one mesh each at the end. */
class Parts {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];

  /** One triangle facing `n`: wound counter-clockwise as seen from that side, whatever order it is given in. */
  tri(a: number[], b: number[], c: number[], n: number[], uvs: number[]): void {
    const [e1, e2] = [b.map((v, i) => v - (a[i] as number)), c.map((v, i) => v - (a[i] as number))] as number[][];
    const [x1, y1, z1] = e1 as [number, number, number];
    const [x2, y2, z2] = e2 as [number, number, number];
    const facing =
      (y1 * z2 - z1 * y2) * (n[0] as number) +
      (z1 * x2 - x1 * z2) * (n[1] as number) +
      (x1 * y2 - y1 * x2) * (n[2] as number);
    if (facing < 0) {
      this.position.push(...a, ...c, ...b);
      this.uv.push(...uvs.slice(0, 2), ...uvs.slice(4, 6), ...uvs.slice(2, 4));
    } else {
      this.position.push(...a, ...b, ...c);
      this.uv.push(...uvs);
    }
    this.normal.push(...n, ...n, ...n);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(this.uv), 2));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** The skyline under construction: parts per material, and each tower's box. */
class City {
  readonly parts = new Map<Kind, Parts>();
  box = new Box3();

  of(kind: Kind): Parts {
    const parts = this.parts.get(kind) ?? new Parts();
    this.parts.set(kind, parts);
    return parts;
  }

  private grow(x: number, y: number, z: number): void {
    this.box.expandByPoint(new Vector3(x, y, z));
  }

  /**
   * The walls of an upright prism over `plan` (x, z corners, any winding), from y0 to y1. Facade
   * UVs run in storeys and bays from `offset`, so the window grid keeps its scale; `inward`
   * turns the walls to face in (the inside of a ring).
   */
  walls(kind: Kind, plan: Plan, y0: number, y1: number, offset: readonly [number, number], inward = false): void {
    const parts = this.of(kind);
    const [cx, cz] = centre(plan);
    let run = 0;
    for (const [i, a] of plan.entries()) {
      const b = plan[(i + 1) % plan.length] as readonly [number, number];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const length = Math.hypot(dx, dz);
      let [nx, nz] = [dz / length, -dx / length];
      const [mx, mz] = [(a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cz];
      const out = nx * mx + nz * mz > 0;
      if (out === inward) {
        [nx, nz] = [-nx, -nz];
      }
      const u0 = offset[0] + run / (BAY * TILE);
      const u1 = offset[0] + (run + length) / (BAY * TILE);
      const v0 = offset[1] + y0 / (STOREY * TILE);
      const v1 = offset[1] + y1 / (STOREY * TILE);
      run += length;
      const p = [
        [a[0], y0, a[1]],
        [b[0], y0, b[1]],
        [b[0], y1, b[1]],
        [a[0], y1, a[1]],
      ] as number[][];
      const n = [nx, 0, nz];
      const [q0, q1, q2, q3] = p as [number[], number[], number[], number[]];
      parts.tri(q0, q1, q2, n, [u0, v0, u1, v0, u1, v1]);
      parts.tri(q0, q2, q3, n, [u0, v0, u1, v1, u0, v1]);
      this.grow(a[0], y0, a[1]);
      this.grow(b[0], y1, b[1]);
    }
  }

  /** A flat roof over a convex plan, facing up. */
  cap(kind: Kind, plan: Plan, y: number): void {
    const parts = this.of(kind);
    const [cx, cz] = centre(plan);
    for (const [i, a] of plan.entries()) {
      const b = plan[(i + 1) % plan.length] as readonly [number, number];
      parts.tri([cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]], [0, 1, 0], [0, 0, 0, 0, 0, 0]);
    }
  }

  /** A pointed roof over a convex plan, from y0 up to an apex at y1. */
  spire(kind: Kind, plan: Plan, y0: number, y1: number): void {
    const parts = this.of(kind);
    const [cx, cz] = centre(plan);
    for (const [i, a] of plan.entries()) {
      const b = plan[(i + 1) % plan.length] as readonly [number, number];
      // The face's normal: across its two slanted edges, turned to point up and out.
      const [x1, y1e, z1] = [a[0] - cx, y0 - y1, a[1] - cz];
      const [x2, y2e, z2] = [b[0] - cx, y0 - y1, b[1] - cz];
      let n = [y1e * z2 - z1 * y2e, z1 * x2 - x1 * z2, x1 * y2e - y1e * x2];
      const length = Math.hypot(n[0] as number, n[1] as number, n[2] as number);
      n = n.map((v) => (v / length) * ((n[1] as number) < 0 ? -1 : 1));
      parts.tri([cx, y1, cz], [a[0], y0, a[1]], [b[0], y0, b[1]], n, [0, 0, 0, 0, 0, 0]);
      this.grow(a[0], y0, a[1]);
    }
    this.grow(cx, y1, cz);
  }

  /** A solid block over a plan: walls of `kind`, a roof of `roof`. */
  block(kind: Kind, plan: Plan, y0: number, y1: number, offset: readonly [number, number], roof: Kind = "dark"): void {
    this.walls(kind, plan, y0, y1, offset);
    this.cap(roof, plan, y1);
  }

  /** A small box of warning light at (x, y, z). */
  light(x: number, y: number, z: number, size = 3): void {
    this.block("warning", rect(x, z, size, size, 0), y - size / 2, y + size / 2, [0, 0], "warning");
  }
}

const centre = (plan: Plan): [number, number] => [
  plan.reduce((s, p) => s + p[0], 0) / plan.length,
  plan.reduce((s, p) => s + p[1], 0) / plan.length,
];

/** A rectangle w × d around (x, z), turned by `turn` radians. */
function rect(x: number, z: number, w: number, d: number, turn: number): Plan {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ].map(([u, v]) => [x + (u as number) * c - (v as number) * s, z + (u as number) * s + (v as number) * c] as const);
}

/** A circle (n sides) around (x, z). */
function circle(x: number, z: number, r: number, n = 20): Plan {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [x + Math.cos(a) * r, z + Math.sin(a) * r] as const;
  });
}

/** A triangle with cut corners (the Commerzbank Tower's plan), side `side`, around (x, z). */
function roundedTriangle(x: number, z: number, side: number, cut: number, turn: number): Plan {
  const r = side / Math.sqrt(3);
  const corners = [0, 1, 2].map((i) => {
    const a = turn + (i * Math.PI * 2) / 3;
    return [x + Math.cos(a) * r, z + Math.sin(a) * r] as const;
  });
  const out: [number, number][] = [];
  for (const [i, c] of corners.entries()) {
    const prev = corners[(i + 2) % 3] as readonly [number, number];
    const next = corners[(i + 1) % 3] as readonly [number, number];
    const toward = (p: readonly [number, number], k: number): [number, number] => [
      c[0] + (p[0] - c[0]) * k,
      c[1] + (p[1] - c[1]) * k,
    ];
    out.push(toward(prev, cut / side), toward(next, cut / side));
  }
  return out;
}

/** Plan position of a bearing (degrees east of straight across) and a distance from the eye. */
function at(bearing: number, distance: number): [number, number] {
  const a = (bearing * Math.PI) / 180;
  return [EYE.x + Math.sin(a) * distance, EYE.z - Math.cos(a) * distance];
}

/** The ground the city stands on: the far bank's land, a little below its top. */
const BASE = HORIZON_Y - 0.5;

type Tower = { id: string; bearing: number; distance: number; build: (c: City, x: number, z: number) => void };

/**
 * The eight. Heights are the real ones (to the mast's tip); bearings place them as seen from
 * Schweizer Straße, adjusted so the tallest stand in the open sky beside the house's roof.
 */
const TOWERS: readonly Tower[] = [
  {
    id: "europaturm",
    bearing: -12.6,
    distance: 2650,
    build: (c, x, z) => {
      // A thin concrete shaft, the pod with its lit band, the upper shaft and the antenna.
      c.block("dark", circle(x, z, 9, 14), BASE, 215, [0, 0]);
      c.block("dark", circle(x, z, 26, 20), 215, 222, [0, 0]);
      c.walls("facade", circle(x, z, 28, 20), 222, 232, [0.31, 0.62]);
      c.block("dark", circle(x, z, 24, 20), 232, 240, [0, 0]);
      c.block("dark", circle(x, z, 5, 10), 240, 290, [0, 0]);
      c.block("dark", circle(x, z, 2, 6), 290, 337, [0, 0]);
      c.light(x, 337, z, 4);
      c.light(x, 290, z, 4);
    },
  },
  {
    id: "messeturm",
    bearing: -7.5,
    distance: 2300,
    build: (c, x, z) => {
      // A square shaft that turns round near the top, under a pyramid cap.
      c.walls("facade", rect(x, z, 41, 41, 0.2), BASE, 200, [0.05, 0.1]);
      c.cap("dark", rect(x, z, 41, 41, 0.2), 200);
      c.block("facade", circle(x, z, 19, 16), 200, 222, [0.4, 0.3]);
      c.spire("dark", rect(x, z, 34, 34, 0.2), 222, 257);
      c.light(x, 258, z);
    },
  },
  {
    id: "westend",
    bearing: 10.6,
    distance: 1950,
    build: (c, x, z) => {
      // A slab under its crown: a ring standing on the roof.
      const plan = rect(x, z, 42, 30, -0.3);
      c.block("facade", plan, BASE, 186, [0.6, 0.45]);
      c.walls("dark", circle(x, z, 23, 24), 190, 208, [0, 0]);
      c.walls("dark", circle(x, z, 21, 24), 190, 208, [0, 0], true);
      c.light(x - 20, 209, z);
      c.light(x + 20, 209, z);
    },
  },
  {
    id: "opernturm",
    bearing: 11.9,
    distance: 1650,
    build: (c, x, z) => {
      // A slab with a setback storey band near the top.
      c.block("facade", rect(x, z, 58, 28, 0.05), BASE, 150, [0.15, 0.8]);
      c.block("facade", rect(x + 4, z, 44, 22, 0.05), 150, 170, [0.75, 0.2]);
      c.light(x - 16, 171, z);
      c.light(x + 24, 171, z);
    },
  },
  {
    id: "maintower",
    bearing: 13.1,
    distance: 1750,
    build: (c, x, z) => {
      // A round glass shaft beside a lower square block, a roof ring and a mast.
      c.block("facade", circle(x, z, 25, 24), BASE, 187, [0.9, 0.05]);
      c.block("facade", rect(x + 22, z + 10, 34, 34, 0), BASE, 120, [0.35, 0.55]);
      c.block("dark", circle(x, z, 22, 24), 187, 191, [0, 0]);
      c.block("dark", circle(x, z, 1.5, 6), 191, 200, [0, 0]);
      c.light(x, 200, z);
    },
  },
  {
    id: "commerzbank",
    bearing: 15.6,
    distance: 1850,
    build: (c, x, z) => {
      // The rounded triangle in plan. Offices rise in blocks of eight storeys, each followed by
      // a four-storey sky garden whose planted glass glows dim green at night: the stacked
      // bands that make the tower recognisable from across the river. The crown carries the
      // yellow band; the antenna reaches 300 m.
      const t = 0.4;
      const plan = roundedTriangle(x, z, 60, 10, t);
      const garden = roundedTriangle(x, z, 57, 9.5, t);
      const [offices, gardens, crown] = [8 * STOREY, 4 * STOREY, 215];
      let y = BASE;
      while (y + offices + gardens <= crown) {
        c.walls("facade", plan, y, y + offices, [0.2, 0.2]);
        c.walls("garden", garden, y + offices, y + offices + gardens, [0, 0]);
        y += offices + gardens;
      }
      c.walls("facade", plan, y, crown, [0.2, 0.2]);
      c.cap("dark", plan, crown);
      c.block("dark", roundedTriangle(x, z, 50, 9, t), crown, 228, [0, 0]);
      c.walls("crown", roundedTriangle(x, z, 50.5, 9, t), 216, 227, [0, 0]);
      c.block("dark", roundedTriangle(x, z, 40, 8, t), 228, 238, [0, 0]);
      c.block("dark", roundedTriangle(x, z, 28, 6, t), 238, 259, [0, 0]);
      c.block("dark", circle(x, z, 1.2, 6), 259, 300, [0, 0]);
      c.light(x, 300, z);
      c.light(x, 272, z, 2);
    },
  },
  {
    id: "dom",
    bearing: 18,
    distance: 1100,
    build: (c, x, z) => {
      // The west tower: a slender square shaft stepping in, corner pinnacles, an octagonal
      // drum ringed with gables, and the pointed dome with its lantern and finial; the nave
      // low behind it. Floodlit sandstone, no windows.
      c.block("dom", rect(x, z, 17, 17, 0), BASE, 44, [0, 0], "dom");
      c.block("dom", rect(x, z, 15, 15, 0), 44, 58, [0, 0], "dom");
      for (const [dx, dz] of [
        [-7, -7],
        [7, -7],
        [-7, 7],
        [7, 7],
      ] as const) {
        c.block("dom", rect(x + dx, z + dz, 2, 2, 0), 58, 61, [0, 0], "dom");
        c.spire("dom", rect(x + dx, z + dz, 2, 2, 0), 61, 66);
      }
      c.block("dom", circle(x, z, 6.5, 8), 58, 70, [0, 0], "dom");
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * Math.PI * 2;
        c.spire("dom", rect(x + Math.cos(a) * 6.2, z + Math.sin(a) * 6.2, 2.4, 1.2, a + Math.PI / 2), 70, 74.5);
      }
      c.spire("dom", circle(x, z, 6.2, 8), 70, 86);
      c.block("dom", circle(x, z, 1.4, 6), 85, 89, [0, 0], "dom");
      c.spire("dom", circle(x, z, 1.4, 6), 89, 95);
      c.block("dom", rect(x, z - 38, 20, 54, 0), BASE, 24, [0, 0], "dom");
      c.spire("dom", rect(x, z - 38, 20, 54, 0), 24, 33);
    },
  },
  {
    id: "ezb",
    bearing: 26,
    distance: 2300,
    build: (c, x, z) => {
      // Twin slabs, offset and a little turned against each other.
      c.block("facade", rect(x - 14, z, 62, 22, 0.25), BASE, 185, [0.1, 0.35]);
      c.block("facade", rect(x + 16, z - 14, 62, 22, 0.1), BASE, 165, [0.65, 0.9]);
      c.light(x - 40, 186, z - 8);
      c.light(x + 12, 186, z + 6);
      c.light(x + 44, 166, z - 10);
    },
  },
];

/**
 * The low city around the towers: blocks of six to twelve storeys, and now and then a taller
 * one, spread across the view from the river's edge to the towers.
 */
function lowCity(city: City, random: () => number): void {
  for (let i = 0; i < 120; i++) {
    const bearing = -14 + random() * 52;
    const distance = 900 + random() * 1700;
    // Taller blocks only far off, so none stands up against the towers.
    const tall = distance > 1800 && random() < 0.12;
    const height = tall ? 45 + random() * 35 : 12 + random() * 22;
    const [x, z] = at(bearing, distance);
    const plan = rect(x, z, 24 + random() * 30, 18 + random() * 26, random() * 0.6 - 0.3);
    city.block("facade", plan, BASE, height, [random(), random()]);
  }
}

/**
 * The window grid: one cell per bay and storey, drawn at build time. Whole storeys stay dark,
 * the rest lit in runs, warm or cool white, each window its own strength; never above 1.
 */
function windowMap(random: () => number): DataTexture {
  const size = TILE * CELL;
  const data = new Uint8Array(size * size * 4);
  const tints = [
    [255, 206, 150],
    [255, 226, 184],
    [214, 228, 255],
    [236, 238, 232],
  ] as const;
  for (let row = 0; row < TILE; row++) {
    const dark = random() < 0.3;
    const share = 0.25 + random() * 0.5;
    const tint = tints[Math.floor(random() * tints.length)] as readonly [number, number, number];
    let on = random() < share;
    for (let col = 0; col < TILE; col++) {
      // Lit and dark windows come in runs, as offices do.
      if (random() < 0.3) {
        on = random() < share;
      }
      if (dark || !on) {
        continue;
      }
      const k = 0.45 + random() * 0.55;
      const [r, g, b] = random() < 0.2 ? (tints[Math.floor(random() * 4)] as readonly number[]) : tint;
      for (let j = 1; j < CELL - 1; j++) {
        for (let i = 0; i < CELL - 1; i++) {
          const o = ((row * CELL + j) * size + col * CELL + i) * 4;
          data.set([(r as number) * k, (g as number) * k, (b as number) * k, 255], o);
        }
      }
    }
  }
  // Between the windows the facade takes a little of the dusk's blue: distance haze.
  for (let o = 0; o < data.length; o += 4) {
    if (data[o + 3] === 0) {
      data.set(HAZE, o);
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A streak of light on the water: broken into short bright dashes by the ripples, each dash
 * shifted a little sideways, brightest at the far bank and fading toward us, with gaps of
 * dark water between, so it reads as lights on a river and not as a haze over it.
 */
function streakMap(random: () => number): DataTexture {
  const [w, h] = [16, 64];
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const v = (j + 0.5) / h;
    const ripple = random() < 0.4 ? 0 : 0.55 + 0.45 * random();
    const centre = 0.5 + (random() - 0.5) * 0.3;
    const width = 0.12 + 0.2 * random() * v;
    for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w;
      const across = Math.max(0, 1 - ((u - centre) / width) ** 2);
      const a = v ** 2 * across * ripple;
      data.set([255, 255, 255, Math.round(a * 255)], (j * w + i) * 4);
    }
  }
  const texture = new DataTexture(data, w, h);
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The towers' light on the Main: one streak per lit tower, lying on the water along the line of
 * sight toward it, so it stands under the tower on screen.
 */
function reflections(city: City): void {
  const parts = city.of("reflection");
  const y = RIVER.y + 0.05;
  for (const tower of TOWERS) {
    if (tower.id === "europaturm") {
      continue;
    }
    const a = (tower.bearing * Math.PI) / 180;
    const [dx, dz] = [Math.sin(a), -Math.cos(a)];
    const half = tower.id === "dom" ? 1.6 : 2.4;
    const along = (z: number) => (z - EYE.z) / dz;
    const [t0, t1] = [along(RIVER.zNear - 8), along(RIVER.zFar)];
    const point = (t: number, side: number) => [EYE.x + dx * t - dz * side, y, EYE.z + dz * t + dx * side];
    const [n0, n1, f0, f1] = [point(t0, -half), point(t0, half), point(t1, -half), point(t1, half)];
    // Facing up; v runs from our side (0) to the far bank (1).
    parts.tri(n0, n1, f1, [0, 1, 0], [0, 0, 1, 0, 1, 1]);
    parts.tri(n0, f1, f0, [0, 1, 0], [0, 0, 1, 1, 0, 1]);
  }
}

function materials(random: () => number): Record<Kind, Material> {
  const facade = new MeshStandardMaterial({
    color: new Color("#0f131c"),
    roughness: 1,
    emissive: new Color("#ffffff"),
    emissiveIntensity: TOWER_WINDOW_GLOW,
    emissiveMap: windowMap(random),
  });
  facade.name = "tower-facade";
  const dark = new MeshStandardMaterial({
    color: new Color("#0d1118"),
    roughness: 1,
    side: DoubleSide,
    emissive: new Color(`rgb(${HAZE[0]}, ${HAZE[1]}, ${HAZE[2]})`),
    emissiveIntensity: TOWER_WINDOW_GLOW,
  });
  dark.name = "tower-dark";
  const warning = new MeshStandardMaterial({
    color: new Color("#000000"),
    emissive: new Color("#ff2a1a"),
    emissiveIntensity: WARNING_GLOW,
  });
  warning.name = "tower-warning";
  const dom = new MeshStandardMaterial({
    color: new Color("#2e2321"),
    roughness: 0.9,
    emissive: new Color("#d89a6c"),
    emissiveIntensity: DOM_GLOW,
  });
  dom.name = "tower-dom";
  // The Commerzbank Tower's sky gardens and its crown band: flat glows, no window grid.
  const garden = new MeshStandardMaterial({
    color: new Color("#0d1118"),
    roughness: 1,
    emissive: new Color("#7fd49a"),
    emissiveIntensity: GARDEN_GLOW,
  });
  garden.name = "tower-garden";
  const crown = new MeshStandardMaterial({
    color: new Color("#000000"),
    emissive: new Color("#ffc800"),
    emissiveIntensity: CROWN_GLOW,
  });
  crown.name = "tower-crown";
  const reflection = new MeshBasicMaterial({
    color: new Color(REFLECTION_COLOR).multiplyScalar(REFLECTION_STRENGTH),
    map: streakMap(random),
    transparent: true,
    opacity: REFLECTION_OPACITY,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  reflection.name = "tower-reflection";
  return { facade, dark, warning, dom, garden, crown, reflection };
}

/** A named, empty marker for a tower (`userData.piece`), with the box its geometry fills. */
function marker(id: string, box: Box3): Group {
  const g = new Group();
  g.name = `tower-${id}`;
  g.userData.piece = { place: "street", name: `tower-${id}` };
  g.userData.box = box;
  return g;
}

/**
 * The skyline, ready to add to the street. The same on every quality tier: plain materials, no
 * transmission and no normal maps.
 */
export function buildSkyline(): Group {
  const random = seeded(1974);
  const city = new City();
  const root = new Group();
  root.name = "skyline";
  for (const tower of TOWERS) {
    city.box = new Box3();
    const [x, z] = at(tower.bearing, tower.distance);
    tower.build(city, x, z);
    root.add(marker(tower.id, city.box));
  }
  city.box = new Box3();
  lowCity(city, random);
  reflections(city);
  const made = materials(random);
  for (const [kind, parts] of city.parts) {
    const mesh = new Mesh(parts.geometry(), made[kind]);
    mesh.name = `skyline-${kind}`;
    // Nothing here stands near the house: the street's clearance checks need no solids.
    mesh.userData.solids = [];
    mesh.renderOrder = kind === "reflection" ? 1 : 0;
    root.add(mesh);
  }
  return root;
}
