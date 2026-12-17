// Fails the build when a chunk outgrows its budget (gzip bytes), or when three.js
// leaks into the entry chunk, which must stay small for the first quote on a phone.
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const BUDGETS = [
  { name: "entry", pattern: /^index-.*\.js$/, maxGzip: 125_000 },
  { name: "3D house", pattern: /^HouseScene-.*\.js$/, maxGzip: 180_000 },
  { name: "house page", pattern: /^HousePage-.*\.js$/, maxGzip: 40_000 },
  { name: "house street", pattern: /^street-.*\.js$/, maxGzip: 30_000 },
];
const dir = new URL("../dist/assets/", import.meta.url);
const files = readdirSync(dir);
/** A chunk and, recursively, the chunks named in its static `import … from "./x.js"` statements. */
function withStaticImports(chunk, seen = new Set()) {
  if (seen.has(chunk)) {
    return [];
  }
  seen.add(chunk);
  const code = readFileSync(new URL(chunk, dir), "utf8");
  const imported = [...code.matchAll(/(?:^|;)\s*import\s*(?:[^"'();]*?from\s*)?["']\.\/([^"']+\.js)["']/g)].map(
    (m) => m[1],
  );
  return [chunk, ...imported.flatMap((next) => withStaticImports(next, seen))];
}
let failed = false;
for (const budget of BUDGETS) {
  const matches = files.filter((f) => budget.pattern.test(f));
  if (matches.length !== 1) {
    console.error(`budget: expected one ${budget.name} chunk, found ${matches.length}`);
    failed = true;
    continue;
  }
  // The entry counts with every chunk it imports statically: the browser loads them all before the first paint.
  const loaded = budget.name === "entry" ? withStaticImports(matches[0]) : [matches[0]];
  const source = Buffer.concat(loaded.map((f) => readFileSync(new URL(f, dir))));
  const size = loaded.reduce((sum, f) => sum + gzipSync(readFileSync(new URL(f, dir)), { level: 9 }).length, 0);
  const ok = size <= budget.maxGzip;
  console.log(
    `budget: ${budget.name} ${(size / 1000).toFixed(1)} kB gzip (max ${budget.maxGzip / 1000} kB) ${ok ? "ok" : "OVER"}`,
  );
  failed ||= !ok;
  if (budget.name === "entry" && source.includes("WebGLRenderer")) {
    console.error("budget: three.js is in the entry chunk; it must load lazily");
    failed = true;
  }
}
// Files the house fetches after the page is usable: models and sky light, and the stills.
const ASSET_BUDGETS = [
  { name: "house model + sky", files: ["house/furniture.glb", "house/sky.hdr"], maxGzip: 600_000 },
  { name: "house stills", dir: "house/stills/", pattern: /\.webp$/, maxGzip: 400_000 },
  { name: "house textures", dir: "house/tex/", pattern: /\.webp$/, maxGzip: 450_000 },
];
const dist = new URL("../dist/", import.meta.url);
for (const budget of ASSET_BUDGETS) {
  let names = budget.files ?? [];
  if (budget.dir !== undefined) {
    let listed = [];
    try {
      listed = readdirSync(new URL(budget.dir, dist));
    } catch {
      console.log(`budget: ${budget.name} not built yet, skipped`);
      continue;
    }
    names = listed.filter((f) => budget.pattern.test(f)).map((f) => budget.dir + f);
  }
  const size = names.reduce((sum, name) => sum + gzipSync(readFileSync(new URL(name, dist)), { level: 9 }).length, 0);
  const ok = size <= budget.maxGzip;
  console.log(
    `budget: ${budget.name} ${(size / 1000).toFixed(1)} kB gzip (max ${budget.maxGzip / 1000} kB) ${ok ? "ok" : "OVER"}`,
  );
  failed ||= !ok;
}
process.exit(failed ? 1 : 0);
