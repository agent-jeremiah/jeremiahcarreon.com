import { expect, test } from "@playwright/test";

// "Copy address" sits next to "Email me", on the pages that run a
// script. Many people's browsers do nothing with an email link, so the
// button puts my address on the clipboard and says so out loud.
//
// The three facts in About (the work I want, where I work from, and when
// I am free) are behind a switch that is off. These tests pin that they
// do not show.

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

test.describe("the three facts I have not given yet", () => {
  test("do not show in About while their switch is off", async ({ page }) => {
    await page.goto("/");
    const about = page.getByRole("region", { name: "About" });
    await expect(about).toBeVisible();
    await expect(about.locator("dl")).toHaveCount(0);
    for (const words of [
      "Work I want",
      "Where I work from",
      "When I am free",
      "Not filled in yet.",
    ]) {
      await expect(page.getByText(words)).toHaveCount(0);
    }
  });
});
