// Prints the link preview picture into the built site.
//
//   pnpm run build && pnpm run print
//
// The picture is a photo of the page at /link-preview, taken with the
// same browser the tests use. CI runs this after the build and before
// the browser tests, so the tests see the picture a visitor would get.
//
// No server is started. The browser's requests are answered straight
// from the built folder. A request for anything that is not there stops
// the run, and so does a typeface that did not load. A picture drawn
// with a stand-in typeface would be wrong and would not say so.

import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { chromium } from "@playwright/test";
import { picture, pngSize } from "./src/lib/link-preview.ts";

const built = join(import.meta.dirname, "dist");
// The browser needs some address to ask for. Nothing is sent to it.
const origin = "https://jeremiahcarreon.com";
const typefaces = ["Archivo", "OCR B"];

const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".woff2", "font/woff2"],
]);

/** The built file that answers an address, with its type. */
function fileFor(address: URL): { file: string; type: string } | undefined {
  if (address.origin !== origin) return undefined;
  // A page is written as link-preview.html and served at /link-preview.
  const path =
    extname(address.pathname) === ""
      ? `${address.pathname}.html`
      : address.pathname;
  const file = join(built, normalize(path));
  const type = types.get(extname(file));
  if (type === undefined || !file.startsWith(built + sep)) return undefined;
  if (!existsSync(file) || !statSync(file).isFile()) return undefined;
  return { file, type };
}

function stop(problem: string): never {
  console.error(problem);
  process.exit(1);
}

if (!existsSync(join(built, `${picture.page}.html`))) {
  stop("The built site is not there. Run `pnpm run build` first.");
}

const browser = await chromium.launch();
let shot: Buffer;
let loaded: string[];
const unanswered: string[] = [];
try {
  const page = await browser.newPage({
    viewport: { width: picture.width, height: picture.height },
    deviceScaleFactor: 1,
  });
  await page.route("**/*", async (route) => {
    const address = new URL(route.request().url());
    const found = fileFor(address);
    if (found === undefined) {
      unanswered.push(address.href);
      await route.abort();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: found.type,
      body: readFileSync(found.file),
    });
  });
  await page.goto(`${origin}${picture.page}`);
  await page.evaluate(() => document.fonts.ready);
  loaded = await page.evaluate(() => {
    const families: string[] = [];
    document.fonts.forEach((face) => {
      if (face.status === "loaded") {
        families.push(face.family.replaceAll('"', ""));
      }
    });
    return families;
  });
  shot = await page.screenshot({
    type: "png",
    clip: { x: 0, y: 0, width: picture.width, height: picture.height },
    animations: "disabled",
    scale: "css",
  });
} finally {
  await browser.close();
}

if (unanswered.length > 0) {
  stop(
    `The page asked for something the built site does not hold: ${unanswered.join(", ")}`,
  );
}
for (const typeface of typefaces) {
  if (!loaded.includes(typeface)) {
    stop(`The typeface ${typeface} did not load, so no picture was written.`);
  }
}
const size = pngSize(shot);
if (size.width !== picture.width || size.height !== picture.height) {
  stop(
    `The picture came out ${String(size.width)} by ${String(size.height)} pixels, not ${String(picture.width)} by ${String(picture.height)}.`,
  );
}

writeFileSync(join(built, picture.path), shot);
console.log(
  `Printed ${picture.path}: ${String(size.width)} by ${String(size.height)} pixels, ${String(shot.length)} bytes.`,
);
