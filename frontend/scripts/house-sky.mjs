// Shrinks a Radiance .hdr sky (Poly Haven, CC0) to 256×128 for environment lighting.
// Run once: node scripts/house-sky.mjs <input_1k.hdr> public/house/sky.hdr
import { readFileSync, writeFileSync } from "node:fs";

const WIDTH = 256;
const HEIGHT = 128;

/** Decodes RGBE scanlines (new-style run-length or flat) into linear float RGB. */
export function decode(bytes) {
  let at = 0;
  const line = () => {
    const end = bytes.indexOf(0x0a, at);
    const text = bytes.subarray(at, end).toString("latin1");
    at = end + 1;
    return text;
  };
  if (!line().startsWith("#?")) {
    throw new Error("not a Radiance file");
  }
  while (line() !== "") {
    // header lines up to the blank line
  }
  const [, h, , w] = line().split(" ");
  const width = Number(w);
  const height = Number(h);
  const rgb = new Float32Array(width * height * 3);
  const scan = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    if (bytes[at] === 2 && bytes[at + 1] === 2) {
      at += 4;
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < width) {
          let n = bytes[at++];
          if (n > 128) {
            n -= 128;
            const v = bytes[at++];
            for (let k = 0; k < n; k++) scan[x++ * 4 + c] = v;
          } else {
            for (let k = 0; k < n; k++) scan[x++ * 4 + c] = bytes[at++];
          }
        }
      }
    } else {
      scan.set(bytes.subarray(at, at + width * 4));
      at += width * 4;
    }
    for (let x = 0; x < width; x++) {
      const e = scan[x * 4 + 3];
      const f = e === 0 ? 0 : 2 ** (e - 136);
      for (let c = 0; c < 3; c++) rgb[(y * width + x) * 3 + c] = scan[x * 4 + c] * f;
    }
  }
  return { width, height, rgb };
}

export function encode(width, height, rgb) {
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`, "latin1");
  const body = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
    const m = Math.max(r, g, b);
    if (m < 1e-32) continue;
    const e = Math.ceil(Math.log2(m) + 1e-9);
    const f = 256 / 2 ** e;
    body.set(
      [Math.min(255, Math.floor(r * f)), Math.min(255, Math.floor(g * f)), Math.min(255, Math.floor(b * f)), e + 128],
      i * 4,
    );
  }
  return Buffer.concat([head, body]);
}

export function shrink({ width, height, rgb }) {
  const out = new Float32Array(WIDTH * HEIGHT * 3);
  const sx = width / WIDTH;
  const sy = height / HEIGHT;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let j = 0; j < sy; j++)
          for (let i = 0; i < sx; i++) sum += rgb[((y * sy + j) * width + x * sx + i) * 3 + c];
        out[(y * WIDTH + x) * 3 + c] = sum / (sx * sy);
      }
    }
  }
  return out;
}

if (process.argv[2] !== undefined && process.argv[3] !== undefined) {
  writeFileSync(process.argv[3], encode(WIDTH, HEIGHT, shrink(decode(readFileSync(process.argv[2])))));
  console.log(`house: wrote ${process.argv[3]}`);
}
