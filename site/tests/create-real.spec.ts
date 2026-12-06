import { expect, test, type Page } from "@playwright/test";
import { CONFIG } from "../../chat/src/config.ts";
import { MemoryCounter } from "../../chat/src/counter.ts";
import { driverFor } from "../../chat/src/drivers/index.ts";
import { handleChat } from "../../chat/src/handle.ts";
import { recordNowhere } from "../../chat/src/record.ts";
import { RECORDINGS } from "../../chat/src/recordings.ts";
import { handle } from "../../mcp/src/server.ts";
import { CHIPS } from "../src/data/create-chips.ts";

// /create against the real chat Worker, not fixtures. The test answers
// /api/chat with handleChat itself, in this process, on recorded replies.
// The chat reaches the real MCP server as a real client, so each drawing on
// the stage is one the server checked, and each line on the strip is a
// real call. create.spec.ts tests the page in detail, with fixtures.

async function withTheRealChat(page: Page) {
  const config = { ...CONFIG, mode: "recorded" as const };
  const deps = {
    transport: (request: Request) =>
      handle(request, { samples: [], scenes: [] }),
    counter: new MemoryCounter(),
    driver: driverFor(config, { recordings: RECORDINGS }),
    recorder: recordNowhere,
    config,
    clock: () => Date.now(),
    address: "local",
  };
  await page.route("**/api/chat", async (route) => {
    const asked = route.request();
    const body = asked.postData();
    const answer = await handleChat(
      new Request("http://localhost/api/chat", {
        method: asked.method(),
        headers: { "content-type": "application/json" },
        ...(body === null ? {} : { body }),
      }),
      deps,
    );
    await route.fulfill({
      status: answer.status,
      headers: Object.fromEntries(answer.headers),
      body: await answer.text(),
    });
  });
}

test.describe("/create with the real chat Worker", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "wait" });
  });

  for (const chip of CHIPS) {
    test(`${chip.trade}: a chip's talk draws a checked script, changes it, and plans for what can go wrong, one question at a time`, async ({
      page,
    }) => {
      const recording = RECORDINGS.find((one) => one.id === chip.id);
      if (recording === undefined) throw new Error(`No recording ${chip.id}.`);
      await withTheRealChat(page);
      await page.goto("/create");
      await page.getByRole("button", { name: chip.text }).click();

      const stage = page.locator("[data-create-stage]");
      const lines = page.locator("[data-tool-lines] li");
      // The first reply draws: the server checked it, and the stage stands
      // its cast.
      // The first turn starts the chat and the server cold, in this
      // process, while the whole suite runs. Give it room.
      await expect(lines.first()).toContainText("check_scene", {
        timeout: 15_000,
      });
      await expect(lines.first()).toContainText("The script is good.");
      await expect(stage.locator("[data-place]").first()).toBeVisible();

      // Then each recorded reply, until the end: by its suggested chip, or
      // in the failure plan, by its tap.
      for (const turn of recording.turns.slice(1)) {
        const suggested = page
          .locator("[data-suggest]")
          .getByRole("button", { name: turn.visitor });
        const tapped = page
          .getByRole("group", { name: "Answers to tap" })
          .getByRole("button", { name: turn.visitor.replace(/\.$/, "") });
        await suggested.or(tapped).first().click();
        const changes = turn.replies.some((reply) =>
          reply.content.some(
            (block) =>
              block.type === "tool_use" && block.name === "change_scene",
          ),
        );
        if (changes) {
          await expect(lines.last()).toContainText("change_scene");
          await expect(lines.last()).toContainText("The script is good, with");
        }
      }

      // The failure plan, part two of the talk, ends complete, at the
      // server's own count.
      const count = recording.turns
        .flatMap((turn) => turn.replies)
        .flatMap((reply) => reply.content)
        .map((block) => (block.type === "text" ? block.text : ""))
        .map((text) => /There are (\d+) questions/.exec(text)?.[1])
        .find((one) => one !== undefined);
      expect(count).toBeDefined();
      await expect(page.locator("[data-plan]")).toHaveText(
        `Failure plan: ${String(count)} of ${String(count)}`,
      );
      await expect(page.getByRole("log")).toContainText(
        "Your failure plan is complete.",
      );
      await expect(lines.filter({ hasText: "answer_rest" })).toHaveCount(1);

      // Every reply the chat gave asks at most one question. The opening
      // line is the chat's too.
      const said = page.getByRole("log").locator(".msg.from-chat");
      await expect(said).toHaveCount(recording.turns.length + 1);
      await expect(page.getByRole("log")).toHaveAttribute("aria-busy", "false");
      const replies = await said.allTextContents();
      for (const reply of replies) {
        expect((reply.match(/\?/g) ?? []).length, reply).toBeLessThanOrEqual(1);
      }
    });
  }

  // Direction/20, fix A: in recorded mode a typed answer is not read. The
  // chat says so, and the question and its taps stay up.
  test("in recorded mode, a typed answer in the failure plan says the preview can't read it, and the taps stay", async ({
    page,
  }) => {
    const chip = CHIPS[0];
    const recording = RECORDINGS.find((one) => one.id === chip.id);
    if (recording === undefined) throw new Error("No recording.");
    await withTheRealChat(page);
    await page.goto("/create");
    await page.getByRole("button", { name: chip.text }).click();
    for (const turn of recording.turns.slice(1)) {
      await page
        .locator("[data-suggest]")
        .getByRole("button", { name: turn.visitor })
        .click();
    }
    const taps = page.getByRole("group", { name: "Answers to tap" });
    await expect(taps).toBeVisible({ timeout: 15_000 });
    await taps.getByRole("button", { name: "Something else" }).click();
    const box = page.getByRole("textbox", { name: "Your message" });
    await expect(box).toBeFocused();
    await box.fill("Only the office manager may start one.");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("log")).toContainText(
      "This preview can't read a typed answer. Tap one, or use the recommended answer.",
    );
    await expect(taps).toBeVisible();
  });
});
