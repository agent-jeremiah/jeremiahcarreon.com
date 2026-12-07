import { expect, test, type Page } from "@playwright/test";
import { CONFIG } from "../../chat/src/config.ts";
import { MemoryCounter } from "../../chat/src/counter.ts";
import { driverFor } from "../../chat/src/drivers/index.ts";
import { handleChat } from "../../chat/src/handle.ts";
import { recordNowhere } from "../../chat/src/record.ts";
import { RECORDINGS } from "../../chat/src/recordings.ts";
import { handle } from "../../mcp/src/server.ts";
import { CHIPS } from "../src/data/create-chips.ts";
import { KIT, type KitObject } from "../src/kit/kit.ts";
// The server's copy of the scene code: the site's needs Vite to load.
import { EXAMPLE_SCRIPT, encodeScript } from "../../mcp/src/generated/scene.js";

/**
 * The names a script's cast stands under on the stage. The way out shows
 * the ways it names, not its own label, so it is left out.
 */
const labelsOf = (script: Record<string, unknown>): string[] =>
  (Array.isArray(script.cast) ? (script.cast as unknown[]) : []).flatMap(
    (one) =>
      typeof one === "object" &&
      one !== null &&
      "label" in one &&
      !("object" in one && one.object === "way-out")
        ? [String(one.label)]
        : [],
  );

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

      // Then each recorded reply, by its suggested chip, to "the picture is right".
      for (const turn of recording.turns.slice(1)) {
        await page
          .locator("[data-suggest]")
          .getByRole("button", { name: turn.visitor })
          .click();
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

      // Part two goes by taps, written by code (direction/20, fix A): the
      // recommended answer to the first question, then the rest.
      const progress = page.locator("[data-plan]");
      await expect(progress).toHaveText(/^Your calls: 0 of \d+$/);
      const total = /of (\d+)$/.exec((await progress.textContent()) ?? "")?.[1];
      expect(total).toBeDefined();
      const taps = page.getByRole("group", { name: "Answers to tap" });
      await taps
        .getByRole("button")
        .filter({ has: page.locator("[data-recommended]") })
        .click();
      await expect(progress).toHaveText(`Your calls: 1 of ${String(total)}`);
      await taps
        .getByRole("button", {
          name: "Use the recommended answer for the rest",
        })
        .click();
      await expect(progress).toHaveText(
        `Your calls: ${String(total)} of ${String(total)}`,
      );
      // Direction/24, fix 6: the server's counts, in the closing line.
      await expect(page.getByRole("log")).toContainText(
        new RegExp(
          `Your failure plan is done\\. ${String(total)} calls? made, \\d+ built in\\.`,
        ),
      );
      await expect(lines.filter({ hasText: "answer_rest" })).toHaveCount(1);

      // Direction/20, fix C: one sheet, every trouble once, each planned.
      // The rest opens Your failure plan by itself (direction/20, fix B).
      const sheet = page.getByRole("dialog", { name: "Your failure plan" });
      await expect(sheet).toBeVisible();
      // Every row: each call, and each safe one built in, as many as the
      // chat said it found (direction/21).
      const found = /I found (\d+) things/.exec(
        (await page.getByRole("log").textContent()) ?? "",
      )?.[1];
      expect(found).toBeDefined();
      const rows = sheet.getByRole("listitem");
      await expect(rows).toHaveCount(Number(found));
      await expect(
        sheet.getByRole("region", { name: "Your calls" }).getByRole("listitem"),
      ).toHaveCount(Number(total));
      const troubles = await sheet
        .locator("[data-row-trouble]")
        .allTextContents();
      expect(new Set(troubles).size, troubles.join(", ")).toBe(troubles.length);
      await expect(sheet.getByText("Not planned yet")).toHaveCount(0);
      await expect(sheet.getByRole("button", { name: "Play" })).toHaveCount(
        Number(found),
      );
      await page.keyboard.press("Escape");

      // Every reply the chat gave asks at most one question. The opening
      // line is the chat's too.
      const said = page.getByRole("log").locator(".msg.from-chat");
      // The opening line, a reply to each recorded line, and one to each tap.
      await expect(said).toHaveCount(recording.turns.length + 1 + 2);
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
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("log")).toContainText(
      "This preview can't read a typed answer. Tap one, or use the recommended answer.",
    );
    await expect(taps).toBeVisible();
  });
});

