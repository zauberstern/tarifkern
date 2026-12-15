// Packs CC0 surface textures (Poly Haven) for the house into small WebP maps:
// a 512 px colour map and a 256 px normal map per material.
//
//   node scripts/house-textures.mjs <name>=<colour.jpg>[,<normal.jpg>] [...]
//
// e.g. oak=/tmp/src/wood_floor/wood_floor_diff_1k.jpg,/tmp/src/wood_floor/wood_floor_nor_gl_1k.jpg
// Writes public/house/tex/<name>.webp and, when a normal map is given, <name>-n.webp. Leave the
// normal map out where the source's relief is too fine to survive 256 px (it packs to a flat map). Needs cwebp and dwebp (libwebp) on PATH.
//
// The colour map is made neutral: each channel is scaled so its mean (in linear light) is
// DETAIL_MEAN, and its spread around that mean is scaled by the material's contrast. The scene
// then tints it with the room's own colour divided by DETAIL_MEAN, so a textured surface keeps
// the average colour it had when it was flat and only gains grain.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Mean of every channel of a packed colour map, in linear light; mirrored in textures.ts. */
export const DETAIL_MEAN = 0.7;

/** How much of the source's variation survives: below 1 calms a busy photo. */
export const CONTRAST = {
  oak: 0.85,
  plaster: 0.45,
  tiles: 1,
  sandstone: 0.8,
  rooftile: 0.8,
  cobbles: 0.7,
  concrete: 0.35,
};

const COLOUR_SIZE = 512;
const NORMAL_SIZE = 256;
const QUALITY = "80";

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Reads a PAM (as dwebp -pam writes it): header lines, then RGBA bytes. */
function readPam(bytes) {
  const end = bytes.indexOf("ENDHDR\n");
  const header = bytes.subarray(0, end).toString("latin1");
  const field = (key) => Number(new RegExp(`${key} (\\d+)`).exec(header)?.[1]);
  return {
    width: field("WIDTH"),
    height: field("HEIGHT"),
    depth: field("DEPTH"),
    data: bytes.subarray(end + "ENDHDR\n".length),
  };
}

function writePam(path, { width, height, depth, data }) {
  const header = `P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH ${depth}\nMAXVAL 255\nTUPLTYPE ${depth === 4 ? "RGB_ALPHA" : "RGB"}\nENDHDR\n`;
  writeFileSync(path, Buffer.concat([Buffer.from(header, "latin1"), data]));
}

/** Neutral, calmed colour: per-channel linear mean to DETAIL_MEAN, spread scaled by `contrast`. */
export function neutralise(image, contrast) {
  const { depth, data } = image;
  const pixels = data.length / depth;
  const mean = [0, 0, 0];
  for (let i = 0; i < pixels; i++) {
    for (let c = 0; c < 3; c++) {
      mean[c] += toLinear(data[i * depth + c] / 255);
    }
  }
  for (let c = 0; c < 3; c++) {
    mean[c] /= pixels;
  }
  const out = Buffer.from(data);
  for (let i = 0; i < pixels; i++) {
    for (let c = 0; c < 3; c++) {
      const scaled = (toLinear(data[i * depth + c] / 255) * DETAIL_MEAN) / mean[c];
      const v = Math.min(1, Math.max(0, DETAIL_MEAN + contrast * (scaled - DETAIL_MEAN)));
      out[i * depth + c] = Math.round(toSrgb(v) * 255);
    }
  }
  return { ...image, data: out };
}

function pack(name, colour, normal, outDir, work) {
  const contrast = CONTRAST[name];
  if (contrast === undefined) {
    throw new Error(`unknown texture ${name}; known: ${Object.keys(CONTRAST).join(", ")}`);
  }
  const small = join(work, `${name}.webp`);
  const raw = join(work, `${name}.pam`);
  execFileSync("cwebp", ["-quiet", "-lossless", "-resize", `${COLOUR_SIZE}`, `${COLOUR_SIZE}`, colour, "-o", small]);
  execFileSync("dwebp", ["-quiet", small, "-pam", "-o", raw]);
  const calm = join(work, `${name}-calm.pam`);
  writePam(calm, neutralise(readPam(readFileSync(raw)), contrast));
  const colourOut = join(outDir, `${name}.webp`);
  execFileSync("cwebp", ["-quiet", "-q", QUALITY, "-m", "6", "-noalpha", calm, "-o", colourOut]);
  const size = (p) => readFileSync(p).length;
  if (normal === undefined) {
    console.log(`${name}: ${size(colourOut)} B colour, no normal`);
    return;
  }
  const normalOut = join(outDir, `${name}-n.webp`);
  execFileSync("cwebp", [
    "-quiet",
    "-q",
    QUALITY,
    "-m",
    "6",
    "-noalpha",
    "-resize",
    `${NORMAL_SIZE}`,
    `${NORMAL_SIZE}`,
    normal,
    "-o",
    normalOut,
  ]);
  console.log(`${name}: ${size(colourOut)} B colour, ${size(normalOut)} B normal`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = new URL("../public/house/tex/", import.meta.url).pathname;
  const work = mkdtempSync(join(tmpdir(), "house-tex-"));
  try {
    execFileSync("mkdir", ["-p", outDir]);
    for (const arg of process.argv.slice(2)) {
      const [name, paths] = arg.split("=");
      const [colour, normal] = (paths ?? "").split(",");
      if (name === undefined || colour === undefined || colour === "") {
        throw new Error(`expected <name>=<colour>[,<normal>], got ${arg}`);
      }
      pack(name, colour, normal, outDir, work);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
