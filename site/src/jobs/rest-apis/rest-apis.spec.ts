import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { compileJob } from "../../kit/script";
import { durationOf, HOLD, troubleOf } from "../../lib/stage";
import job from "./job";
import { script } from "./script";

// The REST APIs page plays its scene: a suggested scene from direction/02.
// He has not described this job yet. It is drawn by the general renderer,
// src/kit/KitScene.astro, from its script. With reduced motion each move
// lands at once, and the page's clock stands in for time, so a test can
// step through the run beat by beat.

const PATH = "/job/rest-apis";
const scene = compileJob(job);
const CAPTIONS = script.beats.map((beat) => beat.caption);
const WIDE = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };
const AXE = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const TROUBLES = {
  "wrong-shape": "The wrong shape",
  "slow-erp": "The ERP is slow",
} as const;
type TroubleId = keyof typeof TROUBLES;

const stepTime = (index: number) =>
  durationOf(scene.steps[index]?.frames ?? []) + HOLD;
const beatTime = (id: TroubleId, index: number) =>
  durationOf(troubleOf(scene, id).beats[index]?.frames ?? []) + HOLD;

const stage = (page: Page) => page.locator("[data-stage]");
const caption = (page: Page) => page.locator("[data-caption]");
const bar = (page: Page) => stage(page).locator("[data-player-bar]");
const barButton = (page: Page, name: string) =>
  bar(page).getByRole("button", { name, exact: true });
const dots = (page: Page) =>
  page.getByRole("group", { name: "Steps" }).getByRole("button");
const opacity = (page: Page, part: string) =>
  stage(page)
    .locator(`[data-part="${part}"]`)
    .evaluate((one) => Number(getComputedStyle(one).opacity));
const turned = (page: Page, part: string) =>
  stage(page)
    .locator(`[data-part="${part}"]`)
    .evaluate((one) => {
      const matrix = new DOMMatrix(getComputedStyle(one).transform);
      return Math.round((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI);
    });
const tape = (page: Page) =>
  stage(page).locator("[data-tape-lines] li").allTextContents();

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
  await page.goto(PATH);
  return { context, page };
}

async function breakIt(page: Page, id: TroubleId): Promise<void> {
  await barButton(page, "Break it").click();
  await stage(page)
    .locator("[data-tray]")
    .getByRole("button", { name: TROUBLES[id], exact: true })
    .click();
}

/** The drawn object each station is, by its station's id. */
const OBJECTS = Object.fromEntries(
  script.cast.map((one) => [one.id, one.object]),
);

/** Words in the scene that show, and are cut by the picture's edge. */
async function cutWords(page: Page): Promise<string[]> {
  return stage(page)
    .locator("[data-scene]")
    .evaluate((box) => {
      const picture = box.getBoundingClientRect();
      return [...box.querySelectorAll("text")]
        .filter((one) => {
          let seen = 1;
          for (let at: Element | null = one; at !== null; at = at.parentElement)
            seen *= Number(getComputedStyle(at).opacity);
          return seen > 0.3 && one.textContent.trim() !== "";
        })
        .filter((one) => {
          const rect = one.getBoundingClientRect();
          const inside =
            rect.left >= picture.left - 1 &&
            rect.right <= picture.right + 1 &&
            rect.top >= picture.top - 1 &&
            rect.bottom <= picture.bottom + 1;
          const outside =
            rect.right <= picture.left + 1 ||
            rect.left >= picture.right - 1 ||
            rect.bottom <= picture.top + 1 ||
            rect.top >= picture.bottom - 1;
          return !inside && !outside;
        })
        .map((one) => one.textContent);
    });
}

/** The pixel height of each word in the scene that shows in the picture. */
async function wordSizes(
  page: Page,
): Promise<{ text: string; size: number }[]> {
  return stage(page)
    .locator("[data-scene]")
    .evaluate((box) => {
      const picture = box.getBoundingClientRect();
      return [...box.querySelectorAll("text")]
        .filter((one) => {
          let seen = 1;
          for (let at: Element | null = one; at !== null; at = at.parentElement)
            seen *= Number(getComputedStyle(at).opacity);
          const rect = one.getBoundingClientRect();
          const shows =
            rect.right > picture.left &&
            rect.left < picture.right &&
            rect.bottom > picture.top &&
            rect.top < picture.bottom;
          return seen > 0.3 && shows && one.textContent.trim() !== "";
        })
        .map((one) => ({
          text: one.textContent.trim(),
          size:
            (one instanceof SVGGraphicsElement
              ? (one.getScreenCTM()?.a ?? 0)
              : 0) * Number.parseFloat(getComputedStyle(one).fontSize),
        }));
    });
}

