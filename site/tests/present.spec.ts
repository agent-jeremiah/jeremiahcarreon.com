import { expect, test, type Page } from "@playwright/test";

// Present mode, from direction/06, extra 2, and direction/10: he can run
// the site live on a call. A "Present" button on the monitor's top strip
// fills the screen with the monitor, hides everything else, and makes
// the caption larger. Space plays and pauses, the arrows step, B opens
// "Break it", C switches between Watch and Code, and Escape leaves. A
// small "?" lists the keys.

const stage = (page: Page) => page.locator("[data-stage]");
const strip = (page: Page) => stage(page).locator("[data-screen] .strip");
const label = (page: Page) => stage(page).locator("[data-step-label]");

const open = async (page: Page, path = "/job/prior-authorization") => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(path);
};

const present = async (page: Page) => {
  await strip(page)
    .getByRole("button", { name: "Present", exact: true })
    .click();
  await expect(stage(page)).toHaveClass(/presenting/);
};

test("the top strip has a Present button and a ? for the keys, on every drawn job", async ({
  page,
}) => {
  for (const path of ["/job/prior-authorization", "/job/ebay-store-agent"]) {
    await open(page, path);
    await expect(
      strip(page).getByRole("button", { name: "Present", exact: true }),
      path,
    ).toBeVisible();
    await expect(
      strip(page).getByRole("button", { name: "Keys for present mode" }),
      path,
    ).toBeVisible();
  }
});

test("Present fills the screen with the monitor, hides the rest, and makes the caption larger", async ({
  page,
}) => {
  await open(page);
  const caption = stage(page).locator("[data-caption]");
  const before = await caption.evaluate((one) =>
    Number.parseFloat(getComputedStyle(one).fontSize),
  );
  await present(page);
  const monitor = await stage(page).locator("[data-monitor]").boundingBox();
  expect(monitor?.x ?? 99).toBeLessThanOrEqual(1);
  expect(monitor?.y ?? 99).toBeLessThanOrEqual(1);
  expect(monitor?.width ?? 0).toBeGreaterThanOrEqual(1270);
  expect(monitor?.height ?? 0).toBeGreaterThanOrEqual(790);
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Jobs" })).toBeHidden();
  await expect(page.getByRole("region", { name: "About" })).toBeHidden();
  const after = await caption.evaluate((one) =>
    Number.parseFloat(getComputedStyle(one).fontSize),
  );
  expect(after).toBeGreaterThan(before * 1.2);
  // The picture is whole on the screen.
  const picture = await stage(page)
    .locator("[data-screen] .picture")
    .boundingBox();
  expect((picture?.y ?? 0) + (picture?.height ?? 9999)).toBeLessThanOrEqual(
    800,
  );
});

test("in present mode, space plays and pauses, and the arrows step", async ({
  page,
}) => {
  await open(page);
  await present(page);
  await page.keyboard.press("Space");
  await expect(stage(page)).toHaveClass(/playing/);
  await page.keyboard.press("Space");
  await expect(stage(page)).not.toHaveClass(/playing/);
  const at = async () => (await label(page).textContent()) ?? "";
  const first = await at();
  await page.keyboard.press("ArrowRight");
  await expect.poll(at).not.toBe(first);
  const second = await at();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(at).not.toBe(second);
  // Still presenting: the keys did not press the Present button again.
  await expect(stage(page)).toHaveClass(/presenting/);
});

test("in present mode, B opens Break it, and C switches between Watch and Code", async ({
  page,
}) => {
  await open(page);
  await present(page);
  await page.keyboard.press("b");
  await expect(stage(page).locator("[data-tray]")).toBeVisible();
  // Escape closes the tray first, and stays in present mode.
  await page.keyboard.press("Escape");
  await expect(stage(page).locator("[data-tray]")).toBeHidden();
  await expect(stage(page)).toHaveClass(/presenting/);
  const tab = (name: string) =>
    stage(page).getByRole("tab", { name, exact: true });
  await page.keyboard.press("c");
  await expect(tab("Code")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("c");
  await expect(tab("Watch")).toHaveAttribute("aria-selected", "true");
});

test("Escape leaves present mode, and the page is as it was", async ({
  page,
}) => {
  await open(page);
  await present(page);
  await page.keyboard.press("Escape");
  await expect(stage(page)).not.toHaveClass(/presenting/);
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Jobs" })).toBeVisible();
});

test("the ? lists the keys", async ({ page }) => {
  await open(page);
  await strip(page)
    .getByRole("button", { name: "Keys for present mode" })
    .click();
  const list = stage(page).getByRole("list", { name: "Keys" });
  await expect(list).toBeVisible();
  for (const words of [
    "Space: play or pause",
    "Left and right arrows: step back or on",
    "B: break it",
    "C: switch between Watch and Code",
    "Escape: leave",
  ]) {
    await expect(list).toContainText(words);
  }
});

test("on the home page, once the first one plays, present mode works there too", async ({
  page,
}) => {
  // At rest the home page's monitor is only its title card, with no strip,
  // so Present shows once a job is on the screen.
  await open(page, "/");
  await stage(page).getByRole("button", { name: "Play the first one" }).click();
  await present(page);
  await page.keyboard.press("Space");
  await expect(stage(page)).not.toHaveClass(/playing/);
  await page.keyboard.press("Space");
  await expect(stage(page)).toHaveClass(/playing/);
});

test("adds no inline style, so the page's strict policy holds", async ({
  page,
}) => {
  await open(page);
  await present(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  expect(await page.locator("[style]").count()).toBe(0);
});
