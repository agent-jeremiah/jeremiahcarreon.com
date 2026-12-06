import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { scene } from "../src/jobs/prior-authorization";
import { durationOf, HOLD, troubleOf } from "../src/lib/stage";

// The code view, from his notes of 5 and 6 December 2026, and the six
// fixes from the workstation's read of #80. Watch and Code are tabs in
// the screen's top strip. The code is the Laravel on PHP sample in
// samples/, which CI runs. The lit lines follow the step, and a trouble's
// lines, in whichever file holds them. The values under the code come
// from a recorded run of it.

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1280, height: 900 };
const stage = (page: Page) => page.locator("[data-stage]");
const tab = (page: Page, name: string) =>
  stage(page).getByRole("tab", { name, exact: true });
const panel = (page: Page) => stage(page).locator("[data-code-view]");
const lit = (page: Page) => panel(page).locator("[data-code] .line.on");
const values = (page: Page) => panel(page).locator("[data-values]");
const dots = (page: Page) =>
  page.getByRole("group", { name: "Steps" }).getByRole("button");
const fileTab = (page: Page) =>
  panel(page).locator('[data-files] button[aria-pressed="true"]');
const stepTime = (index: number) =>
  durationOf(scene.steps[index]?.frames ?? []) + HOLD;
const beatTime = (id: string, index: number) =>
  durationOf(troubleOf(scene, id).beats[index]?.frames ?? []) + HOLD;

async function still(
  browser: Browser,
  size = WIDE,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    viewport: size,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.clock.install();
  // The job's own page: it is picked, so its view tabs are in the title bar.
  await page.goto("/job/prior-authorization");
  return { context, page };
}

async function openCode(page: Page): Promise<void> {
  await tab(page, "Code").click();
  await expect(panel(page)).toBeVisible();
  await expect(lit(page).first()).toBeVisible();
}

/** Where the first lit line sits in the pane, as a share of its height. */
const litSpot = (page: Page) =>
  panel(page)
    .locator("[data-code-body]")
    .evaluate((body) => {
      const first = body.querySelector(".line.on");
      if (first === null) return -1;
      const pane = body.getBoundingClientRect();
      const line = first.getBoundingClientRect();
      return (line.top - pane.top) / pane.height;
    });

test("Watch and Code are tabs in the monitor's title bar, big enough to tap, and the code loads only when Code opens", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await page.reload();
  await expect(
    stage(page).locator(".bezel-top").getByRole("tablist", { name: "View" }),
  ).toBeVisible();
  for (const name of ["Watch", "Code"]) {
    const box = await tab(page, name).boundingBox();
    expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(40);
  }
  await expect(tab(page, "Watch")).toHaveAttribute("aria-selected", "true");
  expect(asked.filter((path) => path.startsWith("/code/"))).toEqual([]);
  await openCode(page);
  expect(asked).toContain("/code/laravel-php.js");
  await expect(tab(page, "Code")).toHaveAttribute("aria-selected", "true");
  await context.close();
});

