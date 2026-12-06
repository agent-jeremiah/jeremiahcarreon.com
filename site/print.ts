// Prints files into the built site: the link preview pictures, and the
// resume as a PDF.
//
//   pnpm run build && pnpm run print
//
// It prints into site/dist. A test hands it another folder to print into.
//
// Each picture is made in two photos. The first is of the monitor's
// screen on the real page, with its script running, stopped at the step
// that shows the job best. The second is of the picture's own page under
// /link-preview, which shows that first photo in a drawn monitor. Both
// photos are written, so the second page can be opened and compared.
// Which pictures there are, and each one's step, the print reads from
// those built pages. It runs under Node, where the build's list of job
// folders can't be read.
// The PDF is the page at /resume, printed on US Letter. All of it is made
// with the same browser the tests use. CI runs this after the build and
// before the browser tests, so the tests see the files a visitor would
// get. None of it is part of what a page loads, so it is outside the
// page's budgets.
//
// No server is started. The browser's requests are answered straight
// from the built folder. A request for anything that is not there stops
// the run, and so does a typeface that did not load. A picture or a page
// drawn with a stand-in typeface would be wrong and would not say so.
//
// The PDF is read back before it is written. If it is not two pages of
// US Letter, or a picture is the wrong size or too heavy for LinkedIn,
// nothing is written and the run stops.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import {
  pictureFromPage,
  pictureProblems,
  SIZE,
  type Picture,
} from "./src/lib/preview-file.ts";
import { readPdf } from "./src/lib/pdf.ts";
import { pdfProblems, resumePdf } from "./src/lib/resume-pdf.ts";

const built = process.argv[2] ?? join(import.meta.dirname, "dist");
// The browser needs some address to ask for. Nothing is sent to it.
const origin = "https://jeremiahcarreon.com";

const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
  [".woff2", "font/woff2"],
]);

