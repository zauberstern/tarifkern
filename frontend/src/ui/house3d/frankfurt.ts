/**
 * A few true things from a Sachsenhausen street, each where it would stand on Schweizer Straße:
 * Frankfurt's blue street sign on the corner of the left neighbour; a Wasserhäuschen, the small
 * pavilion kiosk, on the left pavement beside the street lamp, its hatch lit; a tram stop at the
 * kerb on the right, its yellow disc with the green H; the tram's rails set flush in the
 * road; and the Apfelwein tavern's signs at the café: a pine wreath over its door, and a grey
 * salt-glazed Bembel with a ribbed glass (a "Gerippter") on its table, clear of the laptop.
 *
 * Kept few and calm, at true size: a Bembel is a quarter of a metre tall. No names but the
 * street's and "Haltestelle", no brands. The lettering and the disc are drawn into pixel buffers
 * at build time from a small built-in letterform set (no fonts, no canvas, nothing downloaded),
 * so this builds the same headless. Plain materials: no transmission, no normal maps of its own.
 */
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  Group,
  IcosahedronGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  TorusGeometry,
} from "three";
import { Batch, facadeAxes, piece, standard } from "./batch";
import type { Quality } from "./quality";
import { SIDE } from "./river";
import { roomLightParams } from "./roomLight";
import { dressHouse, type HouseTextures } from "./textures";
import type { SceneLayout } from "./types";

export const STREET_NAME = "Schweizer Straße";
export const STOP_NAME = "Haltestelle";

/** The kiosk's hatch glows at this share of a lit room's window: an open hatch, not a shop window. */
const HATCH_SHARE = 0.2;

type Rgb = readonly [number, number, number];
const FRANKFURT_BLUE: Rgb = [28, 61, 122];
const WHITE: Rgb = [246, 246, 242];
const STOP_YELLOW: Rgb = [242, 196, 20];
const STOP_GREEN: Rgb = [22, 110, 58];

/**
 * Letterforms on a 7-row grid ("#" ink), only those the two signs need. Lower case stands in the
 * bottom five rows; nothing descends.
 */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  " ": ["...", "...", "...", "...", "...", "...", "..."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  S: [".###.", "#...#", "#....", ".###.", "....#", "#...#", ".###."],
  a: [".....", ".....", ".###.", "....#", ".####", "#...#", ".####"],
  c: [".....", ".....", ".###.", "#....", "#....", "#....", ".###."],
  e: [".....", ".....", ".###.", "#...#", "#####", "#....", ".###."],
  h: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "#...#"],
  i: [".#.", "...", "##.", ".#.", ".#.", ".#.", "###"],
  l: ["##.", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
  r: [".....", ".....", "#.##.", "##..#", "#....", "#....", "#...."],
  s: [".....", ".....", ".####", "#....", ".###.", "....#", "####."],
  t: [".#..", ".#..", "####", ".#..", ".#..", ".#..", "..##"],
  w: [".....", ".....", "#...#", "#...#", "#.#.#", "#.#.#", ".#.#."],
  z: [".....", ".....", "#####", "...#.", "..#..", ".#...", "#####"],
  ß: [".##..", "#..#.", "#..#.", "#.#..", "#..#.", "#...#", "#.##."],
};

/** The width of a line of lettering in grid units, one unit between letters. */
function measure(text: string): number {
  return [...text].reduce((w, ch, i) => {
    const glyph = GLYPHS[ch];
    if (glyph === undefined) {
      throw new Error(`no letterform for "${ch}"`);
    }
    return w + (glyph[0] as string).length + (i > 0 ? 1 : 0);
  }, 0);
}

/** A pixel buffer, rows from the top; `texture()` hands it over bottom-up as WebGL reads it. */
class Pixels {
  readonly data: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8Array(w * h * 4);
  }

  /** One texel, written in place (no allocation: these run tens of thousands of times). */
  set(x: number, y: number, c: Rgb): void {
    const i = ((this.h - 1 - y) * this.w + x) * 4;
    const d = this.data;
    d[i] = c[0];
    d[i + 1] = c[1];
    d[i + 2] = c[2];
    d[i + 3] = 255;
  }

  /** One texel mixed from `a` toward `b` by `k` (0..1). */
  mix(x: number, y: number, a: Rgb, b: Rgb, k: number): void {
    const i = ((this.h - 1 - y) * this.w + x) * 4;
    const d = this.data;
    d[i] = Math.round(a[0] + (b[0] - a[0]) * k);
    d[i + 1] = Math.round(a[1] + (b[1] - a[1]) * k);
    d[i + 2] = Math.round(a[2] + (b[2] - a[2]) * k);
    d[i + 3] = 255;
  }

  rect(x0: number, y0: number, x1: number, y1: number, c: Rgb): void {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        this.set(x, y, c);
      }
    }
  }

  texture(): DataTexture {
    const texture = new DataTexture(this.data, this.w, this.h);
    texture.colorSpace = SRGBColorSpace;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  }
}

