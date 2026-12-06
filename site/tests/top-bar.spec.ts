import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

// The bar at the top of every page: the site's name, and links to the
// site's main pages. A page gets a link here when it exists, and not
// before. Each pull request that adds such a page adds its line below.

const LINKS = [
  { name: "Resume", href: "/resume" },
  { name: "Verify", href: "/verify" },
  { name: "How this was built", href: "/how-this-was-built" },
];

const NAME = "jeremiahcarreon.com";

/** The pages a visitor can be sent to: the ones the sitemap lists. */
async function listedPaths(request: APIRequestContext): Promise<string[]> {
  const xml = await (await request.get("/sitemap.xml")).text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1]).pathname,
  );
}

const bar = (page: Page) => page.getByRole("banner");
const links = (page: Page) =>
  bar(page).getByRole("navigation", { name: "Site" }).getByRole("link");

/** Where a part sits on the screen. It fails when the part is not shown. */
async function boxOf(part: Locator) {
  const box = await part.boundingBox();
  if (box === null) throw new Error("That part is not on the screen.");
  return box;
}

test.describe("the top bar", () => {
  test("is on every page the sitemap lists, with the same links in the same order", async ({
    page,
    request,
  }) => {
    const paths = await listedPaths(request);
    expect(paths).toContain("/");
    expect(paths).toContain("/resume");
    for (const path of paths) {
      await page.goto(path);
      await expect(links(page), path).toHaveText(
        LINKS.map((link) => link.name),
      );
      for (const link of LINKS) {
        await expect(
          links(page).filter({ hasText: link.name }),
          path,
        ).toHaveAttribute("href", link.href);
      }
    }
  });

  test("is on the page for an address that doesn't exist, so a lost visitor has a way on", async ({
    page,
  }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
    await expect(links(page)).toHaveText(LINKS.map((link) => link.name));
    await expect(bar(page).getByRole("link", { name: NAME })).toHaveAttribute(
      "href",
      "/",
    );
  });

  test("every link in it leads to a page that is really there", async ({
    request,
  }) => {
    expect(LINKS.length).toBeGreaterThan(0);
    for (const link of LINKS) {
      const response = await request.get(link.href);
      expect(response.status(), link.href).toBe(200);
      expect(response.headers()["content-type"], link.href).toContain(
        "text/html",
      );
    }
  });

  test("the site's name leads to the home page", async ({ page }) => {
    await page.goto("/resume");
    await expect(bar(page).getByRole("link", { name: NAME })).toHaveAttribute(
      "href",
      "/",
    );
  });

  test("marks the link to the page you are on, and no other", async ({
    page,
  }) => {
    const marked = (path: string) =>
      page.goto(path).then(() =>
        bar(page)
          .locator("a[aria-current]")
          .evaluateAll((found) =>
            found.map((link) => [
              link.getAttribute("href"),
              link.getAttribute("aria-current"),
            ]),
          ),
      );
    expect(await marked("/resume")).toEqual([["/resume", "page"]]);
    expect(await marked("/")).toEqual([["/", "page"]]);
    // The short version has no link in the bar, so nothing is marked.
    expect(await marked("/short")).toEqual([]);
    expect(await marked("/no-such-page")).toEqual([]);
  });

  test("the marked link is not underlined, and the others are", async ({
    page,
  }) => {
    const underlines = () =>
      links(page).evaluateAll((found) =>
        found.map((link) => getComputedStyle(link).textDecorationLine),
      );
    await page.goto("/resume");
    expect(await underlines()).toEqual(
      LINKS.map((link) => (link.href === "/resume" ? "none" : "underline")),
    );
    await page.goto("/short");
    expect(await underlines()).toEqual(LINKS.map(() => "underline"));
  });

  test("on a wide screen the way home is the site's name, and no link is named Home", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/resume");
    await expect(bar(page).getByRole("link", { name: NAME })).toBeVisible();
    await expect(bar(page).getByRole("link", { name: "Home" })).toHaveCount(0);
  });

  test("focus shows on the dark bar: a solid white outline", async ({
    page,
  }) => {
    await page.goto("/resume");
    for (let step = 0; step < LINKS.length + 1; step++) {
      await page.keyboard.press("Tab");
      const focused = page.locator(":focus-visible");
      await expect(focused).toHaveCount(1);
      // Each stop is still inside the bar.
      await expect(bar(page).locator(":focus-visible")).toHaveCount(1);
      const outline = await focused.evaluate((element) => {
        const style = getComputedStyle(element);
        return [style.outlineStyle, style.outlineColor, style.outlineWidth];
      });
      expect(outline).toEqual(["solid", "rgb(255, 255, 255)", "3px"]);
    }
  });
});

