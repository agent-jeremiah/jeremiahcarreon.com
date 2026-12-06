import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The prior authorization demo: a scripted animation, drawn with SVG.
// Without its script, CSS alone moves it, one step at a time on a loop.
// With reduced motion, the steps show as a plain list. demo-player.spec.ts
// holds what the script adds.

const PATH = "/demo/prior-authorization";
const STEPS = [
  "Press the button",
  "Ask the EHR",
  "The EHR works",
  "The answer comes back",
  "Pick the fields",
  "Pass them on",
  "A new draft",
];

const steps = (page: Page) =>
  page.getByRole("list", { name: "The steps" }).getByRole("listitem");

test("names the flow, and says it is scripted, with sample data", async ({
  page,
}) => {
  await page.goto(PATH);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Prior authorization, from one button",
  );
  await expect(
    page.getByText(
      "Scripted animation with sample data. Not the flow of any real system.",
    ),
  ).toBeVisible();
});

test("holds the seven steps in order, each with its name", async ({ page }) => {
  await page.goto(PATH);
  await expect(steps(page)).toHaveCount(7);
  await expect(steps(page).getByRole("heading")).toHaveText(
    STEPS.map((name, at) => `${String(at + 1)}. ${name}`),
  );
});

test("without the script, shows one step at a time, in one place, and moves on by itself", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(PATH);
  const boxes = await steps(page).evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return {
        top: Math.round(box.top),
        animation: getComputedStyle(item).animationName,
      };
    }),
  );
  expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
  for (const box of boxes) expect(box.animation).not.toBe("none");
  // At the start, the first step shows and the last does not.
  await expect(steps(page).first()).toBeVisible();
  const last = await steps(page)
    .last()
    .evaluate((item) => getComputedStyle(item).opacity);
  expect(Number(last)).toBeLessThan(0.5);
  await context.close();
});

test("with reduced motion, shows every step as a plain list, top to bottom", async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(PATH);
  const boxes = await steps(page).evaluateAll((items) =>
    items.map((item) => ({
      top: item.getBoundingClientRect().top,
      animation: getComputedStyle(item).animationName,
      opacity: getComputedStyle(item).opacity,
    })),
  );
  for (let at = 1; at < boxes.length; at += 1) {
    expect(boxes[at]?.top).toBeGreaterThan(boxes[at - 1]?.top ?? Infinity);
  }
  for (const box of boxes) {
    expect(box.animation).toBe("none");
    expect(box.opacity).toBe("1");
  }
  await context.close();
});

test("asks the EHR for the sample patient, and ends with a draft and print, fax, and retry", async ({
  page,
}) => {
  await page.goto(PATH);
  const all = steps(page);
  await expect(all.nth(1)).toContainText("GET /Patient/1001");
  await expect(all.nth(3)).toContainText("200 OK");
  await expect(all.nth(6)).toContainText("Prior authorization request");
  await expect(all.nth(6)).toContainText("Pat Example");
  for (const action of ["Print", "Fax", "Retry"]) {
    await expect(all.nth(6)).toContainText(action);
  }
});

test("runs one script, a file of this site's, and nothing written into the page", async ({
  page,
}) => {
  await page.goto(PATH);
  const scripts = page.locator('script:not([type="application/ld+json"])');
  await expect(scripts).toHaveCount(1);
  expect(await scripts.getAttribute("src")).toMatch(/^\/_astro\/[^/]+\.js$/);
});

test("links back to the home page", async ({ page }) => {
  await page.goto(PATH);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Back to the home page" }),
  ).toHaveAttribute("href", "/");
});

for (const motion of ["no-preference", "reduce"] as const) {
  test(`passes the accessibility rules for WCAG 2.2 AA, with motion ${motion}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: motion });
    const page = await context.newPage();
    await page.goto(PATH);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
    await context.close();
  });
}

test("does not scroll sideways on the narrowest phones, 320 pixels wide", async ({
  browser,
}) => {
  for (const motion of ["no-preference", "reduce"] as const) {
    const context = await browser.newContext({
      viewport: { width: 320, height: 640 },
      reducedMotion: motion,
    });
    const page = await context.newPage();
    await page.goto(PATH);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow, motion).toBe(0);
    await context.close();
  }
});