// Direction/27: a link with a script after #scene= opens that drawing. The
// MCP server hands these out after each check, and the evals write one per
// talk. Until now every one opened an empty stage. The chat then goes on
// from the drawing: the next message carries its script.
test.describe("a link with a script in it", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "wait" });
  });

  test("opens that drawing, and the chat goes on from it", async ({ page }) => {
    await withTheRealChat(page);
    const sent: unknown[] = [];
    await page.route("**/api/chat", async (route) => {
      const body = route.request().postData();
      if (body !== null) sent.push(JSON.parse(body));
      await route.fallback();
    });
    await page.goto(`/create#scene=${encodeScript(EXAMPLE_SCRIPT)}`);
    const stage = page.locator("[data-create-stage]");
    await expect(stage.locator("[data-place]").first()).toBeVisible({
      timeout: 15_000,
    });
    for (const label of labelsOf(EXAMPLE_SCRIPT)) {
      await expect(stage.getByText(label).first()).toBeAttached();
    }
    await page.locator("[data-message]").fill("A person signs each reply.");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect.poll(() => sent.length).toBeGreaterThan(0);
    expect(sent[0]).toMatchObject({ script: EXAMPLE_SCRIPT });
  });

  test("a link whose script fails the check draws nothing, and says so", async ({
    page,
  }) => {
    await withTheRealChat(page);
    const bad = {
      ...EXAMPLE_SCRIPT,
      cast: [{ id: "x", object: "no-such-thing", label: "X" }],
    };
    await page.goto(`/create#scene=${encodeScript(bad)}`);
    await expect(page.locator("[data-log]")).toContainText(
      "The drawing in this link can't be played.",
    );
    await expect(page.locator("[data-create-stage] [data-place]")).toHaveCount(
      0,
    );
  });
});

// Direction/24, fix 2: on a phone a trouble opened on the whole cast,
// shrunk to fit, for about a second, and no name could be read. The
// clinic's first call, who hears, goes wrong at its very first step,
// before any step has moved the camera.
test.describe("a trouble on a phone", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "wait" });
  });

  test("phone: from the first frame a trouble plays, no shot shows the whole cast", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const chip = CHIPS[0];
    const recording = RECORDINGS.find((one) => one.id === chip.id);
    if (recording === undefined) throw new Error("No recording.");
    await withTheRealChat(page);
    await page.goto("/create");
    await page.getByRole("button", { name: chip.text }).click();
    const stage = page.locator("[data-create-stage]");
    const turns = recording.turns.slice(1);
    for (const turn of turns.slice(0, -1)) {
      await page
        .locator("[data-suggest]")
        .getByRole("button", { name: turn.visitor })
        .click();
    }
    // From part two on, every frame while a run plays: how many stations
    // are whole on the scene.
    await page.evaluate(() => {
      const whole: number[] = [];
      Object.assign(window, { whole });
      const look = () => {
        const root = document.querySelector("[data-create-stage]");
        const room = root
          ?.querySelector("[data-scene]")
          ?.getBoundingClientRect();
        if (
          root?.classList.contains("playing") === true &&
          room !== undefined
        ) {
          const places = [
            ...root.querySelectorAll("[data-cast='base'] [data-place]"),
          ];
          whole.push(
            places.filter((place) =>
              [...place.querySelectorAll("[data-object]")].every((part) => {
                const box = part.getBoundingClientRect();
                return box.left >= room.left - 2 && box.right <= room.right + 2;
              }),
            ).length,
          );
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page
      .locator("[data-suggest]")
      .getByRole("button", { name: turns.at(-1)?.visitor })
      .click();
    const taps = page.getByRole("group", { name: "Answers to tap" });
    await expect(taps).toBeVisible({ timeout: 30_000 });
    await taps
      .getByRole("button")
      .filter({ has: page.locator("[data-recommended]") })
      .click();
    await expect(stage).toHaveAttribute("data-trouble", /^fp-who-hears-/, {
      timeout: 20_000,
    });
    await expect(stage).not.toHaveAttribute("data-trouble", /.+/, {
      timeout: 20_000,
    });
    const cast = await stage.locator("[data-cast='base'] [data-place]").count();
    const whole = await page.evaluate(
      () => (window as unknown as { whole: number[] }).whole,
    );
    expect(cast).toBe(5);
    expect(whole.length).toBeGreaterThan(10);
    expect(Math.max(...whole)).toBeLessThan(cast);
  });
});

// Direction/20, fix H: "The clinic says it faxes. The stage shows Mail,
// Fax, and Email." And "Referral letter" ran into "Mail". Each talk's first
// sketch is drawn, played to its end, and read on the wide end shot.
test.describe("what the first sketch draws", () => {
  for (const chip of CHIPS) {
    test(`${chip.trade}: no two names overlap, and the way out shows only the ways it said`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const recording = RECORDINGS.find((one) => one.id === chip.id);
      if (recording === undefined) throw new Error(`No recording ${chip.id}.`);
      await withTheRealChat(page);
      await page.goto("/create");
      await page.getByRole("button", { name: chip.text }).click();
      const stage = page.locator("[data-create-stage]");
      await expect(stage).toHaveClass(/ended/, { timeout: 60_000 });
      // Each name plate that shows, as the screen draws it.
      const plates = await stage
        .locator("[data-shots] .nameplate")
        .evaluateAll((all) =>
          all
            .map((one) => {
              const box = one.getBoundingClientRect();
              const shown =
                box.width > 0 &&
                getComputedStyle(one).visibility !== "hidden" &&
                one.closest("[hidden]") === null;
              return {
                name: (one.textContent as string | null)?.trim() ?? "",
                left: box.left,
                right: box.right,
                top: box.top,
                bottom: box.bottom,
                shown,
              };
            })
            .filter((one) => one.shown),
        );
      expect(plates.length).toBeGreaterThan(2);
      for (const [index, one] of plates.entries()) {
        for (const other of plates.slice(index + 1)) {
          const across = one.left < other.right && other.left < one.right;
          const down = one.top < other.bottom && other.top < one.bottom;
          expect(across && down, `${one.name} and ${other.name}`).toBe(false);
        }
      }
      // The way out: only the ways the sketch sends by.
      const sketch = recording.turns[0]?.replies
        .flatMap((reply) => reply.content)
        .find(
          (block) => block.type === "tool_use" && block.name === "check_scene",
        ) as
        { input: { script: { ways?: Record<string, string> } } } | undefined;
      const said = Object.keys(sketch?.input.script.ways ?? {});
      const ways = stage.locator("[data-shots] .way[data-send]");
      if ((await ways.count()) > 0) {
        expect(
          await ways.evaluateAll((all) =>
            all.map((one) => one.getAttribute("data-send")),
          ),
        ).toEqual(["mail", "fax", "email"].filter((one) => said.includes(one)));
      }
    });
  }
});