/** Grid units to texels: each unit of a letterform is a square of this many texels. */
const UNIT = 4;

/**
 * A plate of lettering: `text` in `ink` on `ground`, inside a thin border line in `ink` set in
 * from the edge, as Frankfurt's street signs are. Returns the map and the plate's aspect (w / h).
 */
function plate(text: string, ink: Rgb, ground: Rgb): { map: DataTexture; aspect: number } {
  const [edge, line, padX, padY] = [1, 1, 3, 2];
  const units = { w: measure(text) + 2 * (edge + line + padX), h: 7 + 2 * (edge + line + padY) };
  const px = new Pixels(units.w * UNIT, units.h * UNIT);
  px.rect(0, 0, px.w, px.h, ground);
  // The border line, a unit in from the edge.
  const [a, b] = [edge * UNIT, (edge + line) * UNIT];
  px.rect(a, a, px.w - a, b, ink);
  px.rect(a, px.h - b, px.w - a, px.h - a, ink);
  px.rect(a, a, b, px.h - a, ink);
  px.rect(px.w - b, a, px.w - a, px.h - a, ink);
  let x = edge + line + padX;
  const top = edge + line + padY;
  for (const ch of text) {
    const glyph = GLYPHS[ch] as readonly string[];
    for (const [row, bits] of glyph.entries()) {
      for (const [col, bit] of [...bits].entries()) {
        if (bit === "#") {
          px.rect((x + col) * UNIT, (top + row) * UNIT, (x + col + 1) * UNIT, (top + row + 1) * UNIT, ink);
        }
      }
    }
    x += (glyph[0] as string).length + 1;
  }
  return { map: px.texture(), aspect: units.w / units.h };
}

/**
 * The tram stop's disc, as a cylinder cap sees it (the unit square around the circle): yellow,
 * a green ring inside the rim, and a broad green H; edges smoothed by 2x2 samples per texel.
 * Small: on screen the disc is a few dozen pixels across.
 */
/** The two sample offsets per texel axis (2x2 samples). */
const HALF = [0.25, 0.75] as const;

function stopDisc(): DataTexture {
  const n = 64;
  const px = new Pixels(n, n);
  const inkAt = (u: number, v: number) => {
    const r = Math.hypot(u, v);
    const ring = r > 0.8 && r < 0.9;
    const stem = Math.abs(v) < 0.46 && Math.abs(Math.abs(u) - 0.27) < 0.07;
    const bar = Math.abs(v) < 0.055 && Math.abs(u) < 0.27;
    return ring || stem || bar;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let ink = 0;
      for (const sy of HALF) {
        for (const sx of HALF) {
          ink += inkAt(((x + sx) / n) * 2 - 1, ((y + sy) / n) * 2 - 1) ? 1 : 0;
        }
      }
      px.mix(x, y, STOP_YELLOW, STOP_GREEN, ink / 4);
    }
  }
  return px.texture();
}

/**
 * The Bembel's salt glaze: stoneware grey with cobalt-blue painting, mapped along its profile
 * (`rows` profile segments, top to bottom of the map = top to bottom of the jug): a band under
 * the lip, a line above and below the belly, and a running leaf scroll between them.
 */
function glaze(rows: number, painted: { lip: number; belly: readonly [number, number] }): DataTexture {
  const [w, per] = [64, 6];
  const grey: Rgb = [160, 168, 174];
  const cobalt: Rgb = [44, 76, 150];
  const px = new Pixels(w, rows * per);
  px.rect(0, 0, px.w, px.h, grey);
  // Profile segment s is map rows from the bottom; Pixels counts from the top.
  const band = (s: number, from: number, to: number) => {
    const y0 = (rows - 1 - s) * per;
    px.rect(0, y0 + Math.round((1 - to) * per), w, y0 + Math.round((1 - from) * per), cobalt);
  };
  band(painted.lip, 0.2, 0.8);
  const [lo, hi] = painted.belly;
  band(lo, 0, 0.3);
  band(hi, 0.7, 1);
  for (let s = lo + 1; s < hi; s++) {
    for (let j = 0; j < per; j++) {
      for (let i = 0; i < w; i++) {
        const t = (s - lo - 1 + (j + 0.5) / per) / (hi - lo - 1);
        const wave = 0.5 + 0.32 * Math.sin(((i + 0.5) / w) * Math.PI * 2 * 7);
        if (Math.abs(t - wave) < 0.12) {
          px.set(i, (rows - 1 - s) * per + (per - 1 - j), cobalt);
        }
      }
    }
  }
  return px.texture();
}

