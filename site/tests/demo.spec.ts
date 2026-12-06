import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The prior authorization demo, drawn with SVG. Without its script, it
// is a plain list of the seven steps, top to bottom. demo-player.spec.ts
// holds what the script adds.

const PATH = "/demo/prior-authorization";
const STEPS = [
  "Press the button",
  "Ask the EHR",
  "The EHR works",
  "The answer comes back",
  "Pick the fields",
  "Pass them on",
  "A new letter",
];

const steps = (page: Page) =>
  page
    .getByRole("list", { name: "The steps" })
    .getByRole("listitem", { includeHidden: true });

test("names the flow, and says it is scripted, with sample data", async ({
  page,
}) => {
  await page.goto(PATH);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Prior authorization, from one button",
  );
  await expect(
    page.getByText(
      "Scripted animation with sample data. Not the flow of any real system.",
    ),
  ).toBeVisible();
});

test("holds the seven steps in order, each with its name", async ({ page }) => {
  await page.goto(PATH);
  await expect(steps(page)).toHaveCount(7);
  await expect(
    steps(page).getByRole("heading", { includeHidden: true }),
  ).toHaveText(STEPS.map((name, at) => `${String(at + 1)}. ${name}`));
});

test("without the script, shows every step as a plain list, top to bottom, with no controls", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(PATH);
  const boxes = await steps(page).evaluateAll((items) =>
    items.map((item) => ({
      top: item.getBoundingClientRect().top,
      hidden: getComputedStyle(item).visibility === "hidden",
    })),
  );
  for (let at = 1; at < boxes.length; at += 1) {
    expect(boxes[at]?.top).toBeGreaterThan(boxes[at - 1]?.top ?? Infinity);
  }
  expect(boxes.some((box) => box.hidden)).toBe(false);
  await expect(page.getByRole("button")).toHaveCount(0);
  await context.close();
});

test("asks the EHR for the sample patient, and ends with a letter to the health plan", async ({
  page,
}) => {
  await page.goto(PATH);
  const all = steps(page);
  await expect(all.nth(1)).toContainText("GET /Patient/1001");
  await expect(all.nth(3)).toContainText("200 OK");
  const letter = all.nth(6);
  await expect(letter).toContainText("To: Sample Health Plan");
  await expect(letter).toContainText("Re: Pat Example");
  await expect(letter).toContainText(
    "We ask you to cover Medication A for Pat Example, for an off-label use.",
  );
  await expect(letter).toContainText(
    "Medication B and Medication C were tried first. Neither worked.",
  );
  await expect(letter).toContainText(
    "Medication A is the next step in the care of Condition X.",
  );
});

test("runs one script, a file of this site's, and nothing written into the page", async ({
  page,
}) => {
  await page.goto(PATH);
  const scripts = page.locator('script:not([type="application/ld+json"])');
  await expect(scripts).toHaveCount(1);
  expect(await scripts.getAttribute("src")).toMatch(/^\/_astro\/[^/]+\.js$/);
});

test("links back to the home page", async ({ page }) => {
  await page.goto(PATH);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Back to the home page" }),
  ).toHaveAttribute("href", "/");
});

// The checker runs as a script in the page, so it can't check the page
// with scripts off.
test("passes the accessibility rules for WCAG 2.2 AA", async ({ page }) => {
  await page.goto(PATH);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});

test("does not scroll sideways on the narrowest phones, 320 pixels wide", async ({
  browser,
}) => {
  for (const javaScriptEnabled of [true, false]) {
    const context = await browser.newContext({
      viewport: { width: 320, height: 640 },
      javaScriptEnabled,
    });
    const page = await context.newPage();
    await page.goto(PATH);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow, String(javaScriptEnabled)).toBe(0);
    await context.close();
  }
});

// The end of the demo: the visitor can build their own, with their own
// agent and the MCP server on this domain. A prompt is printed, and no
// command, because every command the site prints has to run in CI.
test("ends with Build your own: the server's address and a first prompt to hand to Claude", async ({
  page,
}) => {
  await page.goto(PATH);
  const block = page.getByRole("region", { name: "Build your own" });
  await expect(
    block.getByText("https://mcp.jeremiahcarreon.com/mcp", { exact: true }),
  ).toBeVisible();
  await expect(block.locator("[data-prompt]")).toHaveText(
    "Use the MCP server at https://mcp.jeremiahcarreon.com/mcp. Call its build_prior_authorization tool with step 1, then walk me through building my own prior authorization flow, one step at a time.",
  );
  await expect(block).toContainText(
    "It has no login, keeps nothing, and never asks for a key or patient data.",
  );
  await expect(block).not.toContainText(/\b(curl|npx|wget|claude mcp)\b/);
});