/** Whether the working station's drawing is whole in the picture. */
async function stationWhole(page: Page, station: string): Promise<boolean> {
  const picture = await stage(page).locator("[data-scene]").boundingBox();
  const object = await stage(page)
    .locator(`[data-object="${OBJECTS[station] ?? ""}"]`)
    .boundingBox();
  if (picture === null || object === null) return false;
  return (
    object.x >= picture.x - 1 &&
    object.y >= picture.y - 1 &&
    object.x + object.width <= picture.x + picture.width + 1 &&
    object.y + object.height <= picture.y + picture.height + 1
  );
}

test.describe("the REST APIs page", () => {
  test('shows its scene on the stage, not "Scene coming", with the line that says it is scripted', async ({
    page,
  }) => {
    await page.goto(PATH);
    await expect(stage(page).getByRole("heading", { level: 2 })).toHaveText(
      "REST APIs for ERP and order management",
    );
    await expect(stage(page)).not.toContainText("Scene coming");
    await expect(stage(page)).not.toContainText("being drawn");
    await expect(barButton(page, "Play")).toBeVisible();
    await expect(
      stage(page).getByText(script.notice, { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('[data-stage-job="rest-apis"] [data-scene]'),
    ).toHaveCount(1);
  });

  test("has no robot on stage, since this job has no AI in it", async ({
    page,
  }) => {
    await page.goto(PATH);
    await expect(stage(page).locator('[data-part="pupils"]')).toHaveCount(0);
    await expect(stage(page).locator('[data-object^="robot"]')).toHaveCount(0);
  });

  test("plays the five beats in turn, then the end card says no order was placed", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await stage(page).getByRole("button", { name: "Play the demo" }).click();
    for (const [index, line] of CAPTIONS.entries()) {
      await expect(caption(page), String(index)).toHaveText(line);
      await expect(
        stage(page).getByText(script.notice, { exact: true }),
      ).toBeVisible();
      await page.clock.runFor(stepTime(index));
    }
    await expect(caption(page)).toHaveText(script.end);
    await expect(barButton(page, "Play again")).toBeVisible();
    await expect(
      stage(page).getByText(script.notice, { exact: true }),
    ).toBeVisible();
    await context.close();
  });

  test("prints the tape's line at each beat", async ({ browser }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    for (let index = 0; index < CAPTIONS.length; index += 1) {
      await page.clock.runFor(stepTime(index));
    }
    await expect(caption(page)).toHaveText(script.end);
    expect(await tape(page)).toEqual(script.beats.flatMap((one) => one.tape));
    await context.close();
  });

  test("steps: Next, Back, and the dots move one beat, and each beat leaves its mark", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const label = stage(page).locator("[data-step-label]");
    await expect(label).toHaveText("Step 1 of 5");
    await expect(barButton(page, "Back")).toBeDisabled();
    await barButton(page, "Next").click();
    await expect(label).toHaveText("Step 2 of 5");
    await expect(caption(page)).toHaveText(CAPTIONS[1] ?? "");
    // The parcel fits, and the arm is up.
    expect(await turned(page, "barrier-arm")).toBeLessThan(-45);
    await barButton(page, "Back").click();
    await expect(label).toHaveText("Step 1 of 5");
    expect(await turned(page, "barrier-arm")).toBe(0);
    // The twin is stamped seen, and gone.
    await dots(page).nth(2).click();
    await expect(caption(page)).toHaveText(CAPTIONS[2] ?? "");
    expect(await opacity(page, "twin-seen")).toBe(1);
    expect(await opacity(page, "job2")).toBe(0);
    // The ledger has its line.
    await dots(page).nth(3).click();
    expect(await opacity(page, "job")).toBe(0);
    // Word reaches both buildings.
    await dots(page).last().click();
    await expect(barButton(page, "Next")).toBeDisabled();
    expect(await opacity(page, "warehouse-lit")).toBe(1);
    expect(await opacity(page, "office-lit")).toBe(1);
    await context.close();
  });

  test("Break it plays the wrong shape: it does not fit, the arm stays down, and a card says what is missing", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "wrong-shape");
    const captions = troubleOf(scene, "wrong-shape").beats.map(
      (one) => one.caption,
    );
    for (const [index, line] of captions.entries()) {
      await expect(caption(page), String(index)).toHaveText(line);
      if (index === 0) expect(await opacity(page, "notched")).toBe(1);
      await page.clock.runFor(beatTime("wrong-shape", index));
    }
    await expect(caption(page)).toHaveText(
      "A bad request is turned back at the door, with the reason.",
    );
    expect(await opacity(page, "cutout-red")).toBe(1);
    expect(await turned(page, "barrier-arm")).toBe(0);
    expect(await opacity(page, "card")).toBe(1);
    await expect(
      stage(page).locator("[data-scene]").getByText(script.words.reason),
    ).toBeVisible();
    await expect(
      stage(page).locator("[data-end-card]").getByRole("button", {
        name: "Play again",
      }),
    ).toBeVisible();
    expect(await tape(page)).toEqual([
      "Order in. A field is missing.",
      "Shape check failed.",
      "Turned back: missing address.",
    ]);
    await expect(
      stage(page).getByText(script.notice, { exact: true }),
    ).toBeVisible();
    await context.close();
  });

  test("Break it plays the slow ERP: the order waits in the tray by its clock, goes in, and the run goes on to the end", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "slow-erp");
    // It plays the first three beats, then its own.
    for (let index = 0; index < 3; index += 1) {
      await expect(caption(page), String(index)).toHaveText(
        CAPTIONS[index] ?? "",
      );
      await page.clock.runFor(stepTime(index));
    }
    await expect(caption(page)).toHaveText("The ERP is slow to answer.");
    expect(await opacity(page, "tray-clock")).toBe(1);
    await page.clock.runFor(beatTime("slow-erp", 0));
    await expect(caption(page)).toHaveText(
      "The order waits its turn, then goes in.",
    );
    expect(await opacity(page, "tray-clock")).toBe(0);
    await page.clock.runFor(beatTime("slow-erp", 1));
    await expect(caption(page)).toHaveText(CAPTIONS.at(-1) ?? "");
    await page.clock.runFor(stepTime(CAPTIONS.length - 1));
    await expect(caption(page)).toHaveText(script.end);
    expect(await opacity(page, "warehouse-lit")).toBe(1);
    await context.close();
  });

  test("writes no style into the page, even after it has played", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    await page.clock.runFor(stepTime(0) + stepTime(1));
    await breakIt(page, "wrong-shape");
    await page.clock.runFor(beatTime("wrong-shape", 0));
    await expect(page.locator("[style]")).toHaveCount(0);
    await expect(page.locator("script:not([src])")).toHaveCount(0);
    await context.close();
  });

  test("with scripts off, the beats are a plain list, and no control shows", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(PATH);
    const list = page
      .getByRole("list", { name: "The steps" })
      .getByRole("listitem");
    await expect(list).toHaveCount(5);
    await expect(list.first()).toContainText(CAPTIONS[0] ?? "");
    await expect(stage(page).getByRole("button")).toHaveCount(0);
    await context.close();
  });
});

