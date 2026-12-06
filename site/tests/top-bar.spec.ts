import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

// The top bar and the foot line, on every page. The bar holds my name,
// "Resume", and a filled "Email me". The foot is one line: "An AI coding
// agent writes most of the code.", with links to how this was built and
// to the verify page. The barcode, the QR code, and the build receipt
// went with the label look on 6 December 2026.

/** The pages a visitor can be sent to: the ones the sitemap lists. */
async function listedPaths(request: APIRequestContext): Promise<string[]> {
  const xml = await (await request.get("/sitemap.xml")).text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1]).pathname,
  );
}

const bar = (page: Page) => page.getByRole("banner");
const foot = (page: Page) => page.getByRole("contentinfo");

async function holdsBarAndFoot(page: Page, path: string): Promise<void> {
  await expect(bar(page), path).toHaveCount(1);
  await expect(
    bar(page).getByRole("link", { name: "Jeremiah Carreon" }),
    path,
  ).toHaveAttribute("href", "/");
  await expect(
    bar(page).getByRole("link", { name: "Resume", exact: true }),
    path,
  ).toHaveAttribute("href", "/resume");
  await expect(
    bar(page).getByRole("link", { name: "Email me" }),
    path,
  ).toHaveAttribute("href", "mailto:me@jeremiahcarreon.com");
  await expect(foot(page), path).toHaveCount(1);
  await expect(foot(page), path).toContainText(
    "An AI coding agent writes most of the code.",
  );
  await expect(
    foot(page).getByRole("link", { name: "How this was built" }),
    path,
  ).toHaveAttribute("href", "/how-this-was-built");
  await expect(
    foot(page).getByRole("link", { name: "Verify this build" }),
    path,
  ).toHaveAttribute("href", "/verify");
}

test("every page the sitemap lists has the bar and the foot line, and no receipt", async ({
  page,
  request,
}) => {
  const paths = await listedPaths(request);
  expect(paths.length).toBeGreaterThanOrEqual(5);
  for (const path of paths) {
    if (path === "/link-preview") continue;
    await page.goto(path);
    await holdsBarAndFoot(page, path);
    await expect(
      page.getByRole("img", { name: /barcode|QR code/i }),
      path,
    ).toHaveCount(0);
    await expect(page.locator(".receipt"), path).toHaveCount(0);
  }
});

test("the page for an address that doesn't exist has them too, so a lost visitor has a way on", async ({
  page,
}) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await holdsBarAndFoot(page, "/no-such-page");
});

test("the foot says the agent line once, and nothing about how changes are reviewed", async ({
  page,
}) => {
  await page.goto("/");
  const words = (await foot(page).innerText()).replace(/\s+/g, " ");
  expect(words.match(/\bagent\b/gi)?.length).toBe(1);
  expect(words).not.toMatch(/approve|review/i);
});

for (const { width, height } of [
  { width: 375, height: 812 },
  { width: 320, height: 640 },
]) {
  test.describe(`on a phone, ${String(width)} pixels wide`, () => {
    test.use({ viewport: { width, height } });

    test("each link in the bar is tall enough to tap: 44 pixels or more", async ({
      page,
    }) => {
      await page.goto("/resume");
      for (const link of await bar(page).getByRole("link").all()) {
        const box = await link.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
    });

    test("no page scrolls sideways", async ({ page, request }) => {
      for (const path of await listedPaths(request)) {
        if (path === "/link-preview") continue;
        await page.goto(path);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, path).toBe(0);
      }
    });
  });
}
