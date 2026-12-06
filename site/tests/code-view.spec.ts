import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

// The code view, from his notes of 5 and 6 December 2026. Watch and Code
// are two views of the same run. The code is the Laravel on PHP sample in
// samples/, which CI runs. The mark on it follows the step, and the
// values under it come from a recorded run of it.

const STEP = 3000;
const stage = (page: Page) => page.locator("[data-stage]");
const view = (page: Page, name: string) =>
  stage(page)
    .getByRole("group", { name: "View" })
    .getByRole("button", { name, exact: true });
const panel = (page: Page) => stage(page).locator("[data-code-view]");
const marked = (page: Page) => panel(page).locator("[data-code] .line.on");
const values = (page: Page) => panel(page).locator("[data-values]");
const dots = (page: Page) =>
  page.getByRole("group", { name: "Steps" }).getByRole("button");

async function still(browser: Browser, width = 1440) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.clock.install();
  return { context, page };
}

async function openCode(page: Page) {
  await page.goto("/");
  await view(page, "Code").click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator("[data-code] .line").first()).toBeVisible();
}

test("the code is not loaded until the code view opens", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await page.goto("/");
  await expect(view(page, "Watch")).toHaveAttribute("aria-pressed", "true");
  expect(asked.filter((path) => path.startsWith("/code/"))).toEqual([]);
  await view(page, "Code").click();
  await expect(panel(page).locator("[data-code] .line").first()).toBeVisible();
  expect(asked).toContain("/code/laravel-php.js");
  await context.close();
});

test("on a wide screen, Code splits the screen like an editor: code on the left, the machine on the right", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  const screen = await stage(page).locator("[data-screen]").boundingBox();
  const code = await panel(page).boundingBox();
  const scene = await stage(page).locator("[data-scene]").boundingBox();
  if (screen === null || code === null || scene === null) {
    throw new Error("A box is missing.");
  }
  expect(code.x).toBeLessThan(screen.x + 2);
  expect(code.x + code.width).toBeLessThanOrEqual(scene.x + 2);
  expect(scene.x + scene.width).toBeGreaterThan(screen.x + screen.width - 2);
  await expect(view(page, "Code")).toHaveAttribute("aria-pressed", "true");
  await context.close();
});

test("shows the Laravel on PHP sample, its flow first, and says the values are recorded", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await expect(
    panel(page).getByRole("button", { name: "Laravel on PHP" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    panel(page).getByRole("button", { name: "The run", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(panel(page)).toContainText("recorded run of this code in CI");
  await expect(panel(page)).toContainText("recorded model reply");
  await panel(page).getByRole("button", { name: "The alert" }).click();
  await expect(panel(page).locator("[data-code]")).toContainText(
    "class StepStuck",
  );
  await context.close();
});

test("the mark on the code follows the step, and so do the values", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await expect(marked(page).first()).toContainText("step: press");
  await stage(page).getByRole("button", { name: "Next" }).click();
  await expect(marked(page).first()).toContainText("step: request");
  await dots(page).nth(2).click();
  await expect(marked(page).first()).toContainText("step: answer");
  await expect(values(page)).toContainText("Pat Example");
  await dots(page).nth(3).click();
  await expect(marked(page).first()).toContainText("step: pick");
  await expect(values(page)).toContainText("recorded model reply");
  await context.close();
});

test("in a failing run, the mark goes to the watcher, the alert, and the retry", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await stage(page).getByRole("button", { name: "Make it fail" }).click();
  await page.clock.runFor(STEP * 2);
  await expect(marked(page).first()).toContainText("step: request");
  await page.clock.runFor(STEP);
  await expect(marked(page).first()).toContainText("step: watch");
  await expect(values(page)).toContainText("stuck");
  await page.clock.runFor(STEP);
  await expect(marked(page).first()).toContainText("step: alert");
  await expect(values(page)).toContainText("slack, mail, vonage");
  await page.clock.runFor(STEP);
  await expect(marked(page).first()).toContainText("step: retry");
  await page.clock.runFor(STEP);
  await expect(marked(page).first()).toContainText("step: answer");
  await context.close();
});

test("Watch goes back to the whole screen", async ({ browser }) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await view(page, "Watch").click();
  await expect(panel(page)).toBeHidden();
  const screen = await stage(page).locator("[data-screen]").boundingBox();
  const scene = await stage(page).locator("[data-scene]").boundingBox();
  expect(scene?.x).toBeCloseTo(screen?.x ?? 0, -1);
  await context.close();
});

test("on a phone, the code sits under the picture", async ({ browser }) => {
  const { context, page } = await still(browser, 390);
  await openCode(page);
  const scene = await stage(page).locator("[data-scene]").boundingBox();
  const code = await panel(page).boundingBox();
  expect(code?.y ?? 0).toBeGreaterThan((scene?.y ?? 0) + (scene?.height ?? 0));
  await context.close();
});

test("with scripts off, there is no code view to open", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(stage(page).getByRole("button", { name: "Code" })).toHaveCount(
    0,
  );
  await context.close();
});

test("the open code view passes the accessibility checks", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  const results = await new AxeBuilder({ page })
    .include("[data-code-view]")
    .analyze();
  expect(results.violations).toEqual([]);
  await context.close();
});
