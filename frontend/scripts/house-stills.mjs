// Renders the house into still images for browsers without WebGL2: the same scene, drawn by
// the dev-only atelier page, photographed with every room dark (base), every room lit (good,
// wait) and every room quiet (none: open or not used). The page then shows a room's state by
// clipping that still to the room's outline. Note anchors are recorded with the outlines.
//
//   node scripts/house-stills.mjs
//
// Writes public/house/stills/{base,good,wait,none}-{1600,800}.webp and src/app/houseStills.json.
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const ROOT = new URL("..", import.meta.url);
const OUT = new URL("public/house/stills/", ROOT);
const OUTLINE = new URL("src/app/houseStills.json", ROOT);
/** 16:10 from the small breakpoint up, 4:5 below it: the shapes the page reserves. */
const SIZES = [
  { name: "1600", width: 1600, height: 1000 },
  { name: "800", width: 800, height: 1000 },
];
const TONES = [
  // Every room dark with its damage showing, except the roof: loose tiles lie above the roof line,
  // outside any outline, and would show on a roof that is insured. Dark alone says it there.
  { name: "base", tones: "dach:none,terrasse:bad,kueche:bad,flur:bad,bad:bad,keller:bad,cafe:bad" },
  { name: "good", tones: "all-good" },
  { name: "wait", tones: "all-wait" },
  // Open or not used: dark grey, no damage in sight (the base would paint it "not insured").
  // No bike in the hall, no laptop on the café table: the quiet still is also the unused one.
  { name: "none", tones: "all-none&unused=flur,cafe" },
];
const QUALITY = 0.76;

const server = await createServer({ root: ROOT.pathname, logLevel: "error", server: { port: 5199, strictPort: true } });
await server.listen();
// A real GPU where the platform offers one; SwiftShader otherwise (slow, same picture).
const browser = await chromium.launch({ args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"] });
const outlines = {};
let total = 0;
try {
  await mkdir(OUT, { recursive: true });
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size.width, height: size.height } });
    for (const tone of TONES) {
      await page.goto(`http://localhost:5199/haus-atelier?tones=${tone.tones}&calm=1&quality=high`);
      await page.waitForSelector("body[data-outline]", { state: "attached", timeout: 120_000 });
      await settle(page);
      if (tone.name === "base") {
        outlines[size.name] = JSON.parse(await page.getAttribute("body", "data-outline"));
      }
      await page.addStyleTag({ content: "[data-label]{visibility:hidden !important}" });
      const png = await page.getByTestId("house-scene").screenshot({ type: "png" });
      const webp = await page.evaluate(
        async ([b64, quality]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${b64}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          canvas.getContext("2d").drawImage(image, 0, 0);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let text = "";
          for (const byte of bytes) {
            text += String.fromCharCode(byte);
          }
          return btoa(text);
        },
        [png.toString("base64"), QUALITY],
      );
      const bytes = Buffer.from(webp, "base64");
      total += bytes.length;
      await writeFile(new URL(`${tone.name}-${size.name}.webp`, OUT), bytes);
      console.log(`stills: ${tone.name}-${size.name}.webp ${(bytes.length / 1000).toFixed(1)} kB`);
    }
    await page.close();
  }
  await writeFile(OUTLINE, `${JSON.stringify(outlines, null, 2)}\n`);
  console.log(`stills: ${(total / 1000).toFixed(1)} kB in all; outlines in src/app/houseStills.json`);
} finally {
  await browser.close();
  await server.close();
}

/** Waits until no frame has been drawn for a second: lights faded in, shadows settled. */
async function settle(page) {
  const scene = page.getByTestId("house-scene");
  let last = -1;
  for (let i = 0; i < 120; i += 1) {
    const now = Number(await scene.getAttribute("data-frames"));
    if (now === last && now > 0) {
      return;
    }
    last = now;
    await page.waitForTimeout(1_000);
  }
  throw new Error("the scene never came to rest");
}