for (const { width, height } of [
  { width: 375, height: 667 },
  { width: 360, height: 640 },
  { width: 320, height: 640 },
]) {
  test.describe(`the top bar on a phone, ${String(width)} pixels wide`, () => {
    test.use({ viewport: { width, height } });

    test("on the home page it is one row: the links, and not the site's name", async ({
      page,
    }) => {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      await expect(links(page)).toHaveText(LINKS.map((link) => link.name));
      await expect(bar(page).getByText(NAME)).toBeHidden();
      await expect(bar(page).getByRole("link", { name: "Home" })).toHaveCount(
        0,
      );
      // One row is as tall as the bar was before it had links.
      expect((await boxOf(bar(page))).height).toBeLessThanOrEqual(48);
    });

    test("on another page it is one row, and the way home is a link named Home", async ({
      page,
    }) => {
      await page.goto("/resume");
      await page.evaluate(() => document.fonts.ready);
      await expect(links(page)).toHaveText([
        "Home",
        ...LINKS.map((link) => link.name),
      ]);
      await expect(links(page).first()).toHaveAttribute("href", "/");
      await expect(bar(page).getByText(NAME)).toBeHidden();
      expect((await boxOf(bar(page))).height).toBeLessThanOrEqual(48);

      // The links sit side by side, all on the screen, with room between.
      const boxes = [];
      for (const link of await links(page).all()) boxes.push(await boxOf(link));
      expect(boxes.length).toBe(LINKS.length + 1);
      for (const box of boxes) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      for (const [at, next] of boxes.slice(1).entries()) {
        const box = boxes[at];
        expect(Math.abs(next.y - box.y)).toBeLessThan(1);
        expect(next.x - (box.x + box.width)).toBeGreaterThanOrEqual(8);
      }
    });

    test("each link is tall enough to tap: 44 pixels or more", async ({
      page,
    }) => {
      await page.goto("/resume");
      await page.evaluate(() => document.fonts.ready);
      const found = await links(page).all();
      expect(found.length).toBe(LINKS.length + 1);
      for (const link of found) {
        expect((await boxOf(link)).height).toBeGreaterThanOrEqual(44);
      }
    });

    test("no page scrolls sideways", async ({ page, request }) => {
      for (const path of [...(await listedPaths(request)), "/no-such-page"]) {
        await page.goto(path);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, path).toBe(0);
      }
    });

    // The design plan's promise for a phone: "A recruiter gets name,
    // roles, resume, and email on the first screen."
    test("the home page's first screen holds my name, the roles, the resume, and my email address", async ({
      page,
    }) => {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      for (const part of [
        page.getByRole("heading", { level: 1 }),
        page.getByRole("list", { name: "Roles" }),
        page.getByRole("link", { name: "Resume (PDF)" }),
        page.getByRole("link", { name: "me@jeremiahcarreon.com" }),
      ]) {
        const box = await boxOf(part);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
      }
    });
  });
}

test.describe("the home page's links to the resume", () => {
  test("the introduction offers the resume as a page, and then as a PDF", async ({
    page,
  }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(
      main.getByRole("link", { name: "See the resume", exact: true }),
    ).toHaveAttribute("href", "/resume");
    const pdf = main.getByRole("link", { name: "Resume (PDF)", exact: true });
    await expect(pdf).toHaveAttribute("href", "/resume.pdf");
    const all = await main.getByRole("link").allTextContents();
    const first = all.indexOf("See the resume");
    expect(first).toBeGreaterThan(-1);
    expect(all.slice(first, first + 2)).toEqual([
      "See the resume",
      "Resume (PDF)",
    ]);
  });

  test("the PDF it offers is really there", async ({ request }) => {
    const response = await request.get("/resume.pdf");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("application/pdf");
  });

  test("the resume as a page is one step away, in the top bar", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      bar(page).getByRole("link", { name: "Resume", exact: true }),
    ).toHaveAttribute("href", "/resume");
  });
});