/** Material with a drawn map, lit like the street around it (no texture of the set). */
function drawn(name: string, map: DataTexture, roughness: number): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, roughness, metalness: 0 });
  material.name = name;
  return material;
}

/** A small, repeatable wobble in -1..1. */
const wobble = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

/**
 * The kiosk's lit inside seen through the hatch (0..1 each way over the pane): brightest under
 * its lamp near the top, falling toward the counter and the sides. Never above 1.
 */
function hatchGlow(): DataTexture {
  const [w, h] = [16, 16];
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [u, v] = [(i + 0.5) / w, (j + 0.5) / h];
      const k = Math.min(1, (0.3 + 0.7 * v ** 1.4) * (0.65 + 0.35 * Math.sin(Math.PI * u)));
      const c = Math.round(k * 255);
      data.set([c, c, c, 255], (j * w + i) * 4);
    }
  }
  const texture = new DataTexture(data, w, h);
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function palette() {
  const lit = roomLightParams("good", 1).glow;
  const hatch = new MeshStandardMaterial({
    color: new Color("#1d1712"),
    roughness: 0.2,
    metalness: 0.1,
    emissive: new Color("#f2b27a"),
    emissiveIntensity: lit * HATCH_SHARE,
    emissiveMap: hatchGlow(),
  });
  hatch.name = "kiosk-hatch";
  const named = (name: string, m: MeshStandardMaterial) => {
    m.name = name;
    return m;
  };
  return {
    hatch,
    kiosk: named("kiosk", standard("#9c9a86", 0.9, 0, "plaster")),
    kioskTrim: named("kiosk-trim", standard("#2d4639", 0.7)),
    kioskRoof: named("kiosk-roof", standard("#3a3b3d", 0.6, 0.3)),
    iron: named("iron", standard("#2c3034", 0.5, 0.6)),
    steel: named("pole", standard("#8a9094", 0.45, 0.5)),
    rail: named("rail", standard("#9aa1a6", 0.3, 0.8)),
    pine: (() => {
      const m = named("pine", standard("#2e4a32", 0.95));
      m.flatShading = true;
      return m;
    })(),
  };
}
type Palette = ReturnType<typeof palette>;

/** Frankfurt's blue street sign, on the corner of the left neighbour. */
function streetSign(layout: SceneLayout): Group {
  const { map, aspect } = plate(STREET_NAME, WHITE, FRANKFURT_BLUE);
  const face = drawn("sign-face", map, 0.5);
  const height = 0.16;
  const width = height * aspect;
  // On the corner nearest the house, mounted on the sandstone storey band (2.80–2.98 m, its face
  // 0.09 m out), above the ground floor's lintels: low enough that the Küche's note, standing in
  // the margin beside the house at rest, never half-hides it. One mesh: its thin edges take the
  // plate's own blue.
  const x1 = layout.street.left.x1 - 0.12;
  const [y0, z0] = [2.81, 0.092];
  const b = new Batch().box([x1 - width, y0, z0], [x1, y0 + height, z0 + 0.02], face, true);
  const g = piece("sign-strasse", ...b.meshes());
  g.userData.text = STREET_NAME;
  return g;
}

/**
 * A Wasserhäuschen: a small square pavilion of painted boards on a sandstone plinth under a
 * flat, overhanging roof with a shallow hipped cap; a lit sales hatch with a counter toward the
 * street and a small lit side window. No lettering, no brands.
 */
