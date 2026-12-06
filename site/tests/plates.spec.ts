import { expect, test, type Page } from "@playwright/test";
import { DRAWN_FOLDERS, firstStation } from "./folders";

// The name plates under the stations, from the workstation's notes of 6
// December: about two thirds of their first size, the same in every job,
// and prior authorization gets them too, so the jobs match. On a phone
// they stay at 14 pixels or more, the rule for every word in a scene.

const stage = (page: Page) => page.locator("[data-stage]");
const dot = (page: Page, at: number) =>
  page.getByRole("group", { name: "Steps" }).getByRole("button").nth(at);

/**
 * The height of each name that shows, in the drawing's own units, with the
 * camera taken out. A closer shot makes everything bigger on the screen,
 * the plate as much as its station, so the plate is measured in the
 * drawing, where it is the same in every job.
 */
const drawnNames = (page: Page) =>
  stage(page)
    .locator(".name")
    .evaluateAll((all) => {
      const camera = document.querySelector(
        '[data-stage] [data-part="camera"]',
      );
      const back =
        camera instanceof SVGGraphicsElement
          ? camera.getScreenCTM()?.inverse()
          : undefined;
      return all
        .filter((one) => getComputedStyle(one).opacity !== "0")
        .map((one) => {
          if (!(one instanceof SVGGraphicsElement) || back === undefined)
            return { text: "", size: 0 };
          const own = one.getScreenCTM();
          const scale = own === null ? 0 : back.multiply(own).a;
          return {
            text: one.textContent.trim(),
            size: scale * Number.parseFloat(getComputedStyle(one).fontSize),
          };
        });
    });

/** The drawn height of each name that shows, in screen pixels. */
const shownNames = (page: Page) =>
  stage(page)
    .locator(".name")
    .evaluateAll((all) =>
      all
        .filter((one) => getComputedStyle(one).opacity !== "0")
        .map((one) => {
          if (!(one instanceof SVGGraphicsElement))
            return { text: "", size: 0 };
          const scale = one.getScreenCTM()?.a ?? 0;
          return {
            text: one.textContent.trim(),
            size: scale * Number.parseFloat(getComputedStyle(one).fontSize),
          };
        }),
    );

// A close shot of one station, on each job's page: its first step, and
// the station it happens at. Each job drawn from the kit comes from its
// folder. The first plates' words were 33 units tall in the drawing, and
// about 36 pixels on a wide screen in a usual close shot.
const CLOSE = [
  { path: "/job/prior-authorization", step: 0, name: "Front desk" },
  ...DRAWN_FOLDERS.map((job) => ({
    path: `/job/${job.id}`,
    step: 0,
    name: firstStation(job),
  })),
];

for (const { path, step, name } of CLOSE) {
  test(`${path}: in a close shot, the station's plate is about two thirds of its first size`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto(path);
    await dot(page, step).click();
    // Two thirds of 33 is 22, in the drawing, in every job.
    const plate = (await drawnNames(page)).find((one) => one.text === name);
    expect(plate, name).toBeDefined();
    expect(plate?.size ?? 0).toBeGreaterThan(21.5);
    expect(plate?.size ?? 0).toBeLessThan(22.5);
    await context.close();
  });

  test(`${path}: on a phone, the plate stays at 14 pixels or more`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto(path);
    await dot(page, step).click();
    const plate = (await shownNames(page)).find((one) => one.text === name);
    expect(plate?.size ?? 0).toBeGreaterThanOrEqual(14);
    await context.close();
  });
}

test("prior authorization's stations each have a plate with their name from the script", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto("/job/prior-authorization");
  for (const [step, name] of [
    [0, "Front desk"],
    [1, "The EHR"],
    [3, "The agent"],
    [4, "The writing desk"],
  ] as const) {
    await dot(page, step).click();
    const names = (await shownNames(page)).map((one) => one.text);
    expect(names, name).toContain(name);
  }
  await context.close();
});
