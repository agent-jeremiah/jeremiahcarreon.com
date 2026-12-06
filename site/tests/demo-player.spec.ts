import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// With its script, the prior authorization demo is a player. The owner's
// words, on 5 December 2026: "It's on the first one, and then it says
// play, and then it goes through it." And: "allow them to swipe back and
// forth", or "click on one of the buttons at the top to let them jump
// back". The letter at the end goes out by mail, fax, or email, each with
// its own animation. A fake clock moves time, so no test waits.

const PATH = "/demo/prior-authorization";
const STEP = 3500;
const TITLES = [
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
const status = (page: Page) => page.getByRole("status");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const jump = (page: Page) =>
  page.getByRole("list", { name: "Jump to a step" }).getByRole("button");

/** Which steps show now, by their place in the list. */
async function showing(page: Page): Promise<number[]> {
  const shown = await steps(page).evaluateAll((items) =>
    items.map((item) => getComputedStyle(item).visibility !== "hidden"),
  );
  return shown.flatMap((on, at) => (on ? [at] : []));
}

async function open(page: Page): Promise<void> {
  await page.clock.install();
  await page.goto(PATH);
}

async function playToTheEnd(page: Page): Promise<void> {
  await button(page, "Play").click();
  await page.clock.runFor(STEP * 8);
  await expect(status(page)).toHaveText("The letter is ready.");
}

test.describe("the controls", () => {
  test("it starts on step 1 and waits for Play", async ({ page }) => {
    await open(page);
    await expect(status(page)).toHaveText(
      "Step 1 of 7: Press the button. Press Play to start.",
    );
    await page.clock.runFor(STEP * 5);
    expect(await showing(page)).toEqual([0]);
  });

  test("Play runs the steps one at a time, and stops on the letter", async ({
    page,
  }) => {
    await open(page);
    await button(page, "Play").click();
    await expect(status(page)).toHaveText("Step 1 of 7: Press the button.");
    await page.clock.runFor(STEP + 100);
    await expect(status(page)).toHaveText("Step 2 of 7: Ask the EHR.");
    expect(await showing(page)).toEqual([1]);
    await page.clock.runFor(STEP * 7);
    await expect(status(page)).toHaveText("The letter is ready.");
    expect(await showing(page)).toEqual([6]);
    await page.clock.runFor(STEP * 10);
    expect(await showing(page)).toEqual([6]);
  });

  test("Pause stops it, and Play goes on from the step on screen", async ({
    page,
  }) => {
    await open(page);
    await button(page, "Play").click();
    await page.clock.runFor(STEP + 100);
    await button(page, "Pause").click();
    await page.clock.runFor(STEP * 5);
    expect(await showing(page)).toEqual([1]);
    await button(page, "Play").click();
    await page.clock.runFor(STEP + 100);
    expect(await showing(page)).toEqual([2]);
  });

  test("the step names along the top are buttons, and each jumps to its step", async ({
    page,
  }) => {
    await open(page);
    await expect(jump(page)).toHaveText(TITLES);
    await jump(page).nth(4).click();
    expect(await showing(page)).toEqual([4]);
    await expect(status(page)).toHaveText("Step 5 of 7: Pick the fields.");
    await expect(jump(page).nth(4)).toHaveAttribute("aria-current", "step");
    await jump(page).first().click();
    expect(await showing(page)).toEqual([0]);
  });

  test("a jump pauses the run", async ({ page }) => {
    await open(page);
    await button(page, "Play").click();
    await jump(page).nth(3).click();
    await expect(button(page, "Play")).toBeVisible();
    await page.clock.runFor(STEP * 5);
    expect(await showing(page)).toEqual([3]);
  });

  test("Previous and Next move one step, and stop at the ends", async ({
    page,
  }) => {
    await open(page);
    await button(page, "Next").click();
    await button(page, "Next").click();
    expect(await showing(page)).toEqual([2]);
    await button(page, "Previous").click();
    expect(await showing(page)).toEqual([1]);
    await button(page, "Previous").click();
    await expect(button(page, "Previous")).toBeDisabled();
    await jump(page).nth(6).click();
    await expect(button(page, "Next")).toBeDisabled();
  });

  test("the left and right arrow keys move one step", async ({ page }) => {
    await open(page);
    await jump(page).first().focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    expect(await showing(page)).toEqual([2]);
    await page.keyboard.press("ArrowLeft");
    expect(await showing(page)).toEqual([1]);
  });

  test("the arrow keys leave the note box alone", async ({ page }) => {
    await open(page);
    const note = page.getByLabel("Add a note for the next run");
    await note.fill("abc");
    await note.press("ArrowLeft");
    expect(await showing(page)).toEqual([0]);
  });

  test("a swipe left or right moves one step, and a short drag does nothing", async ({
    page,
  }) => {
    await open(page);
    const box = await steps(page).first().boundingBox();
    if (box === null) throw new Error("The steps have no box.");
    const y = box.y + box.height / 2;
    const drag = async (from: number, to: number) => {
      await page.mouse.move(from, y);
      await page.mouse.down();
      await page.mouse.move(to, y, { steps: 5 });
      await page.mouse.up();
    };
    await drag(box.x + box.width * 0.8, box.x + box.width * 0.2);
    expect(await showing(page)).toEqual([1]);
    await drag(box.x + box.width * 0.2, box.x + box.width * 0.8);
    expect(await showing(page)).toEqual([0]);
    await drag(box.x + box.width * 0.5, box.x + box.width * 0.5 - 10);
    expect(await showing(page)).toEqual([0]);
  });
});

test.describe("the letter and its three ways out", () => {
  test("Mail, Fax, Email, and Retry wait for the letter", async ({ page }) => {
    await open(page);
    for (const name of ["Mail", "Fax", "Email", "Retry"]) {
      await expect(button(page, name)).toBeDisabled();
    }
    await jump(page).nth(6).click();
    for (const name of ["Mail", "Fax", "Email", "Retry"]) {
      await expect(button(page, name)).toBeEnabled();
    }
    await jump(page).nth(5).click();
    await expect(button(page, "Mail")).toBeDisabled();
  });

  for (const [name, done, way] of [
    ["Mail", "Mailed", "mail"],
    ["Fax", "Faxed", "fax"],
    ["Email", "Emailed", "email"],
  ] as const) {
    test(`${name} plays its own animation, and says nothing was sent`, async ({
      page,
    }) => {
      await open(page);
      await playToTheEnd(page);
      await button(page, name).click();
      await expect(status(page)).toHaveText(
        `${done} to Sample Health Plan. This is a demo, so nothing was sent.`,
      );
      const scene = page.locator(`[data-scene="${way}"]`);
      await expect(scene).toBeVisible();
      for (const other of ["mail", "fax", "email"].filter(
        (one) => one !== way,
      )) {
        await expect(page.locator(`[data-scene="${other}"]`)).toBeHidden();
      }
      // It moves, unless the visitor asks for less motion.
      const names = await scene
        .locator("*")
        .evaluateAll((parts) =>
          parts.map((part) => getComputedStyle(part).animationName),
        );
      expect(names.some((one) => one !== "none")).toBe(true);
    });
  }

  test("Retry runs the whole flow again from step 1", async ({ page }) => {
    await open(page);
    await playToTheEnd(page);
    await button(page, "Retry").click();
    await expect(status(page)).toHaveText("Step 1 of 7: Press the button.");
    expect(await showing(page)).toEqual([0]);
    await page.clock.runFor(STEP * 8);
    await expect(status(page)).toHaveText("The letter is ready.");
  });
});

test.describe("a note, and a run again from a named step", () => {
  test("picks up at that step, and sets the named field aside in the letter", async ({
    page,
  }) => {
    await open(page);
    await playToTheEnd(page);
    await page
      .getByLabel("Add a note for the next run")
      .fill("let's not focus on this diagnosis code");
    await page
      .getByLabel("Run again from")
      .selectOption({ label: "Pick the fields" });
    await button(page, "Run again").click();
    await expect(status(page)).toHaveText("Step 5 of 7: Pick the fields.");
    await page.clock.runFor(STEP * 4);
    await expect(status(page)).toHaveText("The letter is ready.");
    const letter = steps(page).nth(6);
    await expect(letter).toContainText(
      "Note: let's not focus on this diagnosis code",
    );
    await expect(letter).toContainText("Set aside, per your note: Diagnosis.");
    await expect(steps(page).nth(4)).toContainText("Set aside, per your note");
  });

  test("the run-again list names every step, in order", async ({ page }) => {
    await open(page);
    await expect(
      page.getByLabel("Run again from").locator("option"),
    ).toHaveText(TITLES);
  });

  test("a note goes in as text, never as markup", async ({ page }) => {
    await open(page);
    const note = '<img src="x" alt="planted">';
    await page.getByLabel("Add a note for the next run").fill(note);
    await page
      .getByLabel("Run again from")
      .selectOption({ label: "A new letter" });
    await button(page, "Run again").click();
    await page.clock.runFor(STEP * 2);
    await expect(steps(page).nth(6)).toContainText(`Note: ${note}`);
    await expect(page.locator('img[alt="planted"]')).toHaveCount(0);
  });

  test("says on screen that no AI model reads the note", async ({ page }) => {
    await open(page);
    await expect(
      page.getByText(
        "No AI model reads your note. A simple rule looks for a field's name in it.",
      ),
    ).toBeVisible();
  });
});

test("with reduced motion, nothing in a step or a send moves", async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(PATH);
  await jump(page).nth(6).click();
  await button(page, "Fax").click();
  const names = await page
    .locator("[data-demo] *")
    .evaluateAll((parts) =>
      parts.map((part) => getComputedStyle(part).animationName),
    );
  expect(names.filter((one) => one !== "none")).toEqual([]);
  await expect(status(page)).toHaveText(
    "Faxed to Sample Health Plan. This is a demo, so nothing was sent.",
  );
  await context.close();
});

test("passes the accessibility rules for WCAG 2.2 AA, on the letter, after a send", async ({
  page,
}) => {
  await open(page);
  await playToTheEnd(page);
  await button(page, "Mail").click();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
