// Fails the build when a chunk outgrows its budget (gzip bytes), or when three.js
// leaks into the entry chunk, which must stay small for the first quote on a phone.
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const BUDGETS = [
  { name: "entry", pattern: /^index-.*\.js$/, maxGzip: 125_000 },
  { name: "3D house", pattern: /^HouseScene-.*\.js$/, maxGzip: 180_000 },
];
const dir = new URL("../dist/assets/", import.meta.url);
const files = readdirSync(dir);
let failed = false;
for (const budget of BUDGETS) {
  const matches = files.filter((f) => budget.pattern.test(f));
  if (matches.length !== 1) {
    console.error(`budget: expected one ${budget.name} chunk, found ${matches.length}`);
    failed = true;
    continue;
  }
  const source = readFileSync(new URL(matches[0], dir));
  const size = gzipSync(source, { level: 9 }).length;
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
process.exit(failed ? 1 : 0);
