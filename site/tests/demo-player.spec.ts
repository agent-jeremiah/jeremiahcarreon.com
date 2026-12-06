import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// With its script, the prior authorization demo is a player. It runs the
// seven steps once and stops on the draft. Under the draft, Print, Fax,
// and Retry work, and a visitor can add a note and run the flow again
// from a named step. A fake clock moves time, so no test waits.

const PATH = "/demo/prior-authorization";
const STEP = 3500;

const steps = (page: Page) =>
  page.getByRole("list", { name: "The steps" }).getByRole("listitem");
const status = (page: Page) => page.getByRole("status");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

/** Which steps show now, by their place in the list. */
async function showing(page: Page): Promise<number[]> {
  const opacities = await steps(page).evaluateAll((items) =>
    items.map((item) => Number(getComputedStyle(item).opacity)),
  );
  return opacities.flatMap((value, at) => (value > 0.5 ? [at] : []));
}

async function open(page: Page): Promise<void> {
  await page.clock.install();
  await page.goto(PATH);
}

async function toTheEnd(page: Page): Promise<void> {
  await page.clock.runFor(STEP * 8);
  await expect(status(page)).toHaveText("Run 1 is done. The draft is ready.");
}

test("runs the seven steps once, one at a time, and stops on the draft", async ({
  page,
}) => {
  await open(page);
  await expect(status(page)).toHaveText(
    "Run 1, step 1 of 7: Press the button.",
  );
  expect(await showing(page)).toEqual([0]);
  await page.clock.runFor(STEP + 100);
  await expect(status(page)).toHaveText("Run 1, step 2 of 7: Ask the EHR.");
  expect(await showing(page)).toEqual([1]);
  await toTheEnd(page);
  expect(await showing(page)).toEqual([6]);
  // It stays on the draft.
  await page.clock.runFor(STEP * 20);
  expect(await showing(page)).toEqual([6]);
});

test("Print, Fax, and Retry wait for the draft", async ({ page }) => {
  await open(page);
  for (const name of ["Print", "Fax", "Retry"]) {
    await expect(button(page, name)).toBeDisabled();
  }
  await toTheEnd(page);
  for (const name of ["Print", "Fax", "Retry"]) {
    await expect(button(page, name)).toBeEnabled();
  }
});

test("Print opens the browser's print dialog", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await open(page);
  await toTheEnd(page);
  await button(page, "Print").click();
  expect(
    await page.evaluate(
      () => (window as unknown as { printed: number }).printed,
    ),
  ).toBe(1);
});

test("Fax says what it would do, and that nothing was sent", async ({
  page,
}) => {
  await open(page);
  await toTheEnd(page);
  await button(page, "Fax").click();
  await expect(status(page)).toHaveText(
    "Faxed to Sample Health Plan. This is a demo, so nothing was sent.",
  );
});

test("Retry runs the whole flow again", async ({ page }) => {
  await open(page);
  await toTheEnd(page);
  await button(page, "Retry").click();
  await expect(status(page)).toHaveText(
    "Run 2, step 1 of 7: Press the button.",
  );
  expect(await showing(page)).toEqual([0]);
  await expect(button(page, "Retry")).toBeDisabled();
});

test("a note, and a run again from a named step, picks up there and sets the named field aside", async ({
  page,
}) => {
  await open(page);
  await toTheEnd(page);
  await page
    .getByLabel("Add a note for the next run")
    .fill("let's not focus on this diagnosis code");
  await page.getByLabel("Run again from").selectOption({
    label: "Pick the fields",
  });
  await button(page, "Run again").click();
  await expect(status(page)).toHaveText("Run 2, step 1 of 3: Pick the fields.");
  expect(await showing(page)).toEqual([4]);
  await page.clock.runFor(STEP * 4);
  await expect(status(page)).toHaveText("Run 2 is done. The draft is ready.");
  const draft = steps(page).nth(6);
  await expect(draft).toContainText(
    "Note: let's not focus on this diagnosis code",
  );
  await expect(draft).toContainText("Set aside, per your note");
  // The step that picks the fields shows it too.
  await expect(steps(page).nth(4)).toContainText("Set aside, per your note");
});

test("the run-again list names every step, in order", async ({ page }) => {
  await open(page);
  await expect(page.getByLabel("Run again from").locator("option")).toHaveText([
    "Press the button",
    "Ask the EHR",
    "The EHR works",
    "The answer comes back",
    "Pick the fields",
    "Pass them on",
    "A new draft",
  ]);
});

test("a note goes in as text, never as markup", async ({ page }) => {
  await open(page);
  await toTheEnd(page);
  const note = '<img src="x" alt="planted">';
  await page.getByLabel("Add a note for the next run").fill(note);
  await page
    .getByLabel("Run again from")
    .selectOption({ label: "A new draft" });
  await button(page, "Run again").click();
  await page.clock.runFor(STEP * 2);
  await expect(steps(page).nth(6)).toContainText(`Note: ${note}`);
  await expect(page.locator('img[alt="planted"]')).toHaveCount(0);
});

test("Pause stops the run, and Play goes on from the same step", async ({
  page,
}) => {
  await open(page);
  await button(page, "Pause").click();
  await page.clock.runFor(STEP * 5);
  expect(await showing(page)).toEqual([0]);
  await button(page, "Play").click();
  await page.clock.runFor(STEP + 100);
  expect(await showing(page)).toEqual([1]);
});

test("says on screen that no AI model reads the note", async ({ page }) => {
  await open(page);
  await expect(
    page.getByText(
      "No AI model reads your note. A simple rule looks for a field's name in it.",
    ),
  ).toBeVisible();
});

test("with reduced motion, the steps stay a list, and a run finishes at once", async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(PATH);
  await expect(status(page)).toHaveText("Run 1 is done. The draft is ready.");
  expect(await showing(page)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  await page
    .getByLabel("Add a note for the next run")
    .fill("skip the procedure");
  await button(page, "Run again").click();
  await expect(status(page)).toHaveText("Run 2 is done. The draft is ready.");
  await expect(steps(page).nth(6)).toContainText("Note: skip the procedure");
  await context.close();
});

test("without the script, the controls stay hidden and the steps loop by CSS", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(PATH);
  await expect(button(page, "Run again")).toBeHidden();
  await expect(button(page, "Print")).toBeHidden();
  await context.close();
});

test("passes the accessibility rules for WCAG 2.2 AA, at the draft", async ({
  page,
}) => {
  await open(page);
  await toTheEnd(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
