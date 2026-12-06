import { expect, test, type Page } from "@playwright/test";
import { scene } from "../src/jobs/prior-authorization";

// From direction/11: with Code open, the scene has about half the screen,
// and the camera must frame for the width it really has. The rule from
// direction/00 holds in the Code view too: the working station in the
// middle, and nothing that matters cut off. Checked at 1280 wide, on
// every beat of the main run and of every trouble.

const stage = (page: Page) => page.locator("[data-stage]");

/** The scene's box, the panel's, and each working station's. */
const measure = (page: Page) =>
  stage(page).evaluate((root) => {
    const box = (one: Element | null) => {
      const rect = one?.getBoundingClientRect();
      return rect === undefined
        ? undefined
        : { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    return {
      scene: box(root.querySelector("[data-scene]")),
      picture: box(root.querySelector("[data-screen] .picture")),
      panel: box(root.querySelector('[data-panel="code"]')),
      working: [...root.querySelectorAll(".station.working")].map((one) => ({
        name: one.getAttribute("data-station") ?? "",
        box: box(one.querySelector("[data-object]") ?? one),
      })),
    };
  });

const check = async (page: Page, where: string) => {
  const seen = await measure(page);
  const scene = seen.scene;
  const picture = seen.picture;
  const panel = seen.panel;
  if (scene === undefined || picture === undefined || panel === undefined) {
    throw new Error(`${where}: a box is missing.`);
  }
  // The scene takes all the room beside the panel, to the picture's edge.
  expect(scene.x, where).toBeGreaterThanOrEqual(panel.x + panel.width - 2);
  expect(scene.x + scene.width, where).toBeGreaterThanOrEqual(
    picture.x + picture.width - 2,
  );
  expect(scene.width, where).toBeGreaterThan(picture.width * 0.4);
  for (const one of seen.working) {
    const station = one.box;
    if (station === undefined) continue;
    const label = `${where}: ${one.name}`;
    // Whole: nothing of it cut off by the scene's edges.
    expect(station.x, label).toBeGreaterThanOrEqual(scene.x - 1);
    expect(station.x + station.width, label).toBeLessThanOrEqual(
      scene.x + scene.width + 1,
    );
    expect(station.y, label).toBeGreaterThanOrEqual(scene.y - 1);
    expect(station.y + station.height, label).toBeLessThanOrEqual(
      scene.y + scene.height + 1,
    );
  }
  // With one station at work, it is in the middle: its middle within the
  // middle half of the scene. A shot can hold what the station works on
  // beside it, such as the robot's chips, so not dead centre.
  const only = seen.working.length === 1 ? seen.working[0]?.box : undefined;
  if (only !== undefined) {
    const middle = only.x + only.width / 2;
    expect(middle, where).toBeGreaterThan(scene.x + scene.width / 4);
    expect(middle, where).toBeLessThan(scene.x + (scene.width * 3) / 4);
  }
};

test.use({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });

test("with Code open, every beat of the main run is framed for the room the scene has", async ({
  page,
}) => {
  for (const [at, step] of scene.steps.entries()) {
    await page.goto(
      `/job/prior-authorization?step=${String(at + 1)}&view=code`,
    );
    await expect(stage(page)).toHaveAttribute("data-step", step.id);
    await page.waitForTimeout(150);
    await check(page, `step ${String(at + 1)}`);
  }
});

for (const trouble of scene.troubles ?? []) {
  test(`with Code open, every beat of "${trouble.label}" is framed for the room the scene has`, async ({
    page,
  }) => {
    for (const [at] of trouble.beats.entries()) {
      await page.goto(
        `/job/prior-authorization?trouble=${trouble.id}&step=${String(at + 1)}&view=code`,
      );
      await expect(stage(page)).toHaveAttribute("data-beat", String(at));
      await page.waitForTimeout(150);
      await check(page, `${trouble.id} beat ${String(at + 1)}`);
    }
  });
}
