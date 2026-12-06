import { expect, test } from "@playwright/test";

// "Copy address" sits next to "Email me", on the pages that run a
// script. Many people's browsers do nothing with an email link, so the
// button puts my address on the clipboard and says so out loud.
//
// The facts in About come from the site's data: the terms in the profile
// and the availability in the resume. Their switch is on. "When I am
// free" has no source, so it does not show.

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

  test("is on the prior authorization job's page too", async ({ page }) => {
    await page.goto("/job/prior-authorization");
    await expect(
      page.getByRole("banner").getByRole("button", { name: "Copy address" }),
    ).toBeVisible();
  });

  for (const path of ["/resume", "/short", "/verify", "/job/sql-reporting"]) {
    test(`is not on ${path}, which runs no script`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("[data-copy-address]")).toHaveCount(0);
      await expect(
        page.getByRole("banner").getByRole("link", { name: "Email me" }),
      ).toBeVisible();
    });
  }
});

test.describe("the facts in About", () => {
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
