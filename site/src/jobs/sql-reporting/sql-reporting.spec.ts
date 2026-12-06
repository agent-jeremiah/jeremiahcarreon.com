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

// The SQL reporting page plays its scene: a suggested scene from
// direction/02. He has not described this job yet. It is drawn by the
// general renderer, src/kit/KitScene.astro, from its script. With reduced
// motion each move lands at once, and the page's clock stands in for
// time, so a test can step through the run beat by beat.

const PATH = "/job/sql-reporting";
const scene = compileJob(job);
const CAPTIONS = script.beats.map((beat) => beat.caption);
const WIDE = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };
const AXE = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const TROUBLE = "slow-query";
const TROUBLE_LABEL = "A slow query";

const stepTime = (index: number) =>
  durationOf(scene.steps[index]?.frames ?? []) + HOLD;
const beatTime = (index: number) =>
  durationOf(troubleOf(scene, TROUBLE).beats[index]?.frames ?? []) + HOLD;
/** The step the trouble starts from. The run plays the ones before it. */
const FROM = script.beats.findIndex(
  (one) => one.id === script.troubles[0].from,
);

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

async function breakIt(page: Page): Promise<void> {
  await barButton(page, "Break it").click();
  await stage(page)
    .locator("[data-tray]")
    .getByRole("button", { name: TROUBLE_LABEL, exact: true })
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

/** Every word in the scene that shows, as one string. */
async function shownText(page: Page): Promise<string> {
  return stage(page)
    .locator("[data-scene]")
    .evaluate((box) =>
      [...box.querySelectorAll("text")]
        .filter((one) => {
          let seen = 1;
          for (let at: Element | null = one; at !== null; at = at.parentElement)
            seen *= Number(getComputedStyle(at).opacity);
          return seen > 0.3;
        })
        .map((one) => one.textContent.trim())
        .join(" "),
    );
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

test.describe("the SQL reporting page", () => {
  test('shows its scene on the stage, not "Scene coming", with the line that says it is scripted', async ({
    page,
  }) => {
    await page.goto(PATH);
    await expect(stage(page).getByRole("heading", { level: 2 })).toHaveText(
      "SQL reporting",
    );
    await expect(stage(page)).not.toContainText("Scene coming");
    await expect(stage(page)).not.toContainText("being drawn");
    await expect(barButton(page, "Play")).toBeVisible();
    await expect(
      stage(page).getByText(script.notice, { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('[data-stage-job="sql-reporting"] [data-scene]'),
    ).toHaveCount(1);
  });

  test("has no robot on stage, since this job has no AI in it", async ({
    page,
  }) => {
    await page.goto(PATH);
    await expect(stage(page).locator('[data-part="pupils"]')).toHaveCount(0);
    await expect(stage(page).locator('[data-object^="robot"]')).toHaveCount(0);
  });

  test("plays the five beats in turn, then the end card says no report was sent", async ({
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
    // The question shows in its bubble, in words.
    expect(await opacity(page, "question")).toBe(1);
    expect(await shownText(page)).toContain("Which channel");
    await barButton(page, "Next").click();
    await expect(label).toHaveText("Step 2 of 5");
    await expect(caption(page)).toHaveText(CAPTIONS[1] ?? "");
    // The bubble is now the query card, with its SQL.
    expect(await opacity(page, "question")).toBe(0);
    expect(await opacity(page, "query")).toBe(1);
    expect(await shownText(page)).toContain(script.words.sql1);
    await barButton(page, "Back").click();
    await expect(label).toHaveText("Step 1 of 5");
    expect(await opacity(page, "query")).toBe(0);
    // The table is out of the cabinet.
    await dots(page).nth(2).click();
    await expect(caption(page)).toHaveText(CAPTIONS[2] ?? "");
    expect(await opacity(page, "table")).toBe(1);
    // The chart stands on the easel: three bars, named A, B, and C.
    await dots(page).nth(3).click();
    for (const name of ["bar1", "bar2", "bar3"]) {
      expect(await opacity(page, name), name).toBe(1);
    }
    // The page has turned, and the report is gone.
    await dots(page).last().click();
    await expect(barButton(page, "Next")).toBeDisabled();
    expect(await opacity(page, "cal-page")).toBe(0);
    expect(await opacity(page, "job")).toBe(0);
    await context.close();
  });

  test("the chart has no numbers on it, and no word in the scene has one", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    for (let index = 0; index < scene.steps.length; index += 1) {
      await dots(page).nth(index).click();
      expect(await shownText(page), String(index)).not.toMatch(/[0-9]/);
    }
    await dots(page).nth(3).click();
    const chart = await shownText(page);
    for (const name of ["A", "B", "C"]) expect(chart).toContain(name);
    await context.close();
  });

  test("Break it plays a slow query: the lights crawl, a tab goes on a drawer, and the table comes out at once", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page);
    // It plays the beats before the database's, then its own.
    for (let index = 0; index < FROM; index += 1) {
      await expect(caption(page), String(index)).toHaveText(
        CAPTIONS[index] ?? "",
      );
      await page.clock.runFor(stepTime(index));
    }
    const captions = troubleOf(scene, TROUBLE).beats.map((one) => one.caption);
    for (const [index, line] of captions.entries()) {
      await expect(caption(page), String(index)).toHaveText(line);
      await page.clock.runFor(beatTime(index) - HOLD);
      if (index === 0) expect(await opacity(page, "db-red")).toBe(1);
      if (index === 1) {
        expect(await opacity(page, "index-tab")).toBe(1);
        expect(await opacity(page, "db-red")).toBe(0);
        expect(await shownText(page)).toContain(script.words.index);
      }
      await page.clock.runFor(HOLD);
    }
    await expect(caption(page)).toHaveText(
      "A slow report gets an index, and not a bigger server.",
    );
    expect(await opacity(page, "table")).toBe(1);
    await expect(
      stage(page).locator("[data-end-card]").getByRole("button", {
        name: "Play again",
      }),
    ).toBeVisible();
    expect(await tape(page)).toEqual([
      ...script.beats.slice(0, FROM).flatMap((one) => one.tape),
      "Query slow.",
      "Index added.",
      "Query run again. Rows back at once.",
    ]);
    await expect(
      stage(page).getByText(script.notice, { exact: true }),
    ).toBeVisible();
    await context.close();
  });

  test("writes no style into the page, even after it has played", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    await page.clock.runFor(stepTime(0) + stepTime(1));
    await breakIt(page);
    await page.clock.runFor(stepTime(0) + stepTime(1) + beatTime(0));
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

test.describe("the SQL reporting link preview", () => {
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
      "https://jeremiahcarreon.com/link-preview/sql-reporting.png",
    ]);
    expect(await tag("og:image:alt")).toEqual([
      "A monitor playing the SQL reporting scene, at the step where the table becomes a chart. SQL reporting. Jeremiah Carreon. jeremiahcarreon.com",
    ]);
  });
});

test.describe("the SQL reporting scene, on every screen", () => {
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

    test(`at ${String(size.width)} wide, in Break it, a slow query: the station at work is whole and no word is cut, at every beat`, async ({
      browser,
    }) => {
      const { context, page } = await still(browser, size);
      await breakIt(page);
      for (let index = 0; index < FROM; index += 1) {
        await page.clock.runFor(stepTime(index));
      }
      for (const [index, beat] of script.troubles[0].beats.entries()) {
        await expect(caption(page)).toHaveText(beat.caption);
        await page.clock.runFor(beatTime(index) - HOLD);
        expect(await stationWhole(page, beat.at), beat.caption).toBe(true);
        expect(await cutWords(page), beat.caption).toEqual([]);
        await page.clock.runFor(HOLD);
      }
      await context.close();
    });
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
    await breakIt(page);
    for (let index = 0; index < FROM; index += 1) {
      await page.clock.runFor(stepTime(index));
    }
    for (let index = 0; index < 3; index += 1) {
      await page.clock.runFor(beatTime(index) - HOLD);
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

test.describe("the SQL reporting page, for every visitor", () => {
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
