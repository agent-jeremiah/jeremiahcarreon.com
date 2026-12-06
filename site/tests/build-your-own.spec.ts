import { expect, test, type Page } from "@playwright/test";

// Build your own: the MCP server on this domain, and a first prompt to
// hand to an agent. Since direction/10 it is the monitor's Build tab, on
// prior authorization's page, behind the switch buildTab. While the tab
// is on, the block that sat under the jobs list is gone.
//
// A prompt is printed, and no command, because every command the site
// prints has to run in CI.

const SERVER = "https://mcp.jeremiahcarreon.com/mcp";
const PROMPT =
  "Use the MCP server at https://mcp.jeremiahcarreon.com/mcp. Call its build_prior_authorization tool with step 1, then walk me through building my own prior authorization flow, one step at a time.";

const tab = (page: Page) => page.getByRole("region", { name: "Build it" });

test("the Build tab shows the server's address and a first prompt, word for word", async ({
  page,
}) => {
  await page.goto("/job/prior-authorization?view=build");
  await expect(tab(page).getByText(SERVER, { exact: true })).toBeVisible();
  await expect(tab(page).locator("[data-prompt]")).toHaveText(PROMPT);
  await expect(tab(page)).toContainText(
    "It has no login, keeps nothing, and never asks for a key or patient data.",
  );
});

test("prints no command, only a prompt", async ({ page }) => {
  await page.goto("/job/prior-authorization?view=build");
  await expect(tab(page)).toBeVisible();
  await expect(tab(page)).not.toContainText(/\b(curl|npx|wget|claude mcp)\b/);
  await expect(tab(page).locator("pre")).toHaveCount(0);
});

test("the block under the jobs list is gone while the Build tab is on", async ({
  page,
}) => {
  for (const path of [
    "/",
    "/job/prior-authorization",
    "/job/ebay-store-agent",
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("region", { name: "Build your own" }),
      path,
    ).toHaveCount(0);
  }
});

test("its address and prompt wrap on a phone, so the page never scrolls sideways", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
  });
  const page = await context.newPage();
  await page.goto("/job/prior-authorization?view=build");
  await expect(tab(page)).toBeVisible();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await context.close();
});

// A second prompt, for a developer who wants a whole job and not only
// the guided build. It is behind the switch blueprintPrompt, which is on.
test("offers a second prompt, to start from one of the blueprints", async ({
  page,
}) => {
  await page.goto("/job/prior-authorization?view=build");
  await expect(tab(page).locator("[data-prompt-blueprint]")).toHaveText(
    "Use the MCP server at https://mcp.jeremiahcarreon.com/mcp. Call list_blueprints, help me pick the one closest to my project, then walk me through it part by part: Watch, Read, Build, Deploy, and Operate.",
  );
  await expect(tab(page)).not.toContainText(/\b(curl|npx|wget|claude mcp)\b/);
});
