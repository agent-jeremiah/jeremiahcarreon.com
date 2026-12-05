import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { signOff } from "../src/lib/sign-off";

// The sign-off under the home page's label: who packed this build, who
// checked it, and who released it. Each line shows only when its fact is
// known, so these tests work out the facts of this build for themselves
// and hold the page to them.

const repo = "https://github.com/jeremiahcarreon/jeremiahcarreon.com";
const agent = "agent-jeremiah";

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

// Whether this repo's CI made the build, as the build receipt asks it.
const runId = process.env.GITHUB_RUN_ID ?? "";
const run =
  process.env.GITHUB_ACTIONS === "true" &&
  `https://github.com/${process.env.GITHUB_REPOSITORY ?? ""}` === repo
    ? { id: runId, url: `${repo}/actions/runs/${runId}` }
    : undefined;

// Whether the build is the merge of a pull request from the agent, as
// the verify page asks it.
const subject = git("log", "-1", "--format=%s", "HEAD");
const parents = git("log", "-1", "--format=%P", "HEAD").split(" ");
const merged = new RegExp(
  `^Merge pull request #([1-9][0-9]*) from ${agent}/\\S+$`,
).exec(subject);
const merge =
  merged !== null &&
  parents.length === 2 &&
  git("rev-parse", "--is-shallow-repository") === "false" &&
  git("status", "--porcelain") === ""
    ? { number: Number(merged[1]), url: `${repo}/pull/${merged[1]}` }
    : undefined;

const lines = signOff({ agent, owner: "Jeremiah Carreon", run, merge });

const block = (page: Page) =>
  page.getByRole("main").getByRole("group", { name: "Sign-off" });

test.describe("the sign-off on the home page", () => {
  test("has a line for each fact this build has, in order, and no other", async ({
    page,
  }) => {
    await page.goto("/");
    expect(lines.length).toBeGreaterThanOrEqual(1);
    const rows = block(page).locator("dl > div");
    await expect(rows).toHaveCount(lines.length);
    await expect(rows.locator("dt")).toHaveText(lines.map((line) => line.step));
    for (const [at, line] of lines.entries()) {
      const row = rows.nth(at);
      await expect(row.locator("dd")).toContainText(line.who);
      const link = row.getByRole("link");
      await expect(link).toHaveText(line.proof.text);
      await expect(link).toHaveAttribute("href", line.proof.href);
    }
  });

  test("always says an AI coding agent packed it, with a link to the agent's account", async ({
    page,
  }) => {
    await page.goto("/");
    const first = block(page).locator("dl > div").first();
    await expect(first.locator("dt")).toHaveText("Packed by");
    await expect(first.locator("dd")).toContainText("AI coding agent");
    await expect(first.getByRole("link")).toHaveAttribute(
      "href",
      `https://github.com/${agent}`,
    );
  });

  test("names a release only on a build that is the merge of a pull request, and a check only on a build CI made", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(block(page)).toHaveCount(1);
    await expect(block(page).getByText("Released by")).toHaveCount(
      merge === undefined ? 0 : 1,
    );
    await expect(block(page).getByText("Checked by")).toHaveCount(
      run === undefined ? 0 : 1,
    );
  });

  test("comes after the label and before the foot of the page", async ({
    page,
  }) => {
    await page.goto("/");
    const hero = await page.locator(".hero").boundingBox();
    const sign = await block(page).boundingBox();
    const foot = await page.getByRole("contentinfo").boundingBox();
    expect(hero).not.toBeNull();
    expect(sign).not.toBeNull();
    expect(foot).not.toBeNull();
    expect(sign?.y ?? 0).toBeGreaterThanOrEqual(
      (hero?.y ?? 0) + (hero?.height ?? Infinity),
    );
    expect((sign?.y ?? 0) + (sign?.height ?? Infinity)).toBeLessThanOrEqual(
      foot?.y ?? 0,
    );
  });

  test("is on the home page only", async ({ page }) => {
    for (const path of [
      "/resume",
      "/verify",
      "/short",
      "/how-this-was-built",
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("group", { name: "Sign-off" }),
        path,
      ).toHaveCount(0);
    }
  });

  for (const width of [320, 375, 768, 1440]) {
    test(`fits a screen ${String(width)} pixels wide`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      const box = await block(page).boundingBox();
      expect(box).not.toBeNull();
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(
        width,
      );
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });
  }
});
