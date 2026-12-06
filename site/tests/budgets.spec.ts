import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";

// The budgets, from the brief, for the home page and for /create. They
// count what a browser downloads before the visitor does anything. /create
// has the home page's budgets. It loads the stage's engine and a job's kit
// only once the chat draws a script, so neither counts here.
//
// A budget can be tightened. Never loosen one without asking the owner.
const JAVASCRIPT_BUDGET = 30_000; // bytes, compressed
const PAGE_BUDGET = 200_000; // bytes in total, fonts included

// Text travels compressed. Fonts and images are compressed already. The
// test server sends everything as is, so the test does the compressing,
// with gzip. The live site may use a stronger method, so the real numbers
// can only be smaller.
const TEXT = /^(text\/|application\/(javascript|json|xml)|image\/svg\+xml)/;

interface Download {
  url: string;
  kind: string;
  bytes: number;
}

async function downloadsFor(
  page: import("@playwright/test").Page,
  path: string,
): Promise<Download[]> {
  const pending: Promise<Download>[] = [];
  page.on("response", (response) => {
    pending.push(
      (async () => {
        const body = await response.body();
        const type = response.headers()["content-type"] ?? "";
        return {
          url: response.url(),
          kind: response.request().resourceType(),
          bytes: TEXT.test(type) ? gzipSync(body).length : body.length,
        };
      })(),
    );
  });
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  return Promise.all(pending);
}

// Each page these budgets hold, by its address and its name in the log.
const PAGES = [
  { path: "/", name: "Home page" },
  { path: "/create", name: "/create" },
];

for (const { path, name } of PAGES) {
  test.describe(`${name}: the budgets, before any click`, () => {
    test("the test sees the page, its styles, and its fonts", async ({
      page,
    }) => {
      const kinds = (await downloadsFor(page, path)).map((item) => item.kind);
      expect(kinds).toContain("document");
      expect(kinds).toContain("stylesheet");
      expect(kinds).toContain("font");
    });

    test(`JavaScript stays within ${String(JAVASCRIPT_BUDGET / 1000)} KB, compressed`, async ({
      page,
    }) => {
      const downloads = await downloadsFor(page, path);
      const files = downloads
        .filter((item) => item.kind === "script")
        .reduce((sum, item) => sum + item.bytes, 0);
      // A script written into the page counts too.
      const inline = await page
        .locator('script:not([src]):not([type="application/ld+json"])')
        .evaluateAll((scripts) => scripts.map((script) => script.textContent));
      const written = inline.reduce(
        (sum, text) => sum + gzipSync(text).length,
        0,
      );
      test.info().annotations.push({
        type: "measured",
        description: `${String(files + written)} bytes of JavaScript`,
      });
      expect(files + written).toBeLessThanOrEqual(JAVASCRIPT_BUDGET);
    });

    test(`the whole page stays within ${String(PAGE_BUDGET / 1000)} KB, fonts included`, async ({
      page,
    }) => {
      const downloads = await downloadsFor(page, path);
      const total = downloads.reduce((sum, item) => sum + item.bytes, 0);
      test.info().annotations.push({
        type: "measured",
        description: `${String(total)} bytes in ${String(downloads.length)} files`,
      });
      console.log(
        `${name}: ${String(total)} bytes in ${String(downloads.length)} files.`,
      );
      for (const item of downloads) {
        console.log(
          `  ${String(item.bytes).padStart(7)}  ${item.kind.padEnd(10)}  ${new URL(item.url).pathname}`,
        );
      }
      expect(total).toBeLessThanOrEqual(PAGE_BUDGET);
    });
  });
}
