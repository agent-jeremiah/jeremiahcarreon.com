import { expect, test } from "@playwright/test";

// What every visitor to the home page should get, whatever they do on
// the stage: nothing from another host, one script of this site's, no
// inline styles, a page that reads with JavaScript off, and a keyboard
// path through it with focus that shows. stage.spec.ts holds the stage.

test("asks no other host for anything", async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  expect(requests.length).toBeGreaterThan(0);
  const origin = new URL(baseURL ?? "").origin;
  const outside = requests.filter((url) => new URL(url).origin !== origin);
  expect(outside).toEqual([]);
});

test("runs one script, a file of this site's, and nothing written into the page", async ({
  page,
}) => {
  await page.goto("/");
  const scripts = page.locator('script:not([type="application/ld+json"])');
  await expect(scripts).toHaveCount(1);
  expect(await scripts.getAttribute("src")).toMatch(/^\/_astro\/[^/]+\.js$/);
});

test("has no inline styles, even after the stage has played, so a strict policy can allow styles by file", async ({
  page,
}) => {
  // The player bar shows on a job's own page, or once a run starts.
  await page.goto("/job/prior-authorization");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  expect(await page.locator("style").count()).toBe(0);
  expect(await page.locator("[style]").count()).toBe(0);
});

test("reads with JavaScript off: the headline, my name, and my email address", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Jeremiah Carreon" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "me@jeremiahcarreon.com" }),
  ).toBeVisible();
  await context.close();
});

test("the keyboard reaches the bar, then the screen's Play, and focus shows", async ({
  page,
}) => {
  await page.goto("/");
  const seen: string[] = [];
  for (let step = 0; step < 6; step++) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus-visible");
    await expect(focused).toHaveCount(1);
    seen.push(
      ((await focused.textContent()) ?? "").replace(/\s+/g, " ").trim(),
    );
    expect(
      await focused.evaluate(
        (element) => getComputedStyle(element).outlineStyle,
      ),
    ).toBe("solid");
  }
  expect(seen.slice(0, 5)).toEqual([
    "Jeremiah Carreon",
    "Resume",
    "Email me",
    "Copy address",
    // The title card's Play, which plays the first folder. Nothing is
    // picked yet, so the view tabs wait.
    "Play the first one",
  ]);
});

test("does not talk about the AI agent that builds the site, but for the one line at the foot", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("main")).not.toContainText(
    /coding agent|AI session|agent-jeremiah/i,
  );
});