function kiosk(layout: SceneLayout, p: Palette, quality: Quality): Group {
  // Right of the lamp as the resting camera sees it, so the lamp stands beside it, not before
  // its hatch; clear of the passage to the house.
  const x1 = layout.street.left.x1 - 0.25;
  const [x0, z0, z1] = [x1 - 1.55, 0.35, 1.6];
  const [plinth, eave] = [0.2, 2.3];
  const b = new Batch();
  b.box([x0, 0, z0], [x1, plinth, z1], p.kioskTrim);
  b.box([x0 + 0.03, plinth, z0 + 0.03], [x1 - 0.03, eave, z1 - 0.03], p.kiosk);
  // Slim corner posts and a fascia under the roof, in the dark green trim.
  const post = 0.07;
  for (const [x, z] of [
    [x0, z0],
    [x1 - post, z0],
    [x0, z1 - post],
    [x1 - post, z1 - post],
  ] as const) {
    b.box([x, plinth, z], [x + post, eave, z + post], p.kioskTrim);
  }
  b.box([x0 - 0.02, eave - 0.14, z0 - 0.02], [x1 + 0.02, eave, z1 + 0.02], p.kioskTrim);
  // Sales hatch toward the street: the lit room behind, shelves of bottles against it, a
  // mullion, a narrow frame, the counter under it and its flap propped open above.
  const [hx0, hx1, hy0, hy1] = [x0 + 0.22, x1 - 0.22, 1.0, 1.85];
  // On the boards' face, a hair proud of it.
  const pane = z1 - 0.03 + 0.008;
  b.box([hx0, hy0, pane - 0.008], [hx1, hy1, pane], p.hatch, true);
  // Shelves of bottles against the light: detail the low tier does without.
  for (const shelf of quality === "low" ? [] : [1.3, 1.6]) {
    b.box([hx0, shelf - 0.015, pane], [hx1, shelf, pane + 0.01], p.kioskRoof);
    for (let i = 0; hx0 + 0.06 + i * 0.075 < hx1 - 0.05; i++) {
      // Bottles of differing heights, some gaps: a stocked shelf, not a pattern.
      if (wobble(i * 7 + shelf * 31) > 0.55) {
        continue;
      }
      const bx = hx0 + 0.06 + i * 0.075;
      const h = 0.1 + 0.06 * (wobble(i * 3 + shelf * 17) * 0.5 + 0.5);
      b.box([bx, shelf, pane], [bx + 0.035, shelf + h, pane + 0.01], p.kioskRoof);
    }
  }
  const frame = 0.035;
  const cx = (hx0 + hx1) / 2;
  b.box([cx - 0.015, hy0, pane], [cx + 0.015, hy1, pane + 0.02], p.kioskTrim);
  b.box([hx0 - frame, hy1, pane], [hx1 + frame, hy1 + frame, z1 + 0.01], p.kioskTrim);
  b.box([hx0 - frame, hy0, pane], [hx0, hy1, z1 + 0.01], p.kioskTrim);
  b.box([hx1, hy0, pane], [hx1 + frame, hy1, z1 + 0.01], p.kioskTrim);
  b.box([hx0 - 0.06, hy0 - 0.04, pane], [hx1 + 0.06, hy0, z1 + 0.2], p.kioskTrim);
  const flap = new BoxGeometry(hx1 - hx0 + 0.06, 0.025, 0.42);
  flap.translate(0, 0, 0.21);
  flap.rotateX(-0.45);
  flap.translate(cx, hy1 + frame + 0.01, z1);
  b.add(flap, p.kioskTrim);
  // A small side window toward the house.
  b.box([x1 - 0.045, 1.2, z0 + 0.4], [x1 - 0.015, 1.8, z1 - 0.4], p.hatch, true);
  b.box([x1 - 0.03, 1.8, z0 + 0.37], [x1 + 0.015, 1.84, z1 - 0.37], p.kioskTrim);
  // Flat roof overhanging all round, and a low hipped cap.
  const over = 0.15;
  b.box([x0 - over, eave, z0 - over], [x1 + over, eave + 0.07, z1 + over], p.kioskRoof);
  const cz = (z0 + z1) / 2;
  const cap = new ConeGeometry(Math.SQRT1_2, 0.26, 4, 1);
  cap.rotateY(Math.PI / 4);
  cap.scale(x1 - x0 + over, 1, z1 - z0 + over);
  cap.translate((x0 + x1) / 2, eave + 0.07 + 0.13, cz);
  b.add(cap, p.kioskRoof);
  return piece("kiosk", ...b.meshes());
}

/**
 * The tram stop at the kerb: a grey pole with the yellow disc and its green H on top, the
 * stop's plate "Haltestelle" under it, and a small timetable case.
 */
