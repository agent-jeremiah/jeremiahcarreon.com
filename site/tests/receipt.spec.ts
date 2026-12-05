import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

// The build receipt has to be true. These tests compare what the page
// prints with what git and the environment say, and scan the barcode
// with a real reader.
//
// They read the strip at the bottom of the home page's label. The foot of
// every page carries the same facts as a label of its own, and
// footer-receipt.spec.ts holds that one.

const repo = "https://github.com/jeremiahcarreon/jeremiahcarreon.com";

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

const commit = git("rev-parse", "HEAD");
const short = commit.slice(0, 7);

test.beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasm = readFileSync(
    require.resolve("zxing-wasm/reader/zxing_reader.wasm"),
  );
  await prepareZXingModule({
    overrides: { wasmBinary: new Uint8Array(wasm).buffer },
    fireImmediately: true,
  });
});

test.describe("the build receipt on the home page", () => {
  test("names the commit the site was built from", async ({ page }) => {
    await page.goto("/");
    const link = page.locator(".strip .hri a");
    await expect(link).toHaveText(short);
    await expect(link).toHaveAttribute("href", `${repo}/commit/${commit}`);
  });

  test("gives the build time in UTC, and it is recent", async ({ page }) => {
    await page.goto("/");
    const time = page.locator(".strip time");
    const stamp = (await time.getAttribute("datetime")) ?? "";
    expect(stamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    const minutesAgo = (Date.now() - Date.parse(stamp)) / 60_000;
    expect(minutesAgo).toBeGreaterThanOrEqual(0);
    expect(minutesAgo).toBeLessThan(60);
    await expect(time).toContainText("UTC");
  });

  test("links to the CI run only when this repo's CI made the build", async ({
    page,
  }) => {
    await page.goto("/");
    const runId = process.env.GITHUB_RUN_ID ?? "";
    const byThisRepo =
      process.env.GITHUB_ACTIONS === "true" &&
      `https://github.com/${process.env.GITHUB_REPOSITORY ?? ""}` === repo;
    if (byThisRepo) {
      await expect(
        page.locator(".strip").getByRole("link", { name: runId }),
      ).toHaveAttribute("href", `${repo}/actions/runs/${runId}`);
    } else {
      await expect(page.locator(".strip").getByText("CI run")).toHaveCount(0);
    }
  });

  test("says so when the build holds changes that are not in the commit", async ({
    page,
  }) => {
    await page.goto("/");
    const dirty = git("status", "--porcelain") !== "";
    await expect(
      page
        .locator(".strip")
        .getByText("Built with changes that are not in this commit."),
    ).toHaveCount(dirty ? 1 : 0);
  });
});

test.describe("the barcode", () => {
  for (const { name, width, height, scale } of [
    { name: "a phone", width: 375, height: 812, scale: 1 },
    { name: "the narrowest phone", width: 320, height: 640, scale: 1 },
    { name: "a sharp phone screen", width: 375, height: 812, scale: 3 },
    { name: "a desktop", width: 1440, height: 900, scale: 1 },
  ]) {
    test(`scans to the short commit ID on ${name}`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: scale,
      });
      const page = await context.newPage();
      await page.goto("/");
      const picture = await page.locator(".strip .barcode").screenshot();
      const found = await readBarcodes(new Uint8Array(picture), {
        formats: ["Code128"],
      });
      expect(found.map((result) => result.text)).toEqual([short]);
      await context.close();
    });
  }

  test("is drawn at its own size, 2 whole pixels per module, never scaled", async ({
    page,
  }) => {
    await page.goto("/");
    const barcode = page.locator(".strip .barcode");
    // 7 characters take 112 modules. The quiet zones add 10 on each side.
    const modules = 7 * 11 + 35 + 2 * 10;
    await expect(barcode).toHaveAttribute("width", String(modules * 2));
    const box = await barcode.boundingBox();
    expect(box?.width).toBe(modules * 2);
    const bars = await barcode
      .locator("rect")
      .evaluateAll((rects) =>
        rects.map((rect) => [
          Number(rect.getAttribute("x") ?? "0"),
          Number(rect.getAttribute("width")),
        ]),
      );
    for (const [x, barWidth] of bars) {
      expect(x % 2).toBe(0);
      expect(barWidth % 2).toBe(0);
    }
  });

  test("keeps its quiet zones clear of the label's rules", async ({ page }) => {
    await page.goto("/");
    const box = await page.locator(".strip .barcode").boundingBox();
    const cell = await page.locator(".strip .trk").boundingBox();
    expect(box).not.toBeNull();
    expect(cell).not.toBeNull();
    expect(box?.x ?? 0).toBeGreaterThanOrEqual(cell?.x ?? Infinity);
    expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(
      (cell?.x ?? 0) + (cell?.width ?? 0),
    );
  });

  test("says what it holds, for a visitor who can't see it", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.locator(".strip").getByRole("img", {
        name: `Barcode of the short commit ID, ${short}.`,
      }),
    ).toBeVisible();
  });
});
