import { expect, test } from "@playwright/test";
import { buildItems } from "../src/data/build-items";
import { DRAWN_FOLDERS } from "./folders";

// From direction/12, fix 1: on a job's own page, the title card shows the
// job's name, and under it the job's one line, or "Press play and watch it
// run." when it has none. The site's headline is for the home page only.

const HEADLINE = "I build software that takes the busywork off your team.";

for (const job of DRAWN_FOLDERS) {
  test(`/job/${job.id}: the title card names the job, not the home headline`, async ({
    page,
  }) => {
    const item = buildItems.find((one) => one.id === job.id);
    expect(item, job.id).toBeDefined();
    await page.goto(`/job/${job.id}`);
    const card = page.locator("[data-stage] [data-title-card]");
    await expect(card.getByRole("heading", { level: 1 })).toHaveText(
      item?.title ?? "",
    );
    await expect(card).toContainText(
      item?.text ?? "Press play and watch it run.",
    );
    await expect(card).not.toContainText(HEADLINE);
  });
}

test("the home page keeps the headline on its title card", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.locator("[data-stage] [data-title-card]").getByRole("heading", {
      level: 1,
    }),
  ).toHaveText(HEADLINE);
});
