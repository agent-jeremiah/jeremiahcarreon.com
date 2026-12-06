import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const widths = [
  { name: "phone", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
];

for (const { name, width, height } of widths) {
  test.describe(`home on a ${name}, ${String(width)} pixels wide`, () => {
    test.use({ viewport: { width, height } });

    test("shows who I am, a summary, and how to reach me", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveTitle("Jeremiah Carreon");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Jeremiah Carreon",
      );
      await expect(
        page.getByText(
          "I specialize in systems where mistakes cost real money.",
        ),
      ).toBeVisible();
      const main = page.getByRole("main");
      await expect(
        main.getByRole("link", { name: "me@jeremiahcarreon.com" }),
      ).toHaveAttribute("href", "mailto:me@jeremiahcarreon.com");
      await expect(
        main.getByRole("link", { name: "LinkedIn" }),
      ).toHaveAttribute("href", "https://www.linkedin.com/in/jeremiah-carreon");
      await expect(main.getByRole("link", { name: "GitHub" })).toHaveAttribute(
        "href",
        "https://github.com/jeremiahcarreon",
      );
      await expect(
        main.getByRole("link", { name: "See the resume" }),
      ).toHaveAttribute("href", "/resume");
    });

    test("lists what I build in two groups, in my order, and only prior authorization has a demo for now", async ({
      page,
    }) => {
      await page.goto("/");
      const section = page.getByRole("region", { name: "What I build" });
      await expect(section.getByRole("heading", { level: 3 })).toHaveText([
        "AI agents",
        "Systems and data",
      ]);
      const group = (name: string) =>
        section.getByRole("region", { name }).getByRole("listitem");
      await expect(group("AI agents").getByRole("heading")).toHaveText([
        "Prior authorization letters",
        "eBay store agent",
        "RMA photo review",
        "Sales call analysis",
      ]);
      await expect(group("Systems and data").getByRole("heading")).toHaveText([
        "REST APIs for ERP and order management",
        "Monitoring and observability",
        "Real-time inventory sync across marketplaces",
        "SQL reporting",
        "Data warehouse pipelines and a company chat bot",
      ]);
      const first = group("AI agents").first();
      await expect(
        first.getByRole("link", { name: "Watch the demo" }),
      ).toHaveAttribute("href", "/demo/prior-authorization");
      // No other item has a link. Three have one line under the name, and
      // the rest have none.
      const items = section.getByRole("listitem");
      await expect(items).toHaveCount(9);
      const lines = new Map([
        [1, "Runs the day-to-day work of a store."],
        [6, "Automation with no AI in it."],
        [
          8,
          "ETL into Databricks or Snowflake, and a chat bot that answers from that data.",
        ],
      ]);
      for (let at = 1; at < 9; at += 1) {
        await expect(items.nth(at).getByRole("link")).toHaveCount(0);
        const line = lines.get(at);
        if (line === undefined) {
          await expect(items.nth(at).locator("p")).toHaveCount(0);
        } else {
          await expect(items.nth(at).locator("p")).toHaveText([line]);
        }
      }
    });

    test("marks the eight I have shipped as in production, and not the ninth", async ({
      page,
    }) => {
      await page.goto("/");
      const items = page
        .getByRole("region", { name: "What I build" })
        .getByRole("listitem");
      for (let at = 0; at < 8; at += 1) {
        await expect(
          items.nth(at).getByText("In production", { exact: true }),
        ).toBeVisible();
      }
      // The data warehouse pipelines and chat bot are in my capacity, and
      // not shipped. Nothing on the page may say they ran in production.
      const ninth = items.nth(8);
      await expect(ninth).toContainText("Data warehouse pipelines");
      await expect(ninth).not.toContainText(
        /production|shipped|built|deployed/i,
      );
      await expect(
        page.getByText("In production", { exact: true }),
      ).toHaveCount(8);
    });

    test("does not talk about the AI agent that builds the site", async ({
      page,
    }) => {
      await page.goto("/");
      // An item of mine may be an agent. The words here are about the
      // agent that writes this site's code, and how it is reviewed.
      await expect(page.getByRole("main")).not.toContainText(
        /coding agent|AI session|agent-jeremiah|how this was built/i,
      );
    });

    test("does not scroll sideways", async ({ page }) => {
      await page.goto("/");
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });

    test("uses its own two fonts", async ({ page }) => {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      const loaded = await page.evaluate(() =>
        [...document.fonts]
          .filter((font) => font.status === "loaded")
          .map((font) => font.family.replaceAll('"', ""))
          .sort(),
      );
      expect(loaded).toEqual(["Archivo", "OCR B"]);
    });

    test("passes the accessibility rules for WCAG 2.2 AA", async ({ page }) => {
      await page.goto("/");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  });
}

test("does not scroll sideways on the narrowest phones, 320 pixels wide", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
  });
  const page = await context.newPage();
  await page.goto("/");
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await context.close();
});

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

test("ships no JavaScript", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "script") scripts.push(request.url());
  });
  await page.goto("/");
  expect(scripts).toEqual([]);
  // A data block is read, never run, so it is not counted.
  expect(
    await page.locator('script:not([type="application/ld+json"])').count(),
  ).toBe(0);
});

test("has no inline styles, so a strict policy can allow styles by file", async ({
  page,
}) => {
  await page.goto("/");
  expect(await page.locator("style").count()).toBe(0);
  expect(await page.locator("[style]").count()).toBe(0);
});

test("reads the same with JavaScript off", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Jeremiah Carreon",
  );
  await expect(
    page.getByRole("link", { name: "me@jeremiahcarreon.com" }),
  ).toBeVisible();
  await context.close();
});

for (const { width, height } of [
  { width: 1440, height: 760 },
  { width: 1366, height: 630 },
  { width: 1280, height: 600 },
]) {
  test(`my name, the summary, my contact, and the resume link fit on a ${String(width)} by ${String(height)} laptop screen`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const box = await page
      .getByRole("region", { name: "Jeremiah Carreon" })
      .boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? Infinity)).toBeLessThanOrEqual(
      height,
    );
    await context.close();
  });
}

test("the keyboard reaches every link in page order, and focus is visible", async ({
  page,
}) => {
  await page.goto("/");
  const links = await page.getByRole("link").allTextContents();
  // The site's name comes first. The top bar's own links follow it, and
  // top-bar.spec.ts holds which those are. Then the page's own six.
  expect(links[0]).toBe("jeremiahcarreon.com");
  const first = links.indexOf("me@jeremiahcarreon.com");
  expect(first).toBeGreaterThan(0);
  expect(links.slice(first, first + 6)).toEqual([
    "me@jeremiahcarreon.com",
    "LinkedIn",
    "GitHub",
    "See the resume",
    "Resume (PDF)",
    "Watch the demo",
  ]);
  // The page ends with the build receipt's own links.
  expect(links.slice(-6)).toEqual([
    "Resume",
    "Verify",
    "How this was built",
    "GitHub",
    "LinkedIn",
    "Short version",
  ]);

  const seen: string[] = [];
  for (let step = 0; step < links.length; step++) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus-visible");
    await expect(focused).toHaveCount(1);
    seen.push((await focused.textContent()) ?? "");
    const outline = await focused.evaluate(
      (element) => getComputedStyle(element).outlineStyle,
    );
    expect(outline).toBe("solid");
  }
  expect(seen).toEqual(links);
});
