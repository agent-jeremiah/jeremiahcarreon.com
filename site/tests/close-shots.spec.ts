import { expect, test } from "@playwright/test";
import { KIT_SCENES } from "../src/jobs/kit-scenes";
import { KIT, type KitObject } from "../src/kit/kit";

// The height each kit object gives in its contract is what its close shot
// is sized from (src/kit/script.test.ts). This holds that number to the
// drawing: what is drawn is at least nine tenths as tall as it says.

const FLOOR = 600;

for (const id of Object.keys(KIT_SCENES)) {
  test(`/job/${id}: each object is drawn as tall as its contract says`, async ({
    page,
  }) => {
    await page.goto(`/job/${id}`);
    const drawn = await page
      .locator("[data-stage] [data-station] [data-object]")
      .evaluateAll((all) =>
        all.map((one) => {
          if (!(one instanceof SVGGraphicsElement)) return ["", 0] as const;
          const box = one.getBBox();
          return [one.getAttribute("data-object") ?? "", box.y] as const;
        }),
      );
    const checked = drawn.filter(([name]) => Object.hasOwn(KIT, name));
    expect(checked.length).toBeGreaterThan(0);
    for (const [name, top] of checked) {
      const object: KitObject = KIT[name as keyof typeof KIT];
      const said = object.height ?? 0;
      expect(FLOOR - top, name).toBeGreaterThanOrEqual(0.9 * said);
    }
  });
}