function tramStop(layout: SceneLayout, p: Palette, quality: Quality): Group {
  const { right, pavement } = layout.street;
  const [x, z] = [right.x0 + 4.9, pavement - 0.22];
  const disc = drawn("stop-disc", stopDisc(), 0.45);
  const { map, aspect } = plate(STOP_NAME, STOP_GREEN, STOP_YELLOW);
  const sign = drawn("stop-plate", map, 0.45);
  const b = new Batch();
  const top = 2.68;
  b.add(new CylinderGeometry(0.035, 0.04, top, 10).translate(x, top / 2, z), p.steel);
  const r = 0.21;
  const cy = top - r - 0.02;
  // The disc faces the street, its rim in the pole's grey.
  const face = new CylinderGeometry(r, r, 0.02, 32);
  face.rotateX(Math.PI / 2);
  face.translate(x, cy, z + 0.05);
  b.add(face, [p.steel, disc, p.steel], true);
  const ph = 0.11;
  const pw = ph * aspect;
  const py = cy - r - 0.05;
  b.box(
    [x - pw / 2, py - ph, z + 0.04],
    [x + pw / 2, py, z + 0.06],
    [p.steel, p.steel, p.steel, p.steel, sign, p.steel],
    true,
  );
  // The timetable case, at eye height (not on the low tier).
  if (quality !== "low") {
    b.box([x - 0.16, 1.25, z + 0.04], [x + 0.16, 1.7, z + 0.09], p.steel);
  }
  const g = piece("haltestelle", ...b.meshes());
  g.userData.text = STOP_NAME;
  return g;
}

/**
 * One tram track down the middle of the road: two rails at standard gauge, set flush, their
 * bright heads read against the asphalt; cut off square at the section either side of the house.
 */
function rails(layout: SceneLayout, p: Palette): Group {
  const { pavement, kerb, road, drop, cut } = layout.street;
  const mid = pavement + kerb + road / 2;
  const gauge = 1.435;
  const top = -drop + 0.004;
  const b = new Batch();
  for (const [x0, x1] of [
    [-SIDE, cut[0]],
    [cut[1], SIDE],
  ] as const) {
    for (const side of [-1, 1]) {
      const z = mid + (side * gauge) / 2;
      // The rail's steel head, worn bright, a hair above the asphalt.
      b.box([x0, -drop - 0.02, z - 0.03], [x1, top, z + 0.03], p.rail);
    }
  }
  return piece("rails", ...b.meshes());
}

/**
 * The Apfelwein tavern's sign: a pine wreath hung from a wrought-iron bracket over the café's
 * door (the right neighbour's door, beside its shopfront).
 */
function wreath(layout: SceneLayout, p: Palette): Group {
  const { right } = layout.street;
  const door = facadeAxes(right.x0, right.x1)[1];
  // High under the upper sills, so on a phone it keeps clear of the café's label.
  const [y, z] = [3.3, 0.42];
  const b = new Batch();
  // Tufts of pine around the ring, overlapping, each a little different: a bound wreath, not a tyre.
  const tufts = 16;
  const radius = 0.2;
  for (let i = 0; i < tufts; i++) {
    const a = (i / tufts) * Math.PI * 2 + 0.2 * wobble(i * 5);
    const r = 0.075 + 0.015 * wobble(i * 11);
    const tuft = new IcosahedronGeometry(r, 0);
    tuft.rotateZ(a);
    tuft.scale(1, 1, 0.75);
    tuft.translate(
      door + Math.cos(a) * (radius + 0.015 * wobble(i * 3)),
      y + Math.sin(a) * (radius + 0.015 * wobble(i * 3)),
      z + 0.02 * wobble(i * 9),
    );
    b.add(tuft, p.pine);
  }
  // The bracket: an arm from the wall, a brace under it, and the short hanger.
  const arm = y + 0.34;
  b.box([door - 0.015, arm, 0], [door + 0.015, arm + 0.03, z + 0.08], p.iron);
  const brace = new CylinderGeometry(0.01, 0.01, Math.hypot(0.3, 0.3), 5);
  brace.rotateX(Math.PI / 4);
  brace.translate(door, arm - 0.15, 0.15);
  b.add(brace, p.iron);
  b.box([door - 0.008, y + 0.24, z - 0.008], [door + 0.008, arm, z + 0.008], p.iron);
  return piece("wreath", ...b.meshes());
}

/** The Bembel's profile, (radius, height) in metres from its foot. */
const PROFILE: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.048, 0],
  [0.052, 0.008],
  [0.064, 0.035],
  [0.074, 0.07],
  [0.078, 0.105],
  [0.074, 0.14],
  [0.064, 0.17],
  [0.05, 0.195],
  [0.042, 0.212],
  [0.044, 0.228],
  [0.047, 0.24],
  [0.04, 0.24],
  [0, 0.232],
];