test.describe("the REST APIs link preview", () => {
  // Moved here from tests/link-preview.spec.ts, which now finds each job's
  // picture from the job folders.
  test("its page names its own picture, with words that say what it shows", async ({
    page,
  }) => {
    await page.goto(PATH);
    const tag = (name: string) =>
      page
        .locator(`meta[property="${name}"], meta[name="${name}"]`)
        .evaluateAll((tags) =>
          tags.map((item) => item.getAttribute("content")),
        );
    expect(await tag("og:image")).toEqual([
      "https://jeremiahcarreon.com/link-preview/rest-apis.png",
    ]);
    expect(await tag("og:image:alt")).toEqual([
      "A monitor playing the REST APIs for ERP and order management scene, at the step where the API checks its shape. REST APIs for ERP and order management. Jeremiah Carreon. jeremiahcarreon.com",
    ]);
  });
});

test.describe("the REST APIs scene, on every screen", () => {
  for (const size of [WIDE, PHONE]) {
    test(`at ${String(size.width)} wide, the station at work is whole and no word is cut by the edge, at every beat`, async ({
      browser,
    }) => {
      const { context, page } = await still(browser, size);
      for (const [index, step] of scene.steps.entries()) {
        await dots(page).nth(index).click();
        expect(await stationWhole(page, step.station), step.id).toBe(true);
        expect(await cutWords(page), step.id).toEqual([]);
      }
      await context.close();
    });

    for (const id of Object.keys(TROUBLES) as TroubleId[]) {
      test(`at ${String(size.width)} wide, in Break it, ${TROUBLES[id].toLowerCase()}: the station at work is whole and no word is cut, at every beat`, async ({
        browser,
      }) => {
        const { context, page } = await still(browser, size);
        await breakIt(page, id);
        const trouble = script.troubles.find((one) => one.id === id);
        const from = script.beats.findIndex((one) => one.id === trouble?.from);
        for (let index = 0; index < from; index += 1) {
          await page.clock.runFor(stepTime(index));
        }
        for (const [index, beat] of (trouble?.beats ?? []).entries()) {
          await expect(caption(page)).toHaveText(beat.caption);
          await page.clock.runFor(beatTime(id, index) - HOLD);
          expect(await stationWhole(page, beat.at), beat.caption).toBe(true);
          expect(await cutWords(page), beat.caption).toEqual([]);
          await page.clock.runFor(HOLD);
        }
        await context.close();
      });
    }
  }

  test("words in the scene are at least 14 pixels tall on a phone, at every beat and in Break it", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, PHONE);
    for (let index = 0; index < scene.steps.length; index += 1) {
      await dots(page).nth(index).click();
      for (const word of await wordSizes(page)) {
        expect(
          word.size,
          `${String(index + 1)}: ${word.text}`,
        ).toBeGreaterThanOrEqual(14);
      }
    }
    await breakIt(page, "wrong-shape");
    for (let index = 0; index < 3; index += 1) {
      await page.clock.runFor(beatTime("wrong-shape", index) - HOLD);
      for (const word of await wordSizes(page)) {
        expect(
          word.size,
          `trouble ${String(index + 1)}: ${word.text}`,
        ).toBeGreaterThanOrEqual(14);
      }
      await page.clock.runFor(HOLD);
    }
    await context.close();
  });

  test("the scene is drawn with big, real objects, and moves a little even at rest", async ({
    page,
  }) => {
    await page.goto(PATH);
    const picture = await stage(page).locator("[data-scene]").boundingBox();
    for (const object of Object.values(OBJECTS)) {
      const box = await stage(page)
        .locator(`[data-object="${object}"]`)
        .boundingBox();
      expect(box?.width ?? 0, object).toBeGreaterThan(
        (picture?.width ?? 0) * 0.04,
      );
      expect(box?.height ?? 0, object).toBeGreaterThan(
        (picture?.height ?? 0) * 0.12,
      );
    }
    const moving = await stage(page).evaluate((box) =>
      box
        .getAnimations({ subtree: true })
        .some(
          (one) => one instanceof CSSAnimation && one.playState === "running",
        ),
    );
    expect(moving).toBe(true);
  });
});

