import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { buildItems } from "../src/data/build-items";
import { DRAWN_FOLDERS } from "./folders";

// The blueprints page: the nine jobs down the side, the five parts across
// the top, and a mark with a link where a part is ready. It reads the
// same list as the jobs on the home page. Its switch is on, so it is
// built and the sitemap lists it.
//
// Watch is ready for every drawn job: prior authorization, and every job
// folder in src/jobs whose switch is on. The tests count the folders the
// way the build does, so a new job folder needs no change here.

const JOBS = [
  "Prior authorization letters",
  "eBay store agent",
  "RMA photo review",
  "Sales call analysis",
  "REST APIs for ERP and order management",
  "Monitoring and observability",
  "Real-time inventory sync across marketplaces",
  "SQL reporting",
  "Data warehouse pipelines and a company chat bot",
];

const titleOf = (id: string) => {
  const item = buildItems.find((one) => one.id === id);
  if (item === undefined) throw new Error(`No job is called ${id}.`);
  return item.title;
};

/** Every drawn job: prior authorization first, then each job folder. */
const WATCHED = ["prior-authorization", ...DRAWN_FOLDERS.map((job) => job.id)];

/** Watch for every drawn job, and Read for prior authorization. */
const READY = WATCHED.length + 1;

const table = (page: Page) =>
  page.getByRole("table", {
    name: "The nine jobs and their five parts. A mark is a part that is ready.",
  });

test("has its heading and one sentence that says what a blueprint is", async ({
  page,
}) => {
  const response = await page.goto("/blueprints");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Blueprints",
  );
  await expect(page.locator(".lead")).toHaveText(
    "A blueprint is one job I build, in five parts: watch it run, read the tested code, build it step by step, deploy it, and operate it.",
  );
});

test("lists the five parts across the top, in order", async ({ page }) => {
  await page.goto("/blueprints");
  await expect(table(page).locator("thead th")).toHaveText([
    "Job",
    "Watch",
    "Read",
    "Build",
    "Deploy",
    "Operate",
  ]);
});

test("lists the nine jobs down the side, in the home page's order", async ({
  page,
}) => {
  await page.goto("/blueprints");
  const names = (await table(page).locator("tbody th").allTextContents()).map(
    (text) => text.replace(/^\s*\d\d\s+/, "").trim(),
  );
  expect(names).toEqual(JOBS);
  // The home page lists them as folders in the cabinet, each with its
  // name on its tab. "Your workflow here" is not a job.
  await page.goto("/");
  const home = (
    await page
      .getByRole("navigation", { name: "Jobs" })
      .locator("[data-folder][data-id] .name")
      .allTextContents()
  ).map((text) => text.trim());
  expect(names).toEqual(home);
});

test("marks Watch for every drawn job and Read for prior authorization, with links, and nothing else yet", async ({
  page,
}) => {
  await page.goto("/blueprints");
  // At least prior authorization and the eBay store agent are drawn.
  expect(WATCHED).toContain("ebay-store-agent");
  const ready = table(page).getByRole("link", { name: /^Ready: / });
  await expect(ready).toHaveCount(READY);
  for (const id of WATCHED) {
    await expect(
      table(page).getByRole("link", {
        name: `Ready: Watch, ${titleOf(id)}`,
        exact: true,
      }),
    ).toHaveAttribute("href", `/job/${id}`);
  }
  await expect(
    table(page).getByRole("link", { name: /^Ready: Watch, / }),
  ).toHaveCount(WATCHED.length);
  await expect(
    table(page).getByRole("link", {
      name: "Ready: Read, Prior authorization letters",
    }),
  ).toHaveAttribute(
    "href",
    "https://github.com/jeremiahcarreon/jeremiahcarreon.com/tree/main/samples/laravel-php",
  );
  // Every other cell is a small hollow dot with no word on it. A screen
  // reader hears "Not ready yet". 9 jobs times 5 parts, less the ready.
  const notReady = table(page).getByRole("img", { name: "Not ready yet" });
  await expect(notReady).toHaveCount(45 - READY);
  expect(
    (await notReady.allTextContents()).every((text) => text.trim() === ""),
  ).toBe(true);
  await expect(page.getByText("Coming")).toHaveCount(0);
});

test("each Ready mark is a link to that part", async ({ page }) => {
  await page.goto("/blueprints");
  const marks = table(page).locator(".ready");
  await expect(marks).toHaveCount(READY);
  for (const mark of await marks.all()) {
    expect(await mark.evaluate((element) => element.tagName)).toBe("A");
    await expect(mark).toHaveAttribute("href", /\S/);
    await expect(mark).toHaveText("Ready");
  }
});

for (const id of WATCHED) {
  test(`its Watch link for ${id} opens a page that plays the scene`, async ({
    page,
  }) => {
    await page.goto("/blueprints");
    await table(page)
      .getByRole("link", { name: `Ready: Watch, ${titleOf(id)}`, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/job/${id}$`));
    await expect(page.locator(`[data-stage-job="${id}"]`)).toHaveCount(1);
  });
}

test("is in the sitemap while its switch is on", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  expect(xml).toContain("<loc>https://jeremiahcarreon.com/blueprints</loc>");
  expect(xml).not.toContain("[blueprints]");
});

test("ships no JavaScript and no inline styles", async ({ page }) => {
  await page.goto("/blueprints");
  expect(await page.locator("script").count()).toBe(0);
  expect(await page.locator("style").count()).toBe(0);
  expect(await page.locator("[style]").count()).toBe(0);
});

test("on a phone, the page does not scroll sideways, and the table scrolls in its own box", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
  });
  const page = await context.newPage();
  await page.goto("/blueprints");
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBe(320);
  const box = page.getByRole("region", {
    name: "The nine jobs and their five parts. A mark is a part that is ready.",
  });
  expect(
    await box.evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);
  await context.close();
});

test("passes the accessibility rules for WCAG 2.2 AA", async ({ page }) => {
  await page.goto("/blueprints");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