/** The built file that answers an address, with its type. */
function fileFor(address: URL): { file: string; type: string } | undefined {
  if (address.origin !== origin) return undefined;
  // A page is written as link-preview.html and served at /link-preview.
  // The home page is index.html.
  const path =
    address.pathname === "/"
      ? "/index.html"
      : extname(address.pathname) === ""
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

/** A reason to stop that is found while the browser is open. */
class Problem extends Error {}

/**
 * Opens one built page, with every request answered from the built
 * folder. It stops the run if the page asked for something that is not
 * there, or if one of its typefaces did not load.
 */
async function open(
  browser: Browser,
  path: string,
  typefaces: string[],
  viewport?: { width: number; height: number },
  media: "screen" | "print" = "screen",
  more: {
    /** Let the page's own script run. Only the screen photos need it. */
    scripts?: boolean;
    /** Files made in this run and not written yet, by address. */
    made?: Map<string, Buffer>;
  } = {},
): Promise<Page> {
  const page = await browser.newPage(
    viewport === undefined
      ? {}
      : { viewport, deviceScaleFactor: 1, reducedMotion: "reduce" },
  );
  // The resume is opened as paper from the start. Paper has its own
  // typeface, and that is the one that has to load.
  await page.emulateMedia({ media });
  const unanswered: string[] = [];
  await page.route("**/*", async (route) => {
    // What goes on paper, and around the screen in a preview picture, is
    // the page as it is built. A script is not fetched there, so nothing
    // a script adds in a visitor's browser can be part of either. The
    // screen photo is the one place a script runs, because the scene
    // only moves to a step with its player.
    if (route.request().resourceType() === "script" && !more.scripts) {
      await route.abort();
      return;
    }
    const address = new URL(route.request().url());
    const fresh = more.made?.get(address.pathname);
    if (address.origin === origin && fresh !== undefined) {
      await route.fulfill({
        status: 200,
        contentType: "image/png",
        body: fresh,
      });
      return;
    }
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
  await page.goto(`${origin}${path}`);
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() => {
    const families: string[] = [];
    document.fonts.forEach((face) => {
      if (face.status === "loaded") {
        families.push(face.family.replaceAll('"', ""));
      }
    });
    return families;
  });
  if (unanswered.length > 0) {
    throw new Problem(
      `The page ${path} asked for something the built site does not hold: ${unanswered.join(", ")}`,
    );
  }
  for (const typeface of typefaces) {
    if (!loaded.includes(typeface)) {
      throw new Problem(
        `The typeface ${typeface} did not load on ${path}, so nothing was written.`,
      );
    }
  }
  return page;
}

for (const path of ["/link-preview", resumePdf.page]) {
  if (!existsSync(join(built, `${path}.html`))) {
    stop("The built site is not there. Run `pnpm run build` first.");
  }
}

// The home page's picture is a photo of /link-preview. Each job's is a
// photo of its page in /link-preview/. The build makes one for each job
// with a scene.
const jobPages = existsSync(join(built, "link-preview"))
  ? readdirSync(join(built, "link-preview"))
      .filter((name) => name.endsWith(".html"))
      .sort()
      .map((name) => `/link-preview/${name.slice(0, -".html".length)}`)
  : [];
let pictures: Picture[];
try {
  pictures = ["/link-preview", ...jobPages].map((page) =>
    pictureFromPage(page, readFileSync(join(built, `${page}.html`), "utf8")),
  );
} catch (error) {
  stop(error instanceof Error ? error.message : String(error));
}

// The screen is photographed on a wide screen, where it is about 16 by 9,
// the shape the picture's monitor shows it in.
const WIDE = { width: 1280, height: 900 };

/** The photo of the monitor's screen on a real page, at the picture's step. */
async function shootScreen(browser: Browser, one: Picture): Promise<Buffer> {
  const page = await open(
    browser,
    one.from,
    ["Inter", "Sora"],
    WIDE,
    "screen",
    {
      scripts: true,
    },
  );
  if (one.step !== undefined) {
    // The player's own button for the step. Its name starts with the
    // step's number and holds its caption.
    await page
      .getByRole("group", { name: "Steps" })
      .getByRole("button", {
        name: `Step ${String(one.step.number)}: ${one.step.caption}`,
      })
      .click();
  }
  // The tape is a list of words, too small to read in a preview.
  const tape = page.locator('[data-action="tape"][aria-pressed="true"]');
  if ((await tape.count()) > 0) await tape.click();
  // With reduced motion every move is done at once. This waits out the
  // last frame the player asked for.
  await page.waitForTimeout(400);
  const screen = page.locator("[data-screen]");
  if ((await screen.count()) !== 1) {
    throw new Problem(`The page ${one.from} has no one screen to photograph.`);
  }
  const shot = await screen.screenshot({
    type: "png",
    animations: "disabled",
    scale: "css",
  });
  await page.close();
  return shot;
}

/** Every picture and the PDF, as bytes, by address. Nothing is written here. */
async function printAll(): Promise<Map<string, Buffer>> {
  const made = new Map<string, Buffer>();
  const browser = await chromium.launch();
  try {
    for (const one of pictures) {
      made.set(one.screen, await shootScreen(browser, one));
      const preview = await open(
        browser,
        one.page,
        ["Inter", "Sora"],
        SIZE,
        "screen",
        { made },
      );
      made.set(
        one.path,
        await preview.screenshot({
          type: "png",
          clip: { x: 0, y: 0, ...SIZE },
          animations: "disabled",
          scale: "css",
        }),
      );
      await preview.close();
    }

    // The page's own print styles decide how it looks on paper. The tags
    // and the outline are for a screen reader and for a list of sections.
    const resume = await open(
      browser,
      resumePdf.page,
      ["Archivo"],
      undefined,
      "print",
    );
    made.set(
      resumePdf.path,
      await resume.pdf({
        format: "Letter",
        printBackground: true,
        tagged: true,
        outline: true,
      }),
    );
    return made;
  } finally {
    await browser.close();
  }
}

let made: Map<string, Buffer>;
try {
  made = await printAll();
} catch (error) {
  if (error instanceof Problem) stop(error.message);
  throw error;
}

const problems = pictures.flatMap((one) =>
  pictureProblems(one.path, made.get(one.path) ?? new Uint8Array()),
);
if (problems.length > 0) {
  stop(
    [...problems, "So no picture and no resume PDF were written."].join("\n"),
  );
}

const pdf = made.get(resumePdf.path) ?? Buffer.alloc(0);
const pdfWrong = pdfProblems(await readPdf(new Uint8Array(pdf)));
if (pdfWrong.length > 0) {
  stop([...pdfWrong, "So no resume PDF was written."].join("\n"));
}

mkdirSync(join(built, "link-preview", "screen"), { recursive: true });
for (const one of pictures) {
  for (const path of [one.screen, one.path]) {
    const bytes = made.get(path) ?? Buffer.alloc(0);
    writeFileSync(join(built, path), bytes);
    console.log(`Printed ${path}: ${String(bytes.length)} bytes.`);
  }
}
writeFileSync(join(built, resumePdf.path), pdf);
console.log(
  `Printed ${resumePdf.path}: ${String(resumePdf.pages)} pages of US Letter, ${String(pdf.length)} bytes.`,
);
