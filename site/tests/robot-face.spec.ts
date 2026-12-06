import { expect, test, type Browser, type Page } from "@playwright/test";
import { faviconSvg } from "../src/lib/robot-face";

// Extra 4 in direction/06: the robot is the face of the site. Its eyes
// follow the pointer on the title card and on the About badge, and follow
// the last tap on a phone. The page for an address that doesn't exist has
// it holding an empty folder. The icon in the browser tab is its head. It
// nods when a job ends, and wipes its brow when a trouble is handled.
// With reduced motion, all of it is still. Behind the robotFace switch.

const titleEyes = (page: Page) => page.locator("[data-title-card] [data-gaze]");
const badgeEyes = (page: Page) => page.locator("#about [data-gaze]");

/** How far the eyes sit from the middle, across, in the drawing's units. */
const across = (eyes: ReturnType<typeof titleEyes>) =>
  eyes.evaluate((one) => new DOMMatrix(getComputedStyle(one).transform).e);

/** The middle of an element on the screen. */
async function middleOf(eyes: ReturnType<typeof titleEyes>) {
  const box = await eyes.boundingBox();
  if (box === null) throw new Error("The eyes have no box.");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.describe("the robot's eyes", () => {
  test("on the title card, they follow the pointer left and right", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const eyes = titleEyes(page);
    await expect(eyes).toBeVisible();
    const middle = await middleOf(eyes);
    await page.mouse.move(2, middle.y);
    await expect.poll(() => across(eyes)).toBeLessThan(-1);
    await page.mouse.move(1278, middle.y);
    await expect.poll(() => across(eyes)).toBeGreaterThan(1);
  });

  test("on the About badge, they follow the pointer too", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const eyes = badgeEyes(page);
    await eyes.scrollIntoViewIfNeeded();
    const middle = await middleOf(eyes);
    await page.mouse.move(2, middle.y);
    await expect.poll(() => across(eyes)).toBeLessThan(-1);
    await page.mouse.move(1278, middle.y);
    await expect.poll(() => across(eyes)).toBeGreaterThan(1);
  });

  test("on a job's own page, the title card's robot is there and follows too", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/job/prior-authorization");
    const eyes = titleEyes(page);
    const middle = await middleOf(eyes);
    await page.mouse.move(2, middle.y);
    await expect.poll(() => across(eyes)).toBeLessThan(-1);
  });

  test("on a phone, they follow the last tap, and stay there", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto("/");
    const eyes = titleEyes(page);
    const middle = await middleOf(eyes);
    // The thin margin beside the monitor, where a tap presses nothing.
    await page.touchscreen.tap(4, middle.y);
    await expect.poll(() => across(eyes)).toBeLessThan(-1);
    await page.touchscreen.tap(386, middle.y);
    await expect.poll(() => across(eyes)).toBeGreaterThan(1);
    await page.waitForTimeout(500);
    expect(await across(eyes)).toBeGreaterThan(1);
    await context.close();
  });

  test("with reduced motion, they stay still and nothing on either robot moves", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto("/");
    const middle = await middleOf(titleEyes(page));
    await page.mouse.move(2, middle.y);
    await page.mouse.move(1278, middle.y + 300);
    await page.waitForTimeout(400);
    for (const eyes of [titleEyes(page), badgeEyes(page)]) {
      expect(await across(eyes)).toBe(0);
      const moving = await eyes.evaluate((one) =>
        (one.closest("svg") ?? one)
          .getAnimations({ subtree: true })
          .some((a) => a.playState === "running"),
      );
      expect(moving).toBe(false);
    }
    await context.close();
  });

  test("following the pointer writes no style into the page", async ({
    page,
  }) => {
    await page.goto("/");
    await page.mouse.move(10, 10);
    await page.mouse.move(600, 400);
    await page.waitForTimeout(300);
    expect(await page.locator("[style]").count()).toBe(0);
  });
});

// The nod and the wipe are moves on top of the drawing. They are not
// frames of any scene, so the frozen scenes in the unit tests do not
// change. Here a test notes each move the player starts, by its id, once
// per move: both move the head.

/** A page that notes every robot move started in the scene. */
async function watched(
  browser: Browser,
  path: string,
  reduce = false,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { robotMoves: seen });
    const animate: (
      this: Element,
      ...args: Parameters<Element["animate"]>
    ) => Animation = Reflect.get(Element.prototype, "animate");
    Element.prototype.animate = function (frames, options) {
      if (
        typeof options === "object" &&
        (options.id === "nod" || options.id === "wipe") &&
        this.closest("[data-shots]") !== null &&
        this.hasAttribute("data-robot-head")
      ) {
        seen.push(options.id);
      }
      return animate.call(this, frames, options);
    };
  });
  await page.clock.install();
  await page.goto(path);
  return { page, close: () => context.close() };
}

