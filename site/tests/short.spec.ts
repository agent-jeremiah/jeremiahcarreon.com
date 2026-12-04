import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The short version is one plain screen for a recruiter: who I am, the
// roles that fit, my top skills, and how to reach me.

const skills = [
  "0-to-1 deployments.",
  "Working with non-technical staff to develop solutions that make their work more efficient.",
  "Top languages: PHP, TypeScript, Python, and SQL.",
  "Zero-downtime migrations of legacy systems.",
  "Integrations that move money, such as payments, accounting sync, and an API with idempotent writes.",
  "Production AI agents with human review.",
  "Sole engineer with full ownership, on-call included.",
];

test.describe("the short version", () => {
  test("has its own address, with no slash at the end", async ({ page }) => {
    const response = await page.goto("/short");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Jeremiah Carreon, short version");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://jeremiahcarreon.com/short",
    );
  });

  test("says who I am and which roles fit", async ({ page }) => {
    await page.goto("/short");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Jeremiah Carreon",
    );
    await expect(page.getByRole("list", { name: "Roles" })).toHaveText(
      /Senior full-stack engineer.*Forward deployed engineer.*AI or solutions engineer/s,
    );
    await expect(
      page.getByText("Southern California. Pacific time. Remote."),
    ).toBeVisible();
    await expect(page.getByText("Full time or contract.")).toBeVisible();
  });

  test("lists my top skills, word for word", async ({ page }) => {
    await page.goto("/short");
    const items = page.getByRole("list", { name: "Top skills" }).locator("li");
    await expect(items).toHaveText(skills);
  });

  test("gives my email address and a way to the full site", async ({
    page,
  }) => {
    await page.goto("/short");
    await expect(
      page.getByRole("link", { name: "me@jeremiahcarreon.com" }),
    ).toHaveAttribute("href", "mailto:me@jeremiahcarreon.com");
    await expect(
      page.getByRole("link", { name: "See the full site" }),
    ).toHaveAttribute("href", "/");
  });

  test("is in the sitemap", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    expect(xml).toContain("<loc>https://jeremiahcarreon.com/short</loc>");
  });

  for (const { width, height } of [
    { width: 1280, height: 600 },
    { width: 1366, height: 630 },
    { width: 1440, height: 900 },
  ]) {
    test(`is one screen on a ${String(width)} by ${String(height)} laptop: nothing to scroll for`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage();
      await page.goto("/short");
      await page.evaluate(() => document.fonts.ready);
      const size = await page.evaluate(() => ({
        tall: document.documentElement.scrollHeight,
        wide: document.documentElement.scrollWidth,
      }));
      expect(size.tall).toBeLessThanOrEqual(height);
      expect(size.wide).toBeLessThanOrEqual(width);
      await context.close();
    });
  }

  test("on a small phone, the first screen says who I am, how to reach me, and the roles", async ({
    browser,
  }) => {
    const height = 667;
    const context = await browser.newContext({
      viewport: { width: 375, height },
    });
    const page = await context.newPage();
    await page.goto("/short");
    await page.evaluate(() => document.fonts.ready);
    for (const part of [
      page.getByRole("heading", { level: 1 }),
      page.getByRole("link", { name: "me@jeremiahcarreon.com" }),
      page.getByRole("list", { name: "Roles" }),
    ]) {
      const box = await part.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? 0) + (box?.height ?? Infinity)).toBeLessThanOrEqual(
        height,
      );
    }
    await context.close();
  });

  test("does not scroll sideways on the narrowest phones", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 640 },
    });
    const page = await context.newPage();
    await page.goto("/short");
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await context.close();
  });

  for (const width of [375, 1440]) {
    test(`passes the accessibility rules at ${String(width)} pixels wide`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: { width, height: 812 },
      });
      const page = await context.newPage();
      await page.goto("/short");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
      await context.close();
    });
  }

  test("ships no JavaScript and no inline styles", async ({ page }) => {
    await page.goto("/short");
    expect(await page.locator("script").count()).toBe(0);
    expect(await page.locator("style").count()).toBe(0);
    expect(await page.locator("[style]").count()).toBe(0);
  });

  test("the keyboard reaches every link, and focus is visible", async ({
    page,
  }) => {
    await page.goto("/short");
    const links = await page.getByRole("link").allTextContents();
    const seen: string[] = [];
    for (let step = 0; step < links.length; step++) {
      await page.keyboard.press("Tab");
      const focused = page.locator(":focus-visible");
      await expect(focused).toHaveCount(1);
      seen.push((await focused.textContent()) ?? "");
    }
    expect(seen).toEqual(links);
  });
});

test.describe("page addresses", () => {
  test("the home page's own address is unchanged", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://jeremiahcarreon.com/",
    );
  });
});
