import { expect, test } from "@playwright/test";
import { kitFor } from "../src/kit/script";
import { DRAWN_FOLDERS } from "./folders";

// The height each kit object gives in its contract is what its close shot
// is sized from (src/kit/script.test.ts). This holds that number to the
// drawing: what is drawn is at least nine tenths as tall as it says.

const FLOOR = 600;

// Each job drawn from the kit, from its folder, with its full kit: the
// shared objects and its own.
for (const job of DRAWN_FOLDERS) {
  const id = job.id;
  const KIT = kitFor(job);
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
      const said = KIT[name].height ?? 0;
      expect(FLOOR - top, name).toBeGreaterThanOrEqual(0.9 * said);
    }
  });
}
