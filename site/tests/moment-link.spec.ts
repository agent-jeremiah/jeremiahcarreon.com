import { expect, test, type Page } from "@playwright/test";
import { scene } from "../src/jobs/prior-authorization";
import { script } from "../src/jobs/prior-authorization.script";
import { troubleOf } from "../src/lib/stage";

// A link to an exact moment, from direction/06, extra 3, and direction/10.
// The address carries the job, the step, the trouble, and the view, as in
// /job/prior-authorization?trouble=sent-twice&step=3&view=code. In a
// trouble, the step is the trouble's own beat, from 1. "Copy link" in the
// bar copies the address for what is on screen now. Opening such an
// address shows that moment, paused.

const stage = (page: Page) => page.locator("[data-stage]");
const caption = (page: Page) => stage(page).locator("[data-caption]");
const label = (page: Page) => stage(page).locator("[data-step-label]");
const bar = (page: Page) => stage(page).locator("[data-player-bar]");
const copy = (page: Page) =>
  bar(page).getByRole("button", { name: "Copy link", exact: true });

const open = async (page: Page, path: string) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path);
};

const copied = async (page: Page) => {
  await copy(page).click();
  await expect(stage(page).getByRole("status")).toHaveText("Link copied.");
  return page.evaluate(() => navigator.clipboard.readText());
};

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

test("opening a step's address shows that step, paused", async ({ page }) => {
  await open(page, "/job/prior-authorization?step=3");
  await expect(label(page)).toHaveText("Step 3 of 7");
  await expect(caption(page)).toHaveText(script.beats[2].caption);
  await expect(stage(page)).toHaveClass(/started/);
  await expect(stage(page)).not.toHaveClass(/playing/);
  await expect(stage(page)).toHaveAttribute(
    "data-step",
    scene.steps[2]?.id ?? "",
  );
});

test("opening a trouble's address shows that beat of the trouble, paused, and Play goes on from it", async ({
  page,
}) => {
  const trouble = troubleOf(scene, "ehr-down");
  await open(page, "/job/prior-authorization?trouble=ehr-down&step=2");
  await expect(stage(page)).toHaveAttribute("data-trouble", "ehr-down");
  await expect(stage(page)).toHaveAttribute("data-beat", "1");
  await expect(caption(page)).toHaveText(trouble.beats[1]?.caption ?? "");
  await expect(stage(page)).not.toHaveClass(/playing/);
  await bar(page).getByRole("button", { name: "Play", exact: true }).click();
  await expect(caption(page)).toHaveText(trouble.beats[2]?.caption ?? "", {
    timeout: 10_000,
  });
});

test("the direction's own example opens: a step past a trouble's last beat holds its last beat", async ({
  page,
}) => {
  // "Sent twice" has two beats, so step 3 holds the second.
  const trouble = troubleOf(scene, "sent-twice");
  await open(
    page,
    "/job/prior-authorization?trouble=sent-twice&step=3&view=code",
  );
  await expect(stage(page)).toHaveAttribute("data-trouble", "sent-twice");
  await expect(stage(page)).toHaveAttribute(
    "data-beat",
    String(trouble.beats.length - 1),
  );
  await expect(
    stage(page).getByRole("tab", { name: "Code", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
});

test("view=code opens the Code view", async ({ page }) => {
  await open(page, "/job/prior-authorization?step=4&view=code");
  await expect(
    stage(page).getByRole("tab", { name: "Code", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(label(page)).toHaveText("Step 4 of 7");
});

test("Copy link copies the address for what is on screen now", async ({
  page,
  baseURL,
}) => {
  await open(page, "/job/prior-authorization");
  await page
    .getByRole("group", { name: "Steps" })
    .getByRole("button")
    .nth(4)
    .click();
  expect(await copied(page)).toBe(
    `${baseURL ?? ""}/job/prior-authorization?step=5`,
  );
  await stage(page).getByRole("tab", { name: "Code", exact: true }).click();
  expect(await copied(page)).toBe(
    `${baseURL ?? ""}/job/prior-authorization?step=5&view=code`,
  );
});

test("a copied trouble moment opens to the same moment", async ({
  page,
  baseURL,
}) => {
  await open(page, "/job/prior-authorization?trouble=ehr-down&step=2");
  const link = await copied(page);
  expect(link).toBe(
    `${baseURL ?? ""}/job/prior-authorization?trouble=ehr-down&step=2`,
  );
  await page.goto(link);
  await expect(stage(page)).toHaveAttribute("data-trouble", "ehr-down");
  await expect(stage(page)).toHaveAttribute("data-beat", "1");
});

test("the home page's copied link names the job", async ({ page, baseURL }) => {
  await open(page, "/");
  await stage(page).getByRole("button", { name: "Play the first one" }).click();
  await bar(page).getByRole("button", { name: "Pause", exact: true }).click();
  const link = await copied(page);
  expect(
    link.startsWith(`${baseURL ?? ""}/job/prior-authorization?step=`),
  ).toBe(true);
});

test("works on a job drawn from the kit", async ({ page }) => {
  await open(page, "/job/ebay-store-agent?step=2");
  await expect(label(page)).toHaveText("Step 2 of 6");
  await expect(stage(page)).not.toHaveClass(/playing/);
});

test("an address that names no real moment opens the page at rest", async ({
  page,
}) => {
  for (const query of [
    "?step=99",
    "?step=0",
    "?trouble=nope&step=1",
    "?step=two",
  ]) {
    await open(page, `/job/prior-authorization${query}`);
    await expect(stage(page), query).not.toHaveClass(/started/);
    await expect(
      stage(page).locator("[data-title-card]").getByRole("button", {
        name: "Play",
      }),
      query,
    ).toBeVisible();
  }
});