/**
 * The salt-glazed stoneware's one material, shared by the Bembel and the glass's rim, and a way to
 * put any geometry into the glaze's unpainted grey (the foot's rows of the map).
 */
function stoneware() {
  const rows = PROFILE.length - 1;
  const ware = drawn("bembel", glaze(rows, { lip: 10, belly: [3, 7] }), 0.35);
  const grey = <T extends BufferGeometry>(g: T): T => {
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.5, 0.5 / rows);
    }
    return g;
  };
  return { ware, grey, rows };
}
type Stoneware = ReturnType<typeof stoneware>;

/**
 * The Bembel: a grey salt-glazed stoneware jug with cobalt painting, about 24 cm tall, its
 * handle on one side and the pinched spout on the other; set on the café's table.
 */
function bembel(at: readonly [number, number, number], { ware, grey, rows }: Stoneware): Group {
  const profile = PROFILE;
  const [x, y, z] = at;
  const b = new Batch();
  // Turned like a lathe would turn it: one open ring per profile step, its map rows in step.
  for (let s = 1; s < rows - 2; s++) {
    const [r0, h0] = profile[s] as readonly [number, number];
    const [r1, h1] = profile[s + 1] as readonly [number, number];
    const ring = new CylinderGeometry(r1, r0, h1 - h0, 20, 1, true);
    const uv = ring.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, (s + uv.getY(i)) / rows);
    }
    ring.translate(x, y + (h0 + h1) / 2, z);
    b.add(ring, ware, true);
  }
  // The mouth, closed a little below the lip.
  b.add(grey(new CylinderGeometry(0.041, 0.041, 0.004, 20).translate(x, y + 0.236, z)), ware, true);
  // The handle, on the side away from the laptop.
  const handle = new TorusGeometry(0.05, 0.011, 6, 12, Math.PI);
  handle.rotateZ(-Math.PI / 2);
  handle.translate(x + 0.052, y + 0.15, z);
  b.add(grey(handle), ware, true);
  // The spout, pinched out of the lip opposite the handle.
  const spout = new ConeGeometry(0.016, 0.034, 6);
  spout.rotateZ(Math.PI / 2 - 0.5);
  spout.translate(x - 0.052, y + 0.234, z);
  b.add(grey(spout), ware, true);
  return piece("bembel", ...b.meshes());
}

/**
 * A Gerippter: the ribbed Apfelwein glass, its lozenge cut read as facets. Seen this small, cloudy
 * gold wine under a pale rim reads as the glass; drawn opaque, so it needs no transparent pass.
 */
function glass(at: readonly [number, number, number], { ware, grey }: Stoneware): Group {
  const [x, y, z] = at;
  const wine = standard("#e3a42e", 0.3);
  wine.name = "apfelwein";
  wine.flatShading = true;
  const b = new Batch();
  b.add(new CylinderGeometry(0.037, 0.033, 0.095, 14).translate(x, y + 0.0475, z), wine);
  // The rim above the wine, in the pale grey of the glaze (one material with the Bembel).
  b.add(grey(new CylinderGeometry(0.039, 0.037, 0.025, 14, 1, true).translate(x, y + 0.1075, z)), ware, true);
  return piece("glass", ...b.meshes());
}

/** The Sachsenhausen details, ready to add to the street; wears the house's textures (no normal maps on the low tier). */
export function buildFrankfurt(layout: SceneLayout, textures: HouseTextures, quality: Quality): Group {
  const p = palette();
  const group = new Group();
  group.name = "frankfurt";
  const cafe = layout.rooms.find((r) => r.place === "cafe");
  group.add(
    streetSign(layout),
    kiosk(layout, p, quality),
    tramStop(layout, p, quality),
    rails(layout, p),
    wreath(layout, p),
  );
  if (cafe !== undefined) {
    // On the table, right of the parasol's pole as the camera sees it: the laptop is on its left.
    const [px, , pz] = cafe.light;
    const top = cafe.furniture.find((f) => f.model === "laptop")?.at[1] ?? 0.7;
    const ware = stoneware();
    const tableware = [bembel([px + 0.4, top, pz - 0.1], ware), glass([px + 0.42, top, pz + 0.3], ware)];
    group.add(...tableware);
  }
  dressHouse(group, textures, quality);
  return group;
}