// A visitor with two systems, such as a calendar and a price sheet, needs
// a second system object. The shared kit has four more beside the records
// cabinet. A link with all five draws each one, and every part its kit
// entry names is drawn once, so the player can find it by its name alone.
const SYSTEMS = ["wall-calendar", "sheet-board", "ledger", "card-index"];
const SHARED_KIT: Readonly<Record<string, KitObject>> = KIT;
const step = (id: string, verb: string, at: string, caption: string) => ({
  id,
  title: caption.replace(/\.$/, ""),
  caption,
  verb,
  at,
});
/** A script with the cabinet and the four new systems. Sample data only. */
const FIVE_SYSTEMS = {
  cast: [
    { id: "desk", object: "front-desk", label: "Desk" },
    { id: "records", object: "cabinet", label: "Records" },
    { id: "dates", object: "wall-calendar", label: "Dates" },
    { id: "prices", object: "sheet-board", label: "Prices" },
    { id: "money", object: "ledger", label: "Money" },
    { id: "contacts", object: "card-index", label: "Contacts" },
    { id: "agent", object: "robot", label: "The agent" },
  ],
  beats: [
    step("ask", "press", "desk", "A customer asks for a booking."),
    step("records", "deliver", "records", "It checks the records."),
    step("dates", "deliver", "dates", "It checks the free dates."),
    step("prices", "deliver", "prices", "It looks up the price."),
    step("money", "deliver", "money", "It notes the deposit."),
    step("contacts", "deliver", "contacts", "It finds the customer."),
  ],
  troubles: [
    {
      id: "dates-slow",
      label: "The calendar is slow",
      from: "dates",
      beats: [{ caption: "No answer.", verb: "wait", at: "dates" }],
    },
  ],
};

test.describe("the shared kit's systems on the stage", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "wait" });
  });

  test("a link with the cabinet and the four new systems draws each one, left to right, with every part its kit names", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await withTheRealChat(page);
    await page.goto(`/create#scene=${encodeScript(FIVE_SYSTEMS)}`);
    const stage = page.locator("[data-create-stage]");
    await expect(stage.locator("[data-place]").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("[data-log]")).not.toContainText(
      "can't be played",
    );
    const lefts: number[] = [];
    for (const object of ["cabinet", ...SYSTEMS]) {
      const place = FIVE_SYSTEMS.cast.find((one) => one.object === object);
      const drawing = stage.locator(
        `[data-cast='base'] [data-place="${place?.id ?? ""}"] [data-object="${object}"]`,
      );
      await expect(drawing, object).toHaveCount(1);
      await expect(drawing, object).toBeVisible();
      const box = await drawing.boundingBox();
      expect(box?.width ?? 0, object).toBeGreaterThan(20);
      expect(box?.height ?? 0, object).toBeGreaterThan(20);
      lefts.push(box?.x ?? 0);
      expect(Object.hasOwn(SHARED_KIT, object), object).toBe(true);
      const kit = SHARED_KIT[object];
      expect(kit.role, object).toBe("system");
      for (const part of Object.keys(kit.parts)) {
        await expect(
          stage.locator(`[data-shots] [data-part="${part}"]`),
          `${object}: ${part}`,
        ).toHaveCount(1);
      }
    }
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
  });
});