const moves = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { robotMoves: string[] }).robotMoves,
  );

// Each job with the robot in it, and a trouble of its own that stops.
const JOBS = [
  { id: "prior-authorization", stops: "A field is missing" },
  { id: "ebay-store-agent", stops: "Two buyers, one box" },
];

test.describe("the robot in a job", () => {
  test("its nod and its wipe move only what the scene never moves", async ({
    page,
  }) => {
    for (const job of JOBS) {
      await page.goto(`/job/${job.id}`);
      const shots = page.locator("[data-shots]");
      for (const selector of [
        "[data-robot-head]",
        "[data-robot-wipe]",
        "[data-robot-drop]",
      ]) {
        const one = shots.locator(selector);
        await expect(one, `${job.id} ${selector}`).toHaveCount(1);
        await expect(one).not.toHaveAttribute("data-part");
        await expect(one).not.toHaveAttribute("data-object");
      }
    }
  });

  for (const job of JOBS) {
    test(`in ${job.id}, it nods once when the run ends, and wipes nothing`, async ({
      browser,
    }) => {
      const { page, close } = await watched(browser, `/job/${job.id}`);
      await page
        .locator("[data-player-bar]")
        .getByRole("button", { name: "Play", exact: true })
        .click();
      await page.clock.runFor(10000);
      expect(await moves(page)).toEqual([]);
      await page.clock.runFor(40000);
      await expect(page.locator("[data-stage]")).toHaveClass(/\bended\b/);
      expect(await moves(page)).toEqual(["nod"]);
      await close();
    });

    test(`in ${job.id}, it wipes its brow when a trouble that stops is handled`, async ({
      browser,
    }) => {
      const { page, close } = await watched(browser, `/job/${job.id}`);
      await page
        .locator("[data-player-bar]")
        .getByRole("button", { name: "Break it", exact: true })
        .click();
      await page
        .locator("[data-tray]")
        .getByRole("button", { name: job.stops, exact: true })
        .click();
      await page.clock.runFor(40000);
      await expect(page.locator("[data-stage]")).toHaveClass(/\bstopped\b/);
      expect(await moves(page)).toEqual(["wipe"]);
      await close();
    });
  }

  test("after a trouble that goes on, it wipes its brow first, then nods at the end", async ({
    browser,
  }) => {
    const { page, close } = await watched(browser, "/job/prior-authorization");
    await page
      .locator("[data-player-bar]")
      .getByRole("button", { name: "Break it", exact: true })
      .click();
    await page
      .locator("[data-tray]")
      .getByRole("button", { name: "Sent twice", exact: true })
      .click();
    await page.clock.runFor(60000);
    await expect(page.locator("[data-stage]")).toHaveClass(/\bended\b/);
    expect(await moves(page)).toEqual(["wipe", "nod"]);
    await close();
  });

  test("with reduced motion, it neither nods nor wipes its brow", async ({
    browser,
  }) => {
    const { page, close } = await watched(
      browser,
      "/job/prior-authorization",
      true,
    );
    await page
      .locator("[data-player-bar]")
      .getByRole("button", { name: "Break it", exact: true })
      .click();
    await page
      .locator("[data-tray]")
      .getByRole("button", { name: "Sent twice", exact: true })
      .click();
    await page.clock.runFor(60000);
    await expect(page.locator("[data-stage]")).toHaveClass(/\bended\b/);
    expect(await moves(page)).toEqual([]);
    await close();
  });
});

test.describe("the page for an address that doesn't exist", () => {
  test("shows the robot looking into an empty folder, one line, and a way back to the drawer", async ({
    page,
  }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("img", {
        name: "The robot, looking into an empty folder",
      }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Nothing is filed here.",
    );
    const back = page.getByRole("link", { name: "Back to the drawer" });
    await expect(back).toHaveAttribute("href", "/#drawer");
    await back.click();
    await expect(page).toHaveURL(/\/#drawer$/);
    await expect(page.locator("#drawer")).toHaveAttribute("aria-label", "Jobs");
  });

  test("its robot is still with reduced motion", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto("/no-such-page");
    const moving = await page
      .getByRole("img", { name: "The robot, looking into an empty folder" })
      .evaluate((one) =>
        one
          .getAnimations({ subtree: true })
          .some((a) => a.playState === "running"),
      );
    expect(moving).toBe(false);
    await context.close();
  });
});

test.describe("the icon in the browser tab", () => {
  test("is the robot's head, the same file the build makes, and small", async ({
    request,
  }) => {
    const response = await request.get("/favicon.svg");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^image\/svg\+xml/);
    const text = await response.text();
    expect(text).toBe(faviconSvg(true));
    expect(Buffer.byteLength(text)).toBeLessThan(1024);
  });
});
