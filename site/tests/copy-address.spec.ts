import { expect, test } from "@playwright/test";

// "Copy address" sits next to "Email me", on the pages that run a
// script. Many people's browsers do nothing with an email link, so the
// button puts my address on the clipboard and says so out loud.
//
// The facts on the About badge come from the site's data: the terms in
// the profile and the availability in the resume. Their switch is on.
// "When I am free" has no source, so it does not show.

const address = "me@jeremiahcarreon.com";

test.describe("Copy address", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("sits in the bar right after Email me", async ({ page }) => {
    await page.goto("/");
    const bar = page.getByRole("banner");
    const names = await bar
      .getByRole("navigation", { name: "Site" })
      .locator("a, button")
      .allTextContents();
    expect(names.map((name) => name.trim())).toEqual([
      "Resume",
      "Email me",
      "Copy address",
    ]);
    await expect(
      bar.getByRole("button", { name: "Copy address" }),
    ).toBeVisible();
  });

  test("puts my address on the clipboard, shows Copied, and says Address copied", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Copy address" })
      .click();
    // Found by its mark from here, since its name changes to "Copied".
    const button = page.locator("[data-copy-address]");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      address,
    );
    await expect(button).toHaveText("Copied");
    // Read out by a screen reader, from a polite live region.
    const said = page.locator("[data-copy-said]");
    await expect(said).toHaveAttribute("aria-live", "polite");
    await expect(said).toHaveText("Address copied.");
    // After two seconds the button says what it does again.
    await expect(button).toHaveText("Copy address", { timeout: 4000 });
  });

  test("when the browser says no, reads the address out instead", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: () => Promise.reject(new Error("Not allowed.")),
        },
      });
    });
    await page.goto("/");
    const button = page
      .getByRole("banner")
      .getByRole("button", { name: "Copy address" });
    await button.click();
    await expect(page.locator("[data-copy-said]")).toHaveText(
      `I could not copy it. The address is ${address}.`,
    );
    await expect(button).toHaveText("Copy address");
  });

  test("keeps its room in the page as sent, so the bar does not move when it shows", async ({
    browser,
    request,
  }) => {
    const html = await (await request.get("/")).text();
    expect(html).toContain(`data-copy-address="${address}"`);
    // With scripts off it is there but out of sight, and can't be tabbed to.
    const context = await browser.newContext({ javaScriptEnabled: false });
    const quiet = await context.newPage();
    await quiet.goto("/");
    const button = quiet.locator("[data-copy-address]");
    await expect(button).toHaveCount(1);
    await expect(button).toBeHidden();
    expect(
      await button.evaluate((element) => getComputedStyle(element).visibility),
    ).toBe("hidden");
    const box = await button.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(40);
    await context.close();
  });

  // On the cabinet page every job's page runs the page's one script, the
  // drawer's, so every job's page offers it. A job with no scene yet too.
  for (const path of [
    "/job/prior-authorization",
    "/job/ebay-store-agent",
    "/job/sql-reporting",
    "/demo/prior-authorization",
  ]) {
    test(`is on ${path} too`, async ({ page }) => {
      await page.goto(path);
      const button = page
        .getByRole("banner")
        .getByRole("button", { name: "Copy address" });
      await expect(button).toBeVisible();
      await button.click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        address,
      );
    });
  }

  for (const path of ["/resume", "/short", "/verify"]) {
    test(`is not on ${path}, which runs no script`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("[data-copy-address]")).toHaveCount(0);
      await expect(
        page.getByRole("banner").getByRole("link", { name: "Email me" }),
      ).toBeVisible();
    });
  }
});

test.describe("the facts on the badge", () => {
  test("show the work I want and where I work from, in the words of the site's data", async ({
    page,
  }) => {
    await page.goto("/");
    const about = page.getByRole("region", { name: "About" });
    const facts = about.locator("dl > div");
    await expect(facts).toHaveCount(2);
    await expect(facts.locator("dt")).toHaveText([
      "Work I want",
      "Where I work from",
    ]);
    await expect(facts.locator("dd")).toHaveText([
      "Full time or contract.",
      "Open to Remote / SoCal Hybrid",
    ]);
  });

  test("leave out when I am free, which no data states, and show no placeholder", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText("When I am free")).toHaveCount(0);
    await expect(page.getByText("Not filled in yet.")).toHaveCount(0);
  });
});

test.describe("the facts' place on the badge", () => {
  for (const size of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`sit under the summary and above the resume buttons, inside the badge, at ${String(size.width)} wide`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: size,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await page.goto("/");
      const about = page.getByRole("region", { name: "About" });
      const facts = about.locator("dl");
      await expect(facts).toHaveCount(1);
      await facts.scrollIntoViewIfNeeded();
      // The badge's first paragraph is his summary.
      const sum = await about.locator("p").first().boundingBox();
      const box = await facts.boundingBox();
      const button = await about
        .getByRole("link", { name: "See the resume" })
        .boundingBox();
      const card = await about.boundingBox();
      if (!sum || !box || !button || !card) throw new Error("Not drawn.");
      // In order, top to bottom: the summary, the facts, the buttons.
      expect(box.y).toBeGreaterThanOrEqual(sum.y + sum.height - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(button.y + 1);
      // Inside the badge, side to side.
      expect(box.x).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width + 1);
      // Every word in them is at least 12 pixels tall, and dark on the
      // badge's white, the way the rest of the badge is printed.
      const looks = await facts
        .locator("dt, dd")
        .evaluateAll((all) =>
          all.map((one) => ({
            size: Number.parseFloat(getComputedStyle(one).fontSize),
            color: getComputedStyle(one).color,
          })),
        );
      expect(looks).toHaveLength(4);
      for (const look of looks) {
        expect(look.size).toBeGreaterThanOrEqual(12);
        expect(look.color).not.toBe("rgb(255, 255, 255)");
      }
      // The page never scrolls sideways.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await context.close();
    });
  }

  test("are on a job's own page too, since the badge is", async ({ page }) => {
    await page.goto("/job/ebay-store-agent");
    await expect(
      page.getByRole("region", { name: "About" }).locator("dl dd"),
    ).toHaveText(["Full time or contract.", "Open to Remote / SoCal Hybrid"]);
  });
});