test.describe("the REST APIs page, for every visitor", () => {
  test("passes the accessibility rules for WCAG 2.2 AA at rest", async ({
    page,
  }) => {
    await page.goto(PATH);
    const results = await new AxeBuilder({ page }).withTags(AXE).analyze();
    expect(results.violations).toEqual([]);
  });

  test("passes the accessibility rules mid-run, at the end card, and with Break it open", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    await page.clock.runFor(stepTime(0) + stepTime(1));
    let results = await new AxeBuilder({ page }).withTags(AXE).analyze();
    expect(results.violations).toEqual([]);
    for (let index = 2; index < CAPTIONS.length; index += 1) {
      await page.clock.runFor(stepTime(index));
    }
    await expect(caption(page)).toHaveText(script.end);
    await barButton(page, "Break it").click();
    results = await new AxeBuilder({ page }).withTags(AXE).analyze();
    expect(results.violations).toEqual([]);
    await context.close();
  });

  test("with reduced motion, nothing moves, and the controls still work", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Next").click();
    await dots(page).last().click();
    const running = await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter(
            (one) =>
              one.playState === "running" &&
              Number(one.effect?.getComputedTiming().duration) > 0,
          ).length,
    );
    expect(running).toBe(0);
    await expect(caption(page)).toHaveText(CAPTIONS.at(-1) ?? "");
    await context.close();
  });

  test("no part of the page scrolls sideways at 320 pixels", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 640 },
    });
    const page = await context.newPage();
    await page.goto(PATH);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await context.close();
  });
});