test("on a wide screen, the code takes a little more than half the picture, at 14 pixels or more, and long lines wrap", async ({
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
  expect(code.width / screen.width).toBeGreaterThan(0.52);
  expect(code.width / screen.width).toBeLessThan(0.62);
  expect(code.x + code.width).toBeLessThanOrEqual(scene.x + 2);
  const size = await panel(page)
    .locator("[data-code] .tx")
    .first()
    .evaluate((one) => Number.parseFloat(getComputedStyle(one).fontSize));
  expect(size).toBeGreaterThanOrEqual(14);
  const sideways = await panel(page)
    .locator("[data-code-body]")
    .evaluate((body) => body.scrollWidth - body.clientWidth);
  expect(sideways).toBeLessThanOrEqual(1);
  await context.close();
});

test("shows the Laravel on PHP sample, and says the values are recorded", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await expect(
    panel(page).getByRole("button", { name: "Laravel on PHP" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(fileTab(page)).toHaveText("The run");
  await expect(panel(page)).toContainText("recorded run of this code in CI");
  await expect(panel(page)).toContainText("recorded model reply");
  await context.close();
});

for (const size of [WIDE, PHONE]) {
  test(`at ${String(size.width)} wide, the lit lines follow every step, near the top of the pane, and so do the values`, async ({
    browser,
  }) => {
    const { context, page } = await still(browser, size);
    await openCode(page);
    for (const [index, step] of scene.steps.entries()) {
      await dots(page).nth(index).click();
      await expect(lit(page).first(), step.id).toContainText(
        `step: ${step.id}`,
      );
      const spot = await litSpot(page);
      expect(spot, step.id).toBeGreaterThanOrEqual(0);
      expect(spot, step.id).toBeLessThan(0.4);
    }
    await dots(page).nth(2).click();
    await expect(values(page)).toContainText("Pat Example");
    await dots(page).nth(3).click();
    await expect(values(page)).toContainText("recorded model reply");
    await context.close();
  });
}

test("on a phone, the pane shows at least twelve lines, under the player bar", async ({
  browser,
}) => {
  const { context, page } = await still(browser, PHONE);
  await openCode(page);
  const body = panel(page).locator("[data-code-body]");
  const lines = await body.evaluate((one) => {
    const line = one.querySelector(".line");
    return line === null
      ? 0
      : one.clientHeight / line.getBoundingClientRect().height;
  });
  expect(lines).toBeGreaterThanOrEqual(12);
  const bar = await stage(page).locator("[data-player-bar]").boundingBox();
  const code = await panel(page).boundingBox();
  const picture = await stage(page)
    .locator("[data-screen] .picture")
    .boundingBox();
  expect(bar?.y ?? 0).toBeGreaterThan(
    (picture?.y ?? 0) + (picture?.height ?? 0) - 1,
  );
  expect(code?.y ?? 0).toBeGreaterThan((bar?.y ?? 0) + (bar?.height ?? 0) - 1);
  await context.close();
});

test("the EHR is slow: the lines light the trouble, the alert, and the retry, then the run", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await stage(page).locator('[data-player-bar] [data-action="break"]').click();
  await stage(page)
    .locator("[data-tray]")
    .getByRole("button", { name: "The EHR is slow" })
    .click();
  await page.clock.runFor(stepTime(0));
  await expect(lit(page).first()).toContainText("step: request");
  await page.clock.runFor(beatTime("ehr-slow", 0));
  await expect(lit(page).first()).toContainText("step: alert");
  await page.clock.runFor(beatTime("ehr-slow", 1));
  await expect(lit(page).first()).toContainText("step: retry");
  await page.clock.runFor(beatTime("ehr-slow", 2));
  await expect(lit(page).first()).toContainText("step: answer");
  await context.close();
});

test("the EHR is down: the lines light the request, the alert, the retry, and then the part that stops the run", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await stage(page).locator('[data-player-bar] [data-action="break"]').click();
  await stage(page)
    .locator("[data-tray]")
    .getByRole("button", { name: "The EHR is down" })
    .click();
  await page.clock.runFor(stepTime(0));
  await expect(lit(page).first()).toContainText("step: request");
  await page.clock.runFor(beatTime("ehr-down", 0));
  await expect(lit(page).first()).toContainText("step: alert");
  await page.clock.runFor(beatTime("ehr-down", 1));
  await expect(lit(page).first()).toContainText("step: retry");
  await page.clock.runFor(beatTime("ehr-down", 2));
  await expect(lit(page).first()).toContainText("trouble: ehr-down");
  await context.close();
});

test("sent twice: the view switches to the file that holds the trouble, then back to the run", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await expect(fileTab(page)).toHaveText("The run");
  await stage(page).locator('[data-player-bar] [data-action="break"]').click();
  await stage(page)
    .locator("[data-tray]")
    .getByRole("button", { name: "Sent twice" })
    .click();
  await expect(lit(page).first()).toContainText("trouble: sent-twice");
  await expect(fileTab(page)).not.toHaveText("The run");
  await page.clock.runFor(
    beatTime("sent-twice", 0) + beatTime("sent-twice", 1),
  );
  await expect(lit(page).first()).toContainText("step: answer");
  await expect(fileTab(page)).toHaveText("The run");
  await context.close();
});

test("Watch goes back to the whole screen", async ({ browser }) => {
  const { context, page } = await still(browser);
  await openCode(page);
  await tab(page, "Watch").click();
  await expect(panel(page)).toBeHidden();
  const screen = await stage(page).locator("[data-screen]").boundingBox();
  const scene = await stage(page).locator("[data-scene]").boundingBox();
  expect(scene?.x).toBeCloseTo(screen?.x ?? 0, -1);
  await context.close();
});

test("See the code on the end card opens the code view", async ({
  browser,
}) => {
  const { context, page } = await still(browser);
  await dots(page).last().click();
  await stage(page).locator('[data-player-bar] [data-action="play"]').click();
  await page.clock.runFor(stepTime(scene.steps.length - 1) + 100);
  await stage(page)
    .locator("[data-end-card]")
    .getByRole("button", { name: "See the code" })
    .click();
  await expect(panel(page)).toBeVisible();
  await context.close();
});

test("with scripts off, there is no code view to open", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/job/prior-authorization");
  await expect(stage(page).getByRole("tab", { name: "Code" })).toHaveCount(0);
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
