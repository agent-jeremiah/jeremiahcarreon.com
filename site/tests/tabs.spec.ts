import { expect, test, type Page } from "@playwright/test";

// Five tabs on the monitor, from direction/10: Watch, Code, Logs, Deploy,
// and Build, the five parts of a blueprint. Prior authorization has all
// five. A job that lacks a part does not show its tab.

const stage = (page: Page) => page.locator("[data-stage]");
const tab = (page: Page, name: string) =>
  stage(page).getByRole("tab", { name, exact: true });
const panel = (page: Page, name: string) =>
  stage(page).locator(`[data-panel="${name}"]`);

const open = async (page: Page, query = "") => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/job/prior-authorization${query}`);
};

test("prior authorization has five tabs: Watch, Code, Logs, Deploy, Build", async ({
  page,
}) => {
  await open(page);
  await expect(
    stage(page).getByRole("tablist", { name: "View" }).getByRole("tab"),
  ).toHaveText(["Watch", "Code", "Logs", "Deploy", "Build"]);
});

test("a job with no sample shows no tabs it lacks", async ({ page }) => {
  await page.goto("/job/ebay-store-agent");
  for (const name of ["Code", "Logs", "Deploy", "Build"]) {
    await expect(tab(page, name), name).toHaveCount(0);
  }
});

test("each tab shows its own panel, and only one at a time", async ({
  page,
}) => {
  await open(page);
  for (const name of ["logs", "deploy", "build", "code"]) {
    await tab(page, name.charAt(0).toUpperCase() + name.slice(1)).click();
    await expect(panel(page, name), name).toBeVisible();
    for (const other of ["logs", "deploy", "build", "code"]) {
      if (other !== name) await expect(panel(page, other), other).toBeHidden();
    }
  }
  await tab(page, "Watch").click();
  for (const name of ["logs", "deploy", "build", "code"]) {
    await expect(panel(page, name), name).toBeHidden();
  }
});

test("Logs: one line per ledger row of the recorded run, the step and its message, and the beat on screen is lit", async ({
  page,
}) => {
  await open(page, "?step=2&view=logs");
  const lines = panel(page, "logs").locator("[data-log-line]:visible");
  await expect(lines).toHaveCount(7);
  await expect(lines.nth(1)).toContainText("request");
  await expect(lines.nth(1)).toContainText("The EHR answered.");
  await expect(
    panel(page, "logs").locator("[data-log-line].lit:visible"),
  ).toHaveText([/request.*The EHR answered\./]);
  // No timestamps and no durations: no digit but the sample member id.
  const words = (await panel(page, "logs").innerText()).replaceAll(
    "SAMPLE-0001",
    "",
  );
  expect(words).not.toMatch(/\d/);
  await expect(panel(page, "logs")).toContainText(
    "These lines are what the Laravel on PHP sample wrote",
  );
});

test("Logs: in a trouble, its own rows show, and the lit row follows the beat", async ({
  page,
}) => {
  await open(page, "?trouble=ehr-down&step=1&view=logs");
  const shown = panel(page, "logs").locator("[data-log-line]:visible");
  await expect(
    shown.filter({ hasText: "The EHR gave no answer in time." }),
  ).toHaveCount(1);
  // Slice 1e: the sample tells the role the plan names, by the ways it
  // names, and tries three times. So two alerts come before the stop.
  await expect(
    shown.filter({
      hasText:
        "The manager was told by email and text. The job is trying again.",
    }),
  ).toHaveCount(2);
  await expect(
    panel(page, "logs").locator("[data-log-line].lit:visible"),
  ).toContainText(["The EHR gave no answer in time."]);
  await page.goto("/job/prior-authorization?trouble=ehr-down&step=3&view=logs");
  await expect(
    panel(page, "logs").locator("[data-log-line].lit:visible").first(),
  ).toContainText("The queue tried again");
  // The lit line is in view inside the panel.
  const lit = await panel(page, "logs")
    .locator("[data-log-line].lit:visible")
    .first()
    .boundingBox();
  const box = await panel(page, "logs")
    .locator("[data-log-body]")
    .boundingBox();
  expect(lit?.y ?? 0).toBeGreaterThanOrEqual((box?.y ?? 0) - 1);
  expect((lit?.y ?? 0) + (lit?.height ?? 0)).toBeLessThanOrEqual(
    (box?.y ?? 0) + (box?.height ?? 0) + 1,
  );
});

test("Deploy: draws the eight parts once each, and the lines, with the laptop command and the note", async ({
  page,
}) => {
  await open(page, "?view=deploy");
  const deploy = panel(page, "deploy");
  for (const name of [
    "web",
    "worker",
    "queue",
    "database",
    "secrets",
    "logs",
    "alarm",
    "topic",
  ]) {
    await expect(
      deploy.locator(`[data-deploy-part="${name}"]`),
      name,
    ).toHaveCount(1);
  }
  await expect(deploy.locator("[data-deploy-line]")).toHaveCount(8);
  await expect(deploy.locator("code")).toHaveText([
    "docker compose run --rm sample php artisan prior-auth:run",
  ]);
  await expect(deploy).toContainText(
    "Nothing here has been applied to a real account by this site.",
  );
  // Where the Terraform is checked instead, in one line.
  await expect(deploy).toContainText(
    "CI checks this Terraform on every change: its format, that it is valid, and its tests against a stand-in for AWS.",
  );
});

test("Deploy: the part the beat uses lights", async ({ page }) => {
  const lit = () =>
    panel(page, "deploy")
      .locator("[data-deploy-part].lit")
      .evaluateAll((all) =>
        all.map((one) => one.getAttribute("data-deploy-part")),
      );
  await open(page, "?step=2&view=deploy");
  await expect.poll(lit).toEqual(["web"]);
  await page.goto(
    "/job/prior-authorization?trouble=ehr-down&step=3&view=deploy",
  );
  await expect.poll(lit).toEqual(["worker", "queue"]);
  await page.goto(
    "/job/prior-authorization?trouble=ehr-down&step=2&view=deploy",
  );
  await expect.poll(lit).toEqual(["alarm", "topic"]);
});

test("Build: the MCP server, the first prompt, and what the server will ask, and the block under the page is gone", async ({
  page,
}) => {
  await open(page, "?view=build");
  const build = panel(page, "build");
  await expect(build).toContainText("https://mcp.jeremiahcarreon.com/mcp");
  await expect(build.locator("[data-prompt]")).toContainText(
    "build_prior_authorization",
  );
  await expect(build).toContainText("The server walks you through it");
  await expect(
    page.getByRole("heading", { name: "Build your own" }),
  ).toHaveCount(0);
});

test("a copied link keeps the tab", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "?step=2");
  await tab(page, "Logs").click();
  await stage(page)
    .getByRole("button", { name: "Copy link", exact: true })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${baseURL ?? ""}/job/prior-authorization?step=2&view=logs`,
  );
});

test("on a phone, the five tabs sit in one row that scrolls sideways", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto("/job/prior-authorization");
  const list = stage(page).getByRole("tablist", { name: "View" });
  const tops = await list
    .getByRole("tab")
    .evaluateAll((all) =>
      all.map((one) => Math.round(one.getBoundingClientRect().top)),
    );
  expect(new Set(tops).size).toBe(1);
  expect(await list.evaluate((one) => one.scrollWidth > one.clientWidth)).toBe(
    true,
  );
  await context.close();
});
