import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { buildItems } from "../src/data/build-items";
import { CHIPS } from "../src/data/create-chips";
import { SERVER } from "../src/lib/build-your-own";
import { KEY_REFUSAL } from "../src/lib/key-shapes";

// /create: a visitor describes a chore, and the chat draws it on the
// stage. The chat Worker is not here, so each test answers /api/chat
// itself, with streams kept in tests/fixtures/create. A unit test,
// src/lib/create-fixtures.test.ts, holds those streams to the contract.

const FIXTURES = join(import.meta.dirname, "fixtures", "create");
const stream = (name: string) =>
  readFileSync(join(FIXTURES, `${name}.ndjson`), "utf8");
/** The events of a fixture, one per line. */
const eventsOf = (name: string) =>
  stream(name)
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
const scriptOf = (name: string) =>
  eventsOf(name).find((one) => one.type === "script")?.script as {
    cast: { id: string; object: string; label: string }[];
    beats: { caption: string }[];
  };

const OPENING = "What eats your team's time? Tell me about one chore.";
// The PM's decision on note 4, 6 December 2026.
const UNDER_BOX =
  "You are talking to an AI model. This site does not store what you type. The model provider handles it under its own policy.";
// Direction/20, fix F: one line under the box for each mode.
const RECORDED =
  "These replies are recorded. No model is answering. This site does not store what you type.";
// Direction/20, fix E: on a phone the line under the box is one line, so
// each mode says the same things there in fewer words.
const UNDER_BOX_PHONE =
  "An AI model replies. This site stores nothing you type.";
const RECORDED_PHONE =
  "Recorded replies, no model. Nothing you type is stored.";
const OVER_STAGE =
  "A preview with made-up data. Nothing here touches your systems.";
const UNDER_TAPE = "This chat uses the same server your own agent can.";
const BUTTON = "Create your own time saving workflow";

interface Chat {
  /** Every body the page sent with POST, in order. */
  posts: unknown[];
}

/**
 * Answers /api/chat: GET with the mode, and each POST with the next
 * stream in the list. Set before the page loads.
 */
async function answer(
  page: Page,
  replies: string[],
  mode: "recorded" | "live" = "recorded",
): Promise<Chat> {
  const chat: Chat = { posts: [] };
  const queue = [...replies];
  await page.route("**/api/chat", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "cache-control": "no-store" },
        body: JSON.stringify({ mode }),
      });
      return;
    }
    chat.posts.push(request.postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/x-ndjson; charset=utf-8",
      headers: { "cache-control": "no-store" },
      body: stream(queue.shift() ?? "error"),
    });
  });
  return chat;
}

const box = (page: Page) => page.getByRole("textbox", { name: "Your message" });
const log = (page: Page) => page.getByRole("log");
const stage = (page: Page) => page.locator("[data-create-stage]");

/** The x each station stands at, from its place on the stage. */
async function placesOn(page: Page): Promise<Record<string, string>> {
  return page
    .locator("[data-place]")
    .evaluateAll((all) =>
      Object.fromEntries(
        all.map((one) => [
          one.getAttribute("data-place") ?? "",
          one.getAttribute("transform") ?? "",
        ]),
      ),
    );
}

/** Sends a message the way a visitor does: types it and presses Send. */
async function say(page: Page, text: string) {
  await box(page).fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

test.describe("the page at rest", () => {
  test("opens with the chat's one line, the chips, and the notices, word for word", async ({
    page,
  }) => {
    await answer(page, [], "live");
    await page.goto("/create");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(BUTTON);
    await expect(log(page)).toHaveText(OPENING);
    await expect(log(page)).toHaveAttribute("aria-live", "polite");
    const chips = page.locator("[data-chips] button");
    await expect(chips).toHaveText(CHIPS.map((chip) => chip.text));
    await expect(page.getByText(UNDER_BOX, { exact: true })).toBeVisible();
    await expect(page.getByText(OVER_STAGE, { exact: true })).toBeVisible();
    await expect(page.getByText(UNDER_TAPE, { exact: true })).toBeVisible();
    const server = page.locator("[data-server]");
    await expect(server.getByText(SERVER, { exact: true })).toBeVisible();
    await expect(
      server.getByRole("button", { name: "Copy address" }),
    ).toBeVisible();
    // In live mode, no line says the replies are recorded.
    await expect(page.getByText(RECORDED, { exact: true })).toBeHidden();
  });

  test("says the replies are recorded when the chat says it is in recorded mode", async ({
    page,
  }) => {
    await answer(page, [], "recorded");
    await page.goto("/create");
    await expect(page.getByText(RECORDED, { exact: true })).toBeVisible();
    // The two can't both be true, so the live one goes.
    await expect(page.getByText(UNDER_BOX, { exact: true })).toBeHidden();
  });

  test("offers the nine jobs as starting points, each linking to its page", async ({
    page,
  }) => {
    await answer(page, []);
    await page.goto("/create");
    const mine = page.locator("details[data-mine]");
    await expect(mine.locator("summary")).toHaveText(
      "Or start from one of mine",
    );
    await mine.locator("summary").click();
    const links = mine.getByRole("link");
    const jobs = buildItems;
    expect(jobs).toHaveLength(9);
    await expect(links).toHaveText(jobs.map((job) => job.title));
    for (const [at, job] of jobs.entries()) {
      await expect(links.nth(at)).toHaveAttribute("href", `/job/${job.id}`);
    }
  });

  test("the stage shows the dashed folder for your workflow on an empty desk", async ({
    page,
  }) => {
    await answer(page, []);
    await page.goto("/create");
    const folder = stage(page).locator("[data-rest-folder]");
    await expect(folder).toBeVisible();
    await expect(folder).toHaveText("Your workflow here");
    expect(
      await folder.evaluate((element) => {
        const tab = element.querySelector(".tab");
        return tab === null ? "" : getComputedStyle(tab).borderTopStyle;
      }),
    ).toBe("dashed");
    await expect(stage(page).locator("[data-place]")).toHaveCount(0);
  });

  test("the home page and each job page lead here", async ({ page }) => {
    for (const path of ["/", "/job/prior-authorization", "/job/monitoring"]) {
      await page.goto(path);
      const link = page.getByRole("link", { name: BUTTON });
      await expect(link, path).toBeVisible();
      await expect(link, path).toHaveAttribute("href", "/create");
    }
  });
});

test.describe("the layout", () => {
  test("wide: the chat takes the left third, the monitor the right", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, []);
    await page.goto("/create");
    const chat = await page.locator("[data-chat]").boundingBox();
    const monitor = await page.locator("[data-monitor]").boundingBox();
    const main = await page.locator("[data-create]").boundingBox();
    if (chat === null || monitor === null || main === null) {
      throw new Error("The page has no chat or no monitor.");
    }
    expect(chat.x + chat.width).toBeLessThanOrEqual(monitor.x);
    expect(chat.width / main.width).toBeGreaterThan(0.25);
    expect(chat.width / main.width).toBeLessThan(0.4);
    expect(monitor.width / main.width).toBeGreaterThan(0.55);
    // Side by side: their tops are level.
    expect(Math.abs(chat.y - monitor.y)).toBeLessThan(80);
  });

  test("phone: the monitor on top, the chat's latest words right above the box, pinned to the bottom", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page, []);
    await page.goto("/create");
    // Direction/18, fix 3: on a phone the whole talk waits behind "More".
    // The chat's latest words sit in a bubble right above the box.
    await expect(log(page)).not.toBeInViewport();
    const latest = page.locator("[data-latest]");
    await expect(latest).toHaveText(OPENING);
    await expect(latest).toBeInViewport();
    const monitor = await page.locator("[data-monitor]").boundingBox();
    const bubble = await latest.boundingBox();
    const form = await page.locator("[data-box]").boundingBox();
    if (monitor === null || bubble === null || form === null)
      throw new Error("Nothing to measure.");
    expect(monitor.y).toBeLessThan(bubble.y);
    expect(bubble.y + bubble.height).toBeLessThanOrEqual(form.y);
    // The box is at the foot of the screen, with the page at its top.
    const dock = await page.locator("[data-dock]").boundingBox();
    if (dock === null) throw new Error("No box.");
    expect(dock.y + dock.height).toBeLessThanOrEqual(844 + 1);
    expect(dock.y + dock.height).toBeGreaterThan(844 - 4);
    await expect(box(page)).toBeInViewport();
    // And still there, part of the way down.
    await page.mouse.wheel(0, 400);
    await expect(box(page)).toBeInViewport();
    // Nothing runs off the side.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
});

test.describe("a talk", () => {
  test("the first reply draws its script on the stage and plays it", async ({
    page,
  }) => {
    const chat = await answer(page, ["first"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();

    const script = scriptOf("first");
    await expect(log(page)).toContainText(CHIPS[0].text);
    await expect(log(page)).toContainText(
      "Here is a first sketch of your referral letters. Who signs the letter before it goes out?",
    );
    await expect(stage(page).locator("[data-place]")).toHaveCount(
      script.cast.length,
    );
    // Each station is drawn with its label, and is a button to its step.
    for (const member of script.cast) {
      const station = stage(page).locator(`[data-station="${member.id}"]`);
      await expect(station).toHaveCount(1);
      await expect(station).toHaveAttribute(
        "aria-label",
        `${member.label}: go to its step`,
      );
      await expect(
        stage(page).locator(`[data-place="${member.id}"] .nameplate`),
      ).toHaveText(member.label);
    }
    // It plays: the run starts by itself, and goes on to the next step.
    await expect(stage(page)).toHaveClass(/started/);
    await expect(stage(page).locator("[data-step-label]")).toHaveText(
      `Step 2 of ${String(script.beats.length)}`,
      { timeout: 15_000 },
    );
    // The contract's request: the talk so far, and no script yet.
    expect(chat.posts).toEqual([
      { talk: [{ role: "visitor", text: CHIPS[0].text }], script: null },
    ]);
  });

  test("a second script: unchanged stations keep their place, and the new one arrives", async ({
    page,
  }) => {
    const chat = await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    const before = await placesOn(page);
    expect(Object.keys(before)).toEqual(["desk", "records", "agent", "letter"]);

    // The suggested reply is offered as a chip, and sends itself.
    const suggest = page.locator("[data-suggest]").getByRole("button", {
      name: "A doctor signs each letter.",
    });
    await suggest.click();
    const out = stage(page).locator('[data-place="out"]');
    await expect(out).toHaveCount(1);
    // The new one arrives: it is moving as it comes in.
    await page.waitForFunction(
      () =>
        (document.querySelector('[data-place="out"]')?.getAnimations().length ??
          0) > 0,
    );
    const after = await placesOn(page);
    for (const [id, place] of Object.entries(before)) {
      expect(after[id], id).toBe(place);
    }
    expect(after.out).toMatch(/^translate\(1830 0\)$/);
    // The second request carries the talk so far, and the last script.
    expect(chat.posts[1]).toEqual({
      talk: [
        { role: "visitor", text: CHIPS[0].text },
        {
          role: "chat",
          text: "Here is a first sketch of your referral letters. Who signs the letter before it goes out?",
        },
        { role: "visitor", text: "A doctor signs each letter." },
      ],
      script: scriptOf("first"),
    });
    // The new script plays like any job: its trouble is under "Break it".
    await expect(
      stage(page)
        .locator("[data-trouble]")
        .filter({ hasText: "No reason given" }),
    ).toHaveCount(1);
    await expect(stage(page).locator("[data-dot]")).toHaveCount(7);
  });

  test("a script from a job's own kit fetches that kit's drawings and plays", async ({
    page,
  }) => {
    await answer(page, ["warehouse"]);
    const fetched: string[] = [];
    page.on("request", (request) => {
      fetched.push(new URL(request.url()).pathname);
    });
    await page.goto("/create");
    expect(fetched.some((path) => path.startsWith("/create/kit/"))).toBe(false);
    await say(page, "We move data from three systems into one place.");
    const script = scriptOf("warehouse");
    await expect(stage(page).locator("[data-place]")).toHaveCount(
      script.cast.length,
    );
    expect(fetched).toContain("/create/kit/data-warehouse-chat-bot");
    // Each station is drawn once, where it stands. A drawing may lay a copy
    // of its station over the job, as its own job page does.
    for (const member of script.cast) {
      await expect(
        stage(page).locator(
          `[data-place="${member.id}"] [data-station="${member.id}"]`,
        ),
      ).toHaveCount(1);
    }
    await expect(stage(page)).toHaveClass(/started/);
    await expect(stage(page).locator("[data-caption]")).not.toHaveText("");
  });

  test("each tool call prints a line on the tape as it happens, with its note when it ends", async ({
    page,
  }) => {
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    const lines = page.locator("[data-tool-lines] li");
    await expect(lines).toHaveCount(1);
    await expect(lines.nth(0)).toHaveText("check_scene The script is good.");
    await say(page, "A doctor signs each letter.");
    await expect(lines).toHaveCount(2);
    await expect(lines.nth(1)).toHaveText(
      "change_scene The script is good, with 4 changes.",
    );
  });

  test("text shaped like a key is held back, and no request is sent", async ({
    page,
  }) => {
    const chat = await answer(page, ["first"]);
    await page.goto("/create");
    await say(
      page,
      "Our key is sk-live-4f9a8b7c6d5e4f3a2b1c0d, if that helps.",
    );
    await expect(log(page)).toContainText(KEY_REFUSAL);
    await expect(log(page)).not.toContainText("sk-live");
    await expect(box(page)).toHaveValue("");
    await expect(box(page)).toBeEnabled();
    expect(chat.posts).toEqual([]);
  });

  test("the model's words are shown as text, never as markup", async ({
    page,
  }) => {
    await answer(page, ["markup"]);
    await page.goto("/create");
    await say(page, "We type orders twice.");
    await expect(log(page)).toContainText(
      "<b>Bold</b> stays plain. <img src=x alt=gone> stays plain too.",
    );
    await expect(log(page).locator("b, img")).toHaveCount(0);
  });

  test("one reply at a time: the box waits while a turn streams", async ({
    page,
  }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/chat", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: { mode: "recorded" } });
        return;
      }
      await held;
      await route.fulfill({
        status: 200,
        contentType: "application/x-ndjson; charset=utf-8",
        body: stream("markup"),
      });
    });
    await page.goto("/create");
    await say(page, "We type orders twice.");
    await expect(box(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
    await expect(page.locator("[data-chips] button").first()).toBeDisabled();
    release();
    await expect(box(page)).toBeEnabled();
  });

  // Direction/28, small thing 6: say what is happening while a visitor
  // waits. The line is read out politely, and gone once the words come.
  test("while a turn streams, a line by the box says what is happening, and it clears at the end", async ({
    page,
  }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/chat", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: { mode: "recorded" } });
        return;
      }
      await held;
      await route.fulfill({
        status: 200,
        contentType: "application/x-ndjson; charset=utf-8",
        body: stream("first"),
      });
    });
    await page.goto("/create");
    const status = page.locator("[data-waiting]");
    await expect(status).toBeHidden();
    await expect(status).toHaveAttribute("aria-live", "polite");
    await say(page, "We type orders twice.");
    await expect(status).toBeVisible();
    await expect(status).toHaveText("Drawing.");
    release();
    await expect(box(page)).toBeEnabled();
    await expect(status).toBeHidden();
  });

  test("a stop for the day closes the box politely, and offers the starting points and the server", async ({
    page,
  }) => {
    await answer(page, ["day"], "live");
    await page.goto("/create");
    await say(page, "We count stock by hand.");
    await expect(log(page)).toContainText(
      "The chat is closed for today. It opens again tomorrow.",
    );
    await expect(box(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Send" })).toBeHidden();
    const closed = page.locator("[data-closed]");
    await expect(closed).toBeVisible();
    await expect(closed.getByText(SERVER)).toBeVisible();
    await expect(page.locator("details[data-mine]")).toHaveAttribute(
      "open",
      "",
    );
    await expect(
      page.locator("details[data-mine]").getByRole("link").first(),
    ).toBeVisible();
  });

  test("a stop or an error for one turn says why, and lets the visitor try again", async ({
    page,
  }) => {
    const chat = await answer(page, ["busy", "error", "markup"]);
    await page.goto("/create");
    await say(page, "We count stock by hand.");
    await expect(log(page)).toContainText(
      "The chat is busy right now. Try again in a minute.",
    );
    await expect(box(page)).toBeEnabled();
    await say(page, "We count stock by hand.");
    await expect(log(page)).toContainText(
      "Something went wrong on our side. Try again in a minute.",
    );
    await expect(box(page)).toBeEnabled();
    await say(page, "We count stock by hand, every Friday.");
    await expect(log(page)).toContainText("stays plain too.");
    // The busy turn left nothing in the talk. The failed one kept the
    // words the chat had said before it failed.
    expect(chat.posts[1]).toEqual({
      talk: [{ role: "visitor", text: "We count stock by hand." }],
      script: null,
    });
    expect(chat.posts[2]).toEqual({
      talk: [
        { role: "visitor", text: "We count stock by hand." },
        { role: "chat", text: "Let me look." },
        { role: "visitor", text: "We count stock by hand, every Friday." },
      ],
      script: null,
    });
  });

  test("writes no style into the page, and keeps nothing in the browser", async ({
    page,
  }) => {
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page)).toHaveClass(/started/);
    await say(page, "A doctor signs each letter.");
    await expect(stage(page).locator('[data-place="out"]')).toHaveCount(1);
    await page.waitForTimeout(1500);
    await expect(page.locator("[style]")).toHaveCount(0);
    await expect(page.locator("style")).toHaveCount(0);
    const kept = await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
      databases: (await indexedDB.databases()).length,
    }));
    expect(kept).toEqual({ local: 0, session: 0, cookie: "", databases: 0 });
  });
});

// Direction/18, fixes 1 to 3, from the owner's run of slice 1.

/** A box on the page, or a failed test. */
async function boxOf(
  locator: import("@playwright/test").Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.boundingBox();
  if (found === null) throw new Error("Nothing to measure.");
  return found;
}

const scene = (page: Page) => stage(page).locator("[data-scene]");

/** Where each station's drawing is on the screen, by its id. */
async function stationsOn(
  page: Page,
): Promise<Record<string, { left: number; right: number; mid: number }>> {
  return page.locator("[data-cast='base'] [data-place]").evaluateAll((all) =>
    Object.fromEntries(
      all.map((one) => {
        const box = one.getBoundingClientRect();
        return [
          one.getAttribute("data-place") ?? "",
          { left: box.left, right: box.right, mid: box.left + box.width / 2 },
        ];
      }),
    ),
  );
}

/** The height on screen of each name under a station, in pixels. */
async function nameHeights(page: Page): Promise<number[]> {
  return page
    .locator("[data-cast='base'] [data-place] .nameplate .name")
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().height));
}

/**
 * The scene shows every station's drawing and every name whole, and they
 * fill most of the screen's width. A station's group is not measured, as
 * it holds parts that are not drawn.
 */
async function isWide(page: Page): Promise<boolean> {
  const room = await boxOf(scene(page));
  const picture = await boxOf(stage(page).locator(".picture"));
  const all = await stage(page)
    .locator("[data-cast='base'] [data-place] :is([data-object], .name)")
    .evaluateAll((found) =>
      found.map((one) => {
        const box = one.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }),
    );
  if (all.length === 0) return false;
  const left = Math.min(...all.map((one) => one.left));
  const right = Math.max(...all.map((one) => one.right));
  return (
    left >= room.x - 2 &&
    right <= room.x + room.width + 2 &&
    right - left >= picture.width * 0.8
  );
}

/** A station's drawing and its name are whole on the scene. */
async function isShown(page: Page, id: string): Promise<boolean> {
  const room = await boxOf(scene(page));
  const all = await stage(page)
    .locator(
      `[data-cast='base'] [data-place="${id}"] :is([data-object], .name)`,
    )
    .evaluateAll((found) =>
      found.map((one) => {
        const box = one.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }),
    );
  return (
    all.length > 0 &&
    all.every(
      (one) => one.left >= room.x - 2 && one.right <= room.x + room.width + 2,
    )
  );
}

/** A station's drawing has its middle in the middle third of the scene. */
async function isCentred(page: Page, id: string): Promise<boolean> {
  const room = await boxOf(scene(page));
  const all = await stationsOn(page);
  if (!Object.hasOwn(all, id)) return false;
  const one = all[id];
  return (
    one.mid > room.x + room.width / 3 && one.mid < room.x + (room.width * 2) / 3
  );
}

test.describe("a change on the stage, and the wide shot", () => {
  test("wide: the camera goes to the new station, says what changed, holds, then pulls back to the wide shot with Play", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await page
      .locator("[data-suggest]")
      .getByRole("button", { name: "A doctor signs each letter." })
      .click();
    // The fax is new. The chat had said nothing yet when its script came,
    // so the caption names it.
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      "Added: Fax",
    );
    await expect(stage(page).locator("[data-caption]")).toBeVisible();
    // The camera goes to it: it is in the middle, and the first station is
    // off the screen.
    await expect.poll(() => isCentred(page, "out")).toBe(true);
    const close = Date.now();
    const room = await boxOf(scene(page));
    const desk = (await stationsOn(page)).desk;
    expect(desk.right).toBeLessThan(room.x);
    // It holds there two seconds. Then the wide shot, with Play.
    await expect.poll(() => isWide(page), { timeout: 8000 }).toBe(true);
    expect(Date.now() - close).toBeGreaterThan(1500);
    await expect(
      stage(page).getByRole("button", { name: "Play", exact: true }),
    ).toBeVisible();
  });

  // Direction/20, fix B: the caption is the visitor's words, sent by the
  // model with its change, ahead of anything the chat says.
  test("the caption is the line the chat sent with its change, in the visitor's words", async ({
    page,
  }) => {
    await answer(page, ["first", "second-told"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await say(page, "A doctor signs each letter.");
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      "Now the letters go out by fax",
    );
  });

  test("the caption is the chat's own first sentence, when it said one before the script came", async ({
    page,
  }) => {
    await answer(page, ["first", "second-said"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await say(page, "A doctor signs each letter.");
    // "Added." alone says too little, so it takes the next sentence along.
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      "Added. The letters now go out by fax.",
    );
  });

  test("wide: the wide shot after a change fills the screen's width, sits in the middle top to bottom, and every name can be read", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await page
      .locator("[data-suggest]")
      .getByRole("button", { name: "A doctor signs each letter." })
      .click();
    // The first script's end shot is wide too, so first wait for the new
    // script's change to show, then for its own wide shot.
    await expect(stage(page).locator("[data-caption]")).toContainText("Added");
    await expect.poll(() => isWide(page), { timeout: 8000 }).toBe(true);
    // Every name is at least 14 pixels tall, the least any word in a
    // scene may be.
    await expect
      .poll(async () => Math.min(...(await nameHeights(page))))
      .toBeGreaterThanOrEqual(14);
    // The cast sits in the middle, top to bottom.
    const room = await boxOf(scene(page));
    const cast = await stage(page)
      .locator("[data-cast='base']")
      .evaluate((one) => {
        const box = one.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom };
      });
    const middle = (cast.top + cast.bottom) / 2;
    expect(Math.abs(middle - (room.y + room.height / 2))).toBeLessThan(
      room.height * 0.15,
    );
  });

  test("wide: on the end card, the cast fills the width and every name can be read", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, ["first"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page)).toHaveClass(/ended/, { timeout: 60_000 });
    await expect.poll(() => isWide(page), { timeout: 5000 }).toBe(true);
    await expect
      .poll(async () => Math.min(...(await nameHeights(page))))
      .toBeGreaterThanOrEqual(14);
  });

  test("phone: the wide shot opens on the new station, and slides sideways under a finger", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await page
      .locator("[data-suggest]")
      .getByRole("button", { name: "A doctor signs each letter." })
      .click();
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      "Added: Fax",
    );
    // After the hold, the shot shows every name at a size that reads, and
    // it is still on the fax.
    await page.waitForTimeout(4000);
    await expect.poll(() => isShown(page, "out")).toBe(true);
    await expect
      .poll(async () => Math.min(...(await nameHeights(page))))
      .toBeGreaterThanOrEqual(14);
    // A finger slides it. The step stays where it is.
    await scene(page).scrollIntoViewIfNeeded();
    const room = await boxOf(scene(page));
    const before = (await stationsOn(page)).desk;
    const y = room.y + room.height / 2;
    for (let pull = 0; pull < 6; pull += 1) {
      await page.mouse.move(room.x + 60, y);
      await page.mouse.down();
      await page.mouse.move(room.x + 160, y, { steps: 5 });
      await page.mouse.move(room.x + 260, y, { steps: 5 });
      await page.mouse.up();
    }
    const after = (await stationsOn(page)).desk;
    expect(after.mid).toBeGreaterThan(before.mid + 300);
    await expect(stage(page).locator("[data-step-label]")).toHaveText(
      "Step 1 of 7",
    );
    // Slid all the way, the first station is on the screen.
    expect(await isShown(page, "desk")).toBe(true);
  });
});

test.describe("the chat on a phone", () => {
  // Direction/20, fix E: the small print under the box took three lines.
  for (const [mode, words, full] of [
    ["recorded", RECORDED_PHONE, RECORDED],
    ["live", UNDER_BOX_PHONE, UNDER_BOX],
  ] as const) {
    for (const width of [360, 390]) {
      test(`phone, ${mode}, ${String(width)} wide: the line under the box is one line, word for word`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await answer(page, [], mode);
        await page.goto("/create");
        await page.evaluate(() => document.fonts.ready);
        const under = page.getByText(words, { exact: true });
        await expect(under).toBeVisible();
        await expect(page.getByText(full, { exact: true })).toBeHidden();
        const { height, line, cut } = await under.evaluate((one) => ({
          height: one.getBoundingClientRect().height,
          line: Number.parseFloat(getComputedStyle(one).lineHeight),
          cut: one.scrollWidth > one.clientWidth,
        }));
        expect(height).toBeLessThan(line * 1.5);
        expect(cut).toBe(false);
      });
    }
  }

  test("wide: the line under the box is the whole note", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, [], "recorded");
    await page.goto("/create");
    await expect(page.getByText(RECORDED, { exact: true })).toBeVisible();
    await expect(page.getByText(RECORDED_PHONE, { exact: true })).toBeHidden();
  });

  test("the chat's latest reply sits right above the box, at most four lines, and More opens the whole talk", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page, ["long"]);
    await page.goto("/create");
    await say(page, "We fax referral letters by hand.");
    const latest = page.locator("[data-latest]");
    const words = eventsOf("long").find((one) => one.type === "text")
      ?.text as string;
    await expect(latest).toHaveText(words);
    await expect(latest).toBeInViewport();
    // At most four lines.
    const lines = await latest.evaluate((one) => {
      const style = getComputedStyle(one);
      const inner =
        one.clientHeight -
        parseFloat(style.paddingTop) -
        parseFloat(style.paddingBottom);
      return inner / parseFloat(style.lineHeight);
    });
    expect(lines).toBeLessThanOrEqual(4.05);
    expect(lines).toBeGreaterThan(3);
    // Right above the box.
    const bubble = await boxOf(latest);
    const form = await boxOf(page.locator("[data-box]"));
    expect(bubble.y + bubble.height).toBeLessThanOrEqual(form.y);
    expect(form.y - (bubble.y + bubble.height)).toBeLessThan(60);

    // "More" opens the whole talk as a sheet.
    const more = page.getByRole("button", { name: "More", exact: true });
    await more.click();
    await expect(log(page)).toBeInViewport();
    await expect(log(page).locator(".msg")).toHaveText([
      OPENING,
      "We fax referral letters by hand.",
      words,
    ]);
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("button", { name: "Close the talk" }).click();
    await expect(log(page)).not.toBeInViewport();
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute("aria-expanded", "false");
  });

  test("the stage gives up height: its picture, the latest reply, and the box fit on one screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page, ["first"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(page.locator("[data-suggest] button")).toBeVisible();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    // The box and the latest reply are pinned at the foot. Over them is
    // room for the whole picture.
    const shown = await boxOf(stage(page).locator(".picture"));
    const dock = await boxOf(page.locator("[data-dock]"));
    expect(shown.height + dock.height).toBeLessThanOrEqual(844);
    await expect(page.locator("[data-latest]")).toBeInViewport();
  });

  test("the calls to the server stay closed until their button is pressed", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page, ["first"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    const calls = page.locator("[data-tool-lines]");
    await expect(calls).toBeHidden();
    const open = page.getByRole("button", { name: "Show calls to the server" });
    await expect(open).toHaveAttribute("aria-expanded", "false");
    await open.click();
    await expect(calls).toBeVisible();
    await expect(calls.locator("li")).toHaveText([
      "check_scene The script is good.",
    ]);
    await expect(
      page.getByRole("button", { name: "Hide calls to the server" }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  test("wide: the calls show with no button, and the whole talk shows with no bubble", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, ["first"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(page.locator("[data-tool-lines] li")).toHaveCount(1);
    await expect(page.locator("[data-tool-lines]")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Show calls to the server" }),
    ).toBeHidden();
    await expect(page.locator("[data-latest]")).toBeHidden();
    await expect(page.getByRole("button", { name: "More" })).toBeHidden();
    await expect(log(page)).toBeVisible();
  });
});

// Slice 1b: the failure plan, part two of the talk. The contract is
// slice1b-contract.md, "The page". The fixtures plan-start, plan-tap, and
// plan-rest follow the referral talk: the chat asks the first of three
// questions, the visitor taps an answer, and then takes the recommended
// answer for the rest.

const PLAN_TOTAL = 3;
const Q1 = eventsOf("plan-start").find((one) => one.type === "question")
  ?.question as {
  id: string;
  text: string;
  kind: "call" | "safeguard";
  answers: {
    id: string;
    label: string;
    recommended?: boolean;
    reason?: string;
  }[];
};
const Q2 = eventsOf("plan-tap").find((one) => one.type === "question")
  ?.question as typeof Q1;
const RECOMMENDED = Q1.answers.find((one) => one.recommended === true);
const OTHER = Q1.answers.find((one) => one.recommended !== true);
const REST = "Use the recommended answer for the rest";
const progress = (page: Page) => page.locator("[data-plan]");
const taps = (page: Page) =>
  page.getByRole("group", { name: "Answers to tap" });
const sheet = (page: Page) =>
  page.getByRole("dialog", { name: "Your failure plan" });
/** A row of the sheet, by its trouble's name. */
const rowOf = (page: Page, trouble: string) =>
  sheet(page)
    .getByRole("listitem")
    .filter({ has: page.getByText(trouble, { exact: true }) });

/** The referral talk, up to the failure plan's first question. */
async function toFirstQuestion(page: Page, more: string[] = []) {
  const chat = await answer(page, ["first", "plan-start", ...more]);
  await page.goto("/create");
  await page.getByRole("button", { name: CHIPS[0].text }).click();
  await expect(stage(page).locator("[data-place]")).toHaveCount(4);
  await say(page, "Yes, that is the picture.");
  await expect(taps(page)).toBeVisible();
  return chat;
}

test.describe("the failure plan", () => {
  test("the progress line shows from the first plan line on, word for word, and updates, for a screen reader too", async ({
    page,
  }) => {
    await answer(page, ["first", "plan-start", "plan-tap", "plan-rest"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    // Before the plan starts there is no line.
    await expect(progress(page)).toBeHidden();
    await say(page, "Yes, that is the picture.");
    await expect(progress(page)).toHaveText(
      `Your calls: 0 of ${String(PLAN_TOTAL)}`,
    );
    await expect(progress(page)).toBeVisible();
    await expect(progress(page)).toHaveAttribute("aria-live", "polite");
    // Near the box: it sits right over it.
    const line = await boxOf(progress(page));
    const form = await boxOf(page.locator("[data-box]"));
    expect(form.y - (line.y + line.height)).toBeGreaterThanOrEqual(0);
    expect(form.y - (line.y + line.height)).toBeLessThan(40);
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    await expect(progress(page)).toHaveText(
      `Your calls: 1 of ${String(PLAN_TOTAL)}`,
    );
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(progress(page)).toHaveText(
      `Your calls: 3 of ${String(PLAN_TOTAL)}`,
    );
    // Direction/24, fix 6: the counts, from the server.
    await expect(log(page)).toContainText(
      "Your failure plan is done. 3 calls made, 2 built in.",
    );
  });

  test("a question's answers are taps under the reply: the recommended one marked, with its reason, then Something else, then the rest", async ({
    page,
  }) => {
    await toFirstQuestion(page);
    const buttons = taps(page).getByRole("button");
    await expect(buttons).toHaveCount(Q1.answers.length + 2);
    for (const [at, one] of Q1.answers.entries()) {
      const tap = buttons.nth(at);
      await expect(tap).toContainText(one.label);
      if (one.recommended === true) {
        await expect(tap.locator("[data-recommended]")).toHaveText(
          "Recommended",
        );
        await expect(tap.locator("[data-reason]")).toHaveText(one.reason ?? "");
        // The reason is in small words.
        const sizes = await tap.evaluate((button) => {
          const size = (selector: string) =>
            parseFloat(
              getComputedStyle(button.querySelector(selector) ?? button)
                .fontSize,
            );
          return { label: size("[data-label]"), reason: size("[data-reason]") };
        });
        expect(sizes.reason).toBeLessThan(sizes.label);
      } else {
        await expect(tap).not.toContainText("Recommended");
        await expect(tap.locator("[data-reason]")).toHaveCount(0);
      }
    }
    await expect(buttons.nth(Q1.answers.length)).toHaveText("Something else");
    const rest = buttons.nth(Q1.answers.length + 1);
    await expect(rest).toHaveText(REST);
    // The rest is quieter: no border of its own, unlike an answer.
    const borders = await rest.evaluate(
      (button) => getComputedStyle(button).borderTopStyle,
    );
    expect(borders).toBe("none");
    // The taps sit under the chat's reply, and over the box.
    const reply = await boxOf(log(page).locator(".msg.from-chat").last());
    const group = await boxOf(taps(page));
    const form = await boxOf(page.locator("[data-box]"));
    expect(group.y).toBeGreaterThanOrEqual(reply.y + reply.height);
    expect(group.y + group.height).toBeLessThanOrEqual(form.y);
    // A recorded reply that a tap already holds is not offered twice.
    await expect(page.locator("[data-suggest]")).toBeHidden();
  });

  test("a tap sends the talk with its label added, the script, the answers, and the tap", async ({
    page,
  }) => {
    const chat = await toFirstQuestion(page, ["plan-tap", "plan-rest"]);
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    await expect(log(page).locator(".msg.from-visitor").last()).toHaveText(
      OTHER?.label ?? "",
    );
    await expect(taps(page)).toContainText(Q2.answers[0].label);
    const sent = chat.posts[2] as {
      talk: { role: string; text: string }[];
      script: unknown;
    };
    expect(sent.talk.at(-1)).toEqual({ role: "visitor", text: OTHER?.label });
    expect(sent.talk.slice(0, -1)).toEqual([
      { role: "visitor", text: CHIPS[0].text },
      {
        role: "chat",
        text: "Here is a first sketch of your referral letters. Who signs the letter before it goes out?",
      },
      { role: "visitor", text: "Yes, that is the picture." },
      {
        role: "chat",
        text: "I found 5 things that can go wrong with this. 2 have one safe answer, so I built those in. You can watch each one. 3 need your call.\n\nPatient records doesn't answer at all. What should happen?",
      },
    ]);
    // No answers yet, so none are sent. The script is the one part two
    // drew, with its built-in troubles (direction/21).
    expect(sent).toEqual({
      talk: sent.talk,
      script: scriptOf("plan-start"),
      tap: { question: Q1.id, choice: OTHER?.id },
    });

    // The next tap carries the answers from the last answers line, and
    // the script the tap's turn drew.
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    const answers = eventsOf("plan-tap").find(
      (one) => one.type === "answers",
    )?.answers;
    const next = chat.posts[3] as { talk: { role: string; text: string }[] };
    expect(next).toEqual({
      talk: next.talk,
      script: scriptOf("plan-tap"),
      answers,
      tap: { rest: true },
    });
    expect(next.talk.at(-1)).toEqual({
      role: "visitor",
      text: "Use the recommended answer for the rest.",
    });
  });

  test("Something else puts the visitor in the box and sends nothing. Their words go with the answers, and no tap", async ({
    page,
  }) => {
    const chat = await toFirstQuestion(page, ["plan-tap"]);
    await taps(page).getByRole("button", { name: "Something else" }).click();
    await expect(box(page)).toBeFocused();
    await page.waitForTimeout(300);
    expect(chat.posts).toHaveLength(2);
    // The taps stay, in case the visitor changes their mind.
    await expect(
      taps(page).getByRole("button", { name: OTHER?.label }),
    ).toBeVisible();
    await page.keyboard.type("Call the clinic's office first.");
    await page.keyboard.press("Enter");
    await expect.poll(() => chat.posts.length).toBe(3);
    // A typed answer carries the question on show (direction/20, fix A).
    expect(chat.posts[2]).toEqual({
      talk: expect.anything() as unknown,
      script: scriptOf("plan-start"),
      question: Q1.id,
    });
  });

  test("Use the recommended answer for the rest sends { rest: true }", async ({
    page,
  }) => {
    const chat = await toFirstQuestion(page, ["plan-rest"]);
    await taps(page).getByRole("button", { name: REST }).click();
    await expect.poll(() => chat.posts.length).toBe(3);
    const sent = chat.posts[2] as {
      talk: { role: string; text: string }[];
      tap: unknown;
    };
    expect(sent.tap).toEqual({ rest: true });
    expect(sent.talk.at(-1)).toEqual({
      role: "visitor",
      text: "Use the recommended answer for the rest.",
    });
    // The plan is complete, so no taps are left.
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    await expect(taps(page)).toBeHidden();
  });

  test("taps and the box wait while a turn streams, and the used taps are gone after", async ({
    page,
  }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queue = ["first", "plan-start", "plan-tap"];
    await page.route("**/api/chat", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: { mode: "recorded" } });
        return;
      }
      const next = queue.shift() ?? "error";
      if (next === "plan-tap") await held;
      await route.fulfill({
        status: 200,
        contentType: "application/x-ndjson; charset=utf-8",
        body: stream(next),
      });
    });
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await say(page, "Yes, that is the picture.");
    await expect(taps(page)).toBeVisible();
    // Typed, not tapped: the taps stay while the turn streams, and wait.
    await taps(page).getByRole("button", { name: "Something else" }).click();
    await page.keyboard.type("Stop and call me.");
    await page.keyboard.press("Enter");
    const all = taps(page).getByRole("button");
    await expect(all).toHaveCount(Q1.answers.length + 2);
    for (let at = 0; at < Q1.answers.length + 2; at += 1) {
      await expect(all.nth(at)).toBeDisabled();
    }
    await expect(box(page)).toBeDisabled();
    release();
    // A new question came: the old taps are gone, and the new ones work.
    await expect(taps(page)).toContainText(Q2.answers[0].label);
    await expect(taps(page)).not.toContainText(Q1.answers[0].label);
    await expect(all.first()).toBeEnabled();
    await expect(box(page)).toBeEnabled();
  });

  test("a tap's own taps wait while its turn streams, and are gone once it is used", async ({
    page,
  }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queue = ["first", "plan-start", "plan-rest"];
    await page.route("**/api/chat", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: { mode: "recorded" } });
        return;
      }
      const next = queue.shift() ?? "error";
      if (next === "plan-rest") await held;
      await route.fulfill({
        status: 200,
        contentType: "application/x-ndjson; charset=utf-8",
        body: stream(next),
      });
    });
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await say(page, "Yes, that is the picture.");
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(taps(page).getByRole("button", { name: REST })).toBeDisabled();
    await expect(
      taps(page).getByRole("button", { name: RECOMMENDED?.label }),
    ).toBeDisabled();
    await expect(box(page)).toBeDisabled();
    release();
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    await expect(taps(page)).toBeHidden();
    await expect(page.getByRole("button", { name: REST })).toHaveCount(0);
  });

  // Direction/20, fix C: Break it and the plan line open one sheet, "Your
  // failure plan". This test took the place of "each new trouble shows
  // under Break it, and plays", which pressed the trouble's pill in the
  // tray. The tray is gone from /create, so Play in the sheet is pressed.
  test("each new trouble is a row in Your failure plan, Break it opens it, and Play plays the trouble", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await toFirstQuestion(page, ["plan-tap", "plan-rest"]);
    const breakIt = stage(page).locator('.player-bar [data-action="break"]');

    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    await expect(progress(page)).toHaveText("Your calls: 1 of 3");
    await breakIt.click();
    await expect(sheet(page)).toBeVisible();
    await expect(stage(page).locator("[data-tray]")).toBeHidden();
    await rowOf(page, "Patient records doesn't answer")
      .getByRole("button", { name: "Play" })
      .click();
    // Play shuts the sheet, so the stage can be seen.
    await expect(sheet(page)).toBeHidden();
    await expect(stage(page)).toHaveAttribute(
      "data-trouble",
      "fp-read-down-2",
      { timeout: 30_000 },
    );
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      "Patient records does not answer.",
    );

    // The rest: every row has its answer, and the new ones play too.
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    // The rest opens Your failure plan by itself.
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).getByText("Not planned yet")).toHaveCount(0);
    await rowOf(page, "No one signs the letter")
      .getByRole("button", { name: "Play" })
      .click();
    await expect(stage(page)).toHaveAttribute(
      "data-trouble",
      "fp-sign-slow-6",
      { timeout: 60_000 },
    );
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      "No one signs by the end of the day.",
    );
  });

  // Direction/20, fix D: "It could go out twice" ran sixteen seconds of
  // the normal run before anything happened, and the last frame was too
  // close, with two "Play again" buttons.
  // Direction/20, fix B: after an answer the caption said "Changed:
  // Doctor's note" and nothing on the stage moved.
  test("after a tap, the stage plays that trouble with the answer, from a step before, then the wide shot, in 4 to 6 seconds", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await toFirstQuestion(page, ["plan-tap"]);
    // What the stage shows from here on: each step, each trouble, and when.
    await page.evaluate(() => {
      const seen: { at: number; step: string; trouble: string }[] = [];
      Object.assign(window, { seen });
      new MutationObserver((changes) => {
        for (const change of changes) {
          const one = change.target;
          if (!(one instanceof HTMLElement)) continue;
          if (!one.matches("[data-create-stage]")) continue;
          const now = {
            at: performance.now(),
            step: one.dataset.step ?? "",
            trouble: one.dataset.trouble ?? "",
          };
          const last = seen.at(-1);
          if (last?.step !== now.step || last.trouble !== now.trouble) {
            seen.push(now);
          }
        }
      }).observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-step", "data-trouble"],
      });
    });
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    const summary =
      "Patient records does not answer. It stops at once and tells a person.";
    await expect(stage(page).locator("[data-caption]")).toHaveText(summary, {
      timeout: 20_000,
    });
    const done = await page.evaluate(() => performance.now());
    const seen = await page.evaluate(
      () =>
        (
          window as unknown as {
            seen: { at: number; step: string; trouble: string }[];
          }
        ).seen,
    );
    // From the step before it goes wrong, into the trouble, and out.
    expect(seen.map((one) => one.step).filter((one) => one !== "")).toEqual(
      expect.arrayContaining(["start", "find"]),
    );
    const first = seen.findIndex((one) => one.step === "start");
    expect(seen.slice(first).map((one) => one.step)).not.toContain("pick");
    expect(seen.some((one) => one.trouble === "fp-read-down-2")).toBe(true);
    const took = done - (seen[first]?.at ?? done);
    expect(took).toBeGreaterThanOrEqual(4000);
    expect(took).toBeLessThanOrEqual(6000);
    // Then the wide shot: no trouble on, the run not ended, and every
    // station in the picture.
    await expect(stage(page)).not.toHaveAttribute("data-trouble", /.+/);
    await expect(stage(page)).not.toHaveClass(/ended|stopped/);
    await expect(
      stage(page).locator(".player-bar").getByRole("button", { name: "Play" }),
    ).toBeVisible();
    const picture = await boxOf(scene(page));
    await expect
      .poll(async () => {
        const all = await stage(page)
          .locator("[data-place]")
          .evaluateAll((places) =>
            places.map((one) => {
              const box = one.getBoundingClientRect();
              return box.x + box.width / 2;
            }),
          );
        return all.every(
          (middle) => middle > picture.x && middle < picture.x + picture.width,
        );
      })
      .toBe(true);
  });

  test("Use the recommended answer for the rest plays nothing, and opens Your failure plan", async ({
    page,
  }) => {
    await toFirstQuestion(page, ["plan-rest"]);
    await page.evaluate(() => {
      const played: string[] = [];
      Object.assign(window, { played });
      new MutationObserver(() => {
        const one = document.querySelector<HTMLElement>("[data-create-stage]");
        if (one?.dataset.trouble !== undefined)
          played.push(one.dataset.trouble);
      }).observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-trouble"],
      });
    });
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    await expect(sheet(page)).toBeVisible();
    await expect(
      sheet(page).getByRole("heading", { name: "Your failure plan" }),
    ).toBeInViewport();
    await page.waitForTimeout(1500);
    expect(
      await page.evaluate(
        () => (window as unknown as { played: string[] }).played,
      ),
    ).toEqual([]);
  });

  // Direction/21 and 22: a short reel of the built-in ones when part two
  // opens, three at most, about three seconds each, while the first call
  // is on screen.
  test("part two opens with a short reel of the built-in troubles, while the first call is up", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, ["first", "plan-start"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await page.evaluate(() => {
      const seen: { at: number; trouble: string }[] = [];
      Object.assign(window, { seen });
      new MutationObserver(() => {
        const one = document.querySelector<HTMLElement>("[data-create-stage]");
        const trouble = one?.dataset.trouble ?? "";
        if (seen.at(-1)?.trouble !== trouble) {
          seen.push({ at: performance.now(), trouble });
        }
      }).observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-trouble"],
      });
    });
    await say(page, "Yes, that is the picture.");
    // The first call is up while the reel plays.
    await expect(taps(page)).toBeVisible();
    await expect(stage(page)).toHaveAttribute(
      "data-trouble",
      "fp-start-twice-0",
      { timeout: 10_000 },
    );
    await expect(taps(page)).toBeVisible();
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      /^Built in/,
      { timeout: 10_000 },
    );
    const seen = await page.evaluate(
      () =>
        (window as unknown as { seen: { at: number; trouble: string }[] }).seen,
    );
    const start = seen.findIndex((one) => one.trouble === "fp-start-twice-0");
    const end = seen.findIndex((one, at) => at > start && one.trouble === "");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const took = (seen[end]?.at ?? 0) - (seen[start]?.at ?? 0);
    expect(took).toBeGreaterThan(1500);
    expect(took).toBeLessThan(4500);
    // Only built-in troubles play, and no more than three.
    const played = new Set(
      seen.map((one) => one.trouble).filter((one) => one !== ""),
    );
    expect(played.size).toBeLessThanOrEqual(3);
    expect([...played]).toEqual(["fp-start-twice-0"]);
  });

  // Direction/23, fix 4: after the rest the caption said "Changed:
  // Patient records". Nothing changed there.
  test("after the rest, the caption says how many troubles are planned for", async ({
    page,
  }) => {
    await toFirstQuestion(page, ["plan-rest"]);
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      "4 troubles planned for.",
    );
  });

  // Direction/23, fix 5: the stop shot showed half of a neighbour, its tag
  // cut off. Fix 2: on a phone, the cast sat small in a corner.
  for (const [where, width, height] of [
    ["wide", 1440, 900],
    ["phone", 390, 844],
  ] as const) {
    test(`${where}: a trouble's last frame shows each name whole, or not at all, at a size that reads`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await toFirstQuestion(page, ["plan-rest"]);
      await taps(page).getByRole("button", { name: REST }).click();
      await expect(sheet(page)).toBeVisible();
      await rowOf(page, "No one signs the letter")
        .getByRole("button", { name: "Play" })
        .click();
      const plateBoxes = () =>
        stage(page)
          .locator("[data-shots] .nameplate rect.plate")
          .evaluateAll((all) =>
            all.map((one) => {
              const box = one.getBoundingClientRect();
              return { left: box.left, right: box.right, height: box.height };
            }),
          );
      // How tall the names are in the trouble's own close shots.
      await expect(stage(page)).toHaveAttribute("data-beat", "1", {
        timeout: 60_000,
      });
      const during = Math.max(...(await plateBoxes()).map((one) => one.height));
      await expect(stage(page)).toHaveClass(/stopped/, { timeout: 60_000 });
      const picture = await boxOf(scene(page));
      const plates = await plateBoxes();
      // Names that read: on a wide screen, words at least 14 pixels tall,
      // which is a plate of 18.7. On a phone, as tall as in the trouble's
      // own close shots.
      const least = where === "wide" ? (14 * 44) / 33 : during * 0.95;
      let whole = 0;
      for (const plate of plates) {
        const inside =
          plate.left >= picture.x - 1 &&
          plate.right <= picture.x + picture.width + 1;
        const outside =
          plate.right <= picture.x + 1 ||
          plate.left >= picture.x + picture.width - 1;
        expect(inside || outside, JSON.stringify(plate)).toBe(true);
        if (inside) {
          whole += 1;
          expect(plate.height).toBeGreaterThanOrEqual(least);
        }
      }
      expect(whole).toBeGreaterThan(0);
    });
  }

  test("a trouble starts one beat before it goes wrong", async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await toFirstQuestion(page, ["plan-rest"]);
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    // The three calls, and the one built in from the start.
    await expect(stage(page).locator("[data-trouble]")).toHaveCount(4);
    // Every step the stage shows from here on, in order.
    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      new MutationObserver((changes) => {
        for (const change of changes) {
          const one = change.target;
          if (!(one instanceof HTMLElement)) continue;
          if (!one.matches("[data-create-stage]")) continue;
          const step = one.dataset.step ?? "";
          if (seen.at(-1) !== step) seen.push(step);
        }
      }).observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-step"],
      });
    });
    // The rest opens Your failure plan by itself.
    await expect(sheet(page)).toBeVisible();
    // No one signs the letter: it goes wrong at "sign", the sixth step.
    await rowOf(page, "No one signs the letter")
      .getByRole("button", { name: "Play" })
      .click();
    await expect(stage(page)).toHaveAttribute(
      "data-trouble",
      "fp-sign-slow-6",
      { timeout: 30_000 },
    );
    const seen = await page.evaluate(
      () => (window as unknown as { seen: string[] }).seen,
    );
    expect(seen).toEqual(["draft", "sign"]);
  });

  test("a trouble's last frame has everything it touches in view, over the caption bar, and one Play again, in the bar", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await toFirstQuestion(page, ["plan-rest"]);
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    // The three calls, and the one built in from the start.
    await expect(stage(page).locator("[data-trouble]")).toHaveCount(4);
    await expect(sheet(page)).toBeVisible();
    // The tallest name plate on the wide shot, before the trouble plays.
    const wideTallest = Math.max(
      ...(await stage(page)
        .locator("[data-shots] .nameplate rect.plate")
        .evaluateAll((all) =>
          all.map((one) => one.getBoundingClientRect().height),
        )),
    );
    expect(wideTallest).toBeGreaterThan(0);
    await rowOf(page, "No one signs the letter")
      .getByRole("button", { name: "Play" })
      .click();
    // The trouble stops the run.
    await expect(stage(page)).toHaveClass(/stopped/, { timeout: 60_000 });
    // Its beats are at the letter and the agent. Each one's middle is in
    // the picture, and its name plate is whole, over the caption bar.
    const picture = await boxOf(scene(page));
    const bar = await boxOf(stage(page).locator("[data-caption]"));
    for (const id of ["letter", "agent"]) {
      const place = await boxOf(stage(page).locator(`[data-place="${id}"]`));
      const middle = place.x + place.width / 2;
      expect(middle, id).toBeGreaterThan(picture.x);
      expect(middle, id).toBeLessThan(picture.x + picture.width);
      const name = await boxOf(
        stage(page).locator(`[data-place="${id}"] .nameplate`).first(),
      );
      expect(name.x, id).toBeGreaterThanOrEqual(picture.x - 1);
      expect(name.x + name.width, id).toBeLessThanOrEqual(
        picture.x + picture.width + 1,
      );
      expect(name.y, id).toBeGreaterThanOrEqual(picture.y - 1);
      expect(name.y + name.height, id).toBeLessThanOrEqual(
        Math.min(bar.y, picture.y + picture.height) + 1,
      );
    }
    // The names are drawn at the size of this shot, not grown for the
    // end's wide shot: no plate is taller than on the wide shot before.
    const tallest = async () =>
      Math.max(
        ...(await stage(page)
          .locator("[data-shots] .nameplate rect.plate")
          .evaluateAll((all) =>
            all.map((one) => one.getBoundingClientRect().height),
          )),
      );
    expect(await tallest()).toBeLessThanOrEqual(wideTallest + 1);
    const again = stage(page).getByRole("button", { name: "Play again" });
    await expect(again).toHaveCount(1);
    await expect(
      stage(page).locator(".player-bar").getByRole("button", {
        name: "Play again",
      }),
    ).toBeVisible();
  });

  test("the plan line opens Your failure plan, at the top, with its heading in view, grouped by where it happens", async ({
    page,
  }) => {
    await toFirstQuestion(page, ["plan-tap"]);
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    await expect(progress(page)).toHaveText("Your calls: 1 of 3");
    const opener = progress(page).getByRole("button", {
      name: "Your calls: 1 of 3",
    });
    await opener.click();
    await expect(sheet(page)).toBeVisible();
    const heading = sheet(page).getByRole("heading", {
      name: "Your failure plan",
    });
    await expect(heading).toBeInViewport();
    expect(await sheet(page).evaluate((one) => one.scrollTop)).toBe(0);
    // Direction/21: two parts, the calls, and the built-in ones by where
    // they happen.
    await expect(sheet(page).getByRole("heading", { level: 3 })).toHaveText([
      "Your calls",
      "Built in",
    ]);
    await expect(sheet(page).getByRole("heading", { level: 4 })).toHaveText([
      "At the start",
      "Sending",
    ]);
    // A row with an answer: the trouble, the answer chosen, Play, Change.
    const done = rowOf(page, "Patient records doesn't answer");
    await expect(done).toContainText(OTHER?.label ?? "");
    await expect(done.getByRole("button", { name: "Play" })).toBeVisible();
    await expect(done.getByRole("button", { name: "Change" })).toBeVisible();
    await expect(done.getByText("Not planned yet")).toHaveCount(0);
    // A row with no answer yet: "Not planned yet", and its answers to tap.
    const open = rowOf(page, "No one signs the letter");
    await expect(open.getByText("Not planned yet")).toBeVisible();
    await expect(open.getByRole("button", { name: "Play" })).toHaveCount(0);
    await expect(
      open.getByRole("button", { name: /Remind the doctor once/ }),
    ).toBeVisible();
    // Close, or Escape, shuts it, and the focus goes back.
    await sheet(page).getByRole("button", { name: "Close" }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(opener).toBeFocused();
    await opener.click();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
  });

  // Direction/21: a built-in row says the trouble and what happens, and
  // plays. It opens to "Something else", for a visitor who wants to differ.
  test("a built-in row says what happens, plays, and opens to Something else, which asks for the visitor's own words", async ({
    page,
  }) => {
    const chat = await toFirstQuestion(page);
    await progress(page).getByRole("button").click();
    const safe = rowOf(page, "Started twice");
    await expect(safe).toContainText(
      "Do it once. The second start does nothing new.",
    );
    await expect(safe.getByText("Not planned yet")).toHaveCount(0);
    const other = safe.getByRole("button", { name: "Something else" });
    await expect(other).toBeHidden();
    const change = safe.getByRole("button", { name: "Change" });
    await change.click();
    await expect(change).toHaveAttribute("aria-expanded", "true");
    await other.click();
    await expect(sheet(page)).toBeHidden();
    await expect(box(page)).toBeFocused();
    await page.keyboard.type("Let a second start through after a day.");
    await page.keyboard.press("Enter");
    await expect.poll(() => chat.posts.length).toBe(3);
    expect(chat.posts[2]).toMatchObject({ question: "start-twice-0" });
    // Play plays it.
    await progress(page).getByRole("button").click();
    await rowOf(page, "Started twice")
      .getByRole("button", { name: "Play" })
      .click();
    await expect(stage(page)).toHaveAttribute(
      "data-trouble",
      "fp-start-twice-0",
      { timeout: 30_000 },
    );
  });

  test("a tap in the sheet plans any row, in any order: it sends that question's tap, and shuts the sheet", async ({
    page,
  }) => {
    const chat = await toFirstQuestion(page, ["plan-tap"]);
    await progress(page).getByRole("button").click();
    await rowOf(page, "No one signs the letter")
      .getByRole("button", { name: /Remind the doctor once/ })
      .click();
    await expect(sheet(page)).toBeHidden();
    await expect.poll(() => chat.posts.length).toBe(3);
    expect(chat.posts[2]).toMatchObject({
      tap: { question: "sign-slow-6", choice: "remind" },
    });
  });

  test("Change shows a planned row's answers to tap, and a tap sends the new answer", async ({
    page,
  }) => {
    const chat = await toFirstQuestion(page, ["plan-tap", "plan-tap"]);
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    await expect(progress(page)).toHaveText("Your calls: 1 of 3");
    await progress(page).getByRole("button").click();
    const done = rowOf(page, "Patient records doesn't answer");
    const change = done.getByRole("button", { name: "Change" });
    await expect(change).toHaveAttribute("aria-expanded", "false");
    await expect(
      done.getByRole("button", { name: new RegExp(RECOMMENDED?.label ?? "") }),
    ).toBeHidden();
    await change.click();
    await expect(change).toHaveAttribute("aria-expanded", "true");
    await done
      .getByRole("button", { name: new RegExp(RECOMMENDED?.label ?? "") })
      .click();
    await expect.poll(() => chat.posts.length).toBe(4);
    expect(chat.posts[3]).toMatchObject({
      tap: { question: Q1.id, choice: RECOMMENDED?.id },
    });
  });

  for (const [where, width, height] of [
    ["wide", 1440, 900],
    ["phone", 390, 844],
  ] as const) {
    test(`${where}: the page passes the accessibility rules for WCAG 2.2 AA, with Your failure plan open and a row changing`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await toFirstQuestion(page, ["plan-tap"]);
      await taps(page).getByRole("button", { name: OTHER?.label }).click();
      await expect(progress(page)).toHaveText("Your calls: 1 of 3");
      await progress(page).getByRole("button").click();
      await rowOf(page, "Patient records doesn't answer")
        .getByRole("button", { name: "Change" })
        .click();
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test("phone: Your failure plan is a full sheet, and opens at the top", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await toFirstQuestion(page);
    await progress(page).getByRole("button").click();
    await expect(sheet(page)).toBeVisible();
    const box = await boxOf(sheet(page));
    expect(box.x).toBeLessThanOrEqual(0.5);
    expect(box.y).toBeLessThanOrEqual(0.5);
    expect(box.width).toBeGreaterThanOrEqual(389);
    expect(box.height).toBeGreaterThanOrEqual(843);
    await expect(
      sheet(page).getByRole("heading", { name: "Your failure plan" }),
    ).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });

  test("keeps the answers in memory only: nothing in the browser's storage", async ({
    page,
  }) => {
    await toFirstQuestion(page, ["plan-tap", "plan-rest"]);
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    await expect(progress(page)).toHaveText("Your calls: 1 of 3");
    await taps(page).getByRole("button", { name: REST }).click();
    await expect(progress(page)).toHaveText("Your calls: 3 of 3");
    const kept = await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
      databases: (await indexedDB.databases()).length,
    }));
    expect(kept).toEqual({ local: 0, session: 0, cookie: "", databases: 0 });
    await expect(page.locator("[style]")).toHaveCount(0);
  });

  test("Start over in the failure plan clears the answers, the taps, and the progress line", async ({
    page,
  }) => {
    const chat = await toFirstQuestion(page, ["plan-tap", "first"]);
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    await expect(progress(page)).toHaveText("Your calls: 1 of 3");
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(taps(page)).toBeHidden();
    await expect(progress(page)).toBeHidden();
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect.poll(() => chat.posts.length).toBe(4);
    // A new talk carries no answers from the old one.
    expect(chat.posts[3]).toEqual({
      talk: [{ role: "visitor", text: CHIPS[0].text }],
      script: null,
    });
  });

  // Direction/20, fix E: the bubble held the opening and the count, cut
  // off at "More", and the visitor saw answers with no question.
  test("phone: in part two the bubble shows the question and nothing else", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await toFirstQuestion(page, ["plan-tap"]);
    const bubble = page.locator("[data-latest]");
    await expect(bubble).toHaveText(Q1.text);
    // The count is in the line under it.
    await expect(progress(page)).toHaveText(
      `Your calls: 0 of ${String(PLAN_TOTAL)}`,
    );
    // The talk keeps the chat's whole reply.
    await expect(log(page)).toContainText(
      `${String(PLAN_TOTAL)} need your call.`,
    );
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    // The answer plays first, with its caption in the bubble (direction/23,
    // fix 1). Then the bubble holds the next question and nothing else.
    await expect(bubble).toHaveText(Q2.text, { timeout: 20_000 });
    await expect(log(page)).toContainText(`Got it. ${Q2.text}`);
  });

  // Direction/23, fix 1: on a phone the stage was a sliver in part two,
  // so a trouble played where nobody could see it.
  test("phone: during a talk the site's header and the title go, and Start over stays at the top", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await toFirstQuestion(page);
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(
      page.getByRole("heading", { level: 1, name: /Create your own/ }),
    ).toBeHidden();
    const over = page.getByRole("button", { name: "Start over" });
    await expect(over).toBeInViewport();
    expect((await boxOf(over)).y).toBeLessThan(80);
    // At rest, before a talk, both are there.
    await over.click();
    await expect(page.getByRole("banner")).toBeVisible();
  });

  test("phone: after a tap the stage shows at least 200 pixels while the trouble plays, the answers fold away, and the bubble says the caption", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await toFirstQuestion(page, ["plan-tap"]);
    await taps(page).getByRole("button", { name: OTHER?.label }).click();
    await expect(stage(page)).toHaveAttribute(
      "data-trouble",
      "fp-read-down-2",
      { timeout: 20_000 },
    );
    // The picture in view: from its top, or the screen's, to the dock.
    const picture = await boxOf(scene(page));
    const dock = await boxOf(page.locator("[data-dock]"));
    const shown =
      Math.min(picture.y + picture.height, dock.y) - Math.max(picture.y, 0);
    expect(shown).toBeGreaterThanOrEqual(200);
    await expect(taps(page)).toBeHidden();
    const bubble = page.locator("[data-latest]");
    await expect(bubble).toHaveText(
      (await stage(page).locator("[data-caption]").textContent()) ?? "",
    );
    // When it ends, the next question comes up, with its answers.
    await expect(stage(page)).not.toHaveAttribute("data-trouble", /.+/, {
      timeout: 15_000,
    });
    await expect(taps(page)).toBeVisible();
    await expect(
      taps(page).getByRole("button", { name: Q2.answers[0]?.label }),
    ).toBeVisible();
    await expect(bubble).toHaveText(Q2.text);
  });

  // Direction/24, fix 1: on a phone the reel played behind the first
  // call's answers, with 0 pixels of the stage in view. Now it plays
  // first, with the answers folded away and a Skip button.
  test("phone: part two's reel plays first, in view, with the answers folded away, and Skip ends it and brings up the first call", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page, ["first", "plan-start"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await say(page, "Yes, that is the picture.");
    await expect(stage(page)).toHaveAttribute(
      "data-trouble",
      "fp-start-twice-0",
      { timeout: 10_000 },
    );
    // The picture in view: from its top, or the screen's, to the dock.
    const picture = await boxOf(scene(page));
    const dock = await boxOf(page.locator("[data-dock]"));
    const shown =
      Math.min(picture.y + picture.height, dock.y) - Math.max(picture.y, 0);
    expect(shown).toBeGreaterThanOrEqual(200);
    await expect(taps(page)).toBeHidden();
    const skip = page.getByRole("button", { name: "Skip", exact: true });
    await expect(skip).toBeInViewport();
    await skip.click();
    // It ends at once: no trouble on, and none starts after.
    await expect(stage(page)).not.toHaveAttribute("data-trouble", /.+/, {
      timeout: 1000,
    });
    await expect(skip).toBeHidden();
    await expect(taps(page)).toBeVisible();
    await expect(
      taps(page).getByRole("button", { name: RECOMMENDED?.label }),
    ).toBeVisible();
    await expect(page.locator("[data-latest]")).toHaveText(Q1.text);
    await page.waitForTimeout(1500);
    await expect(stage(page)).not.toHaveAttribute("data-trouble", /.+/);
  });

  test("phone: with no Skip, the reel ends by itself, and then the first call comes up with its answers", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page, ["first", "plan-start"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await say(page, "Yes, that is the picture.");
    await expect(stage(page)).toHaveAttribute(
      "data-trouble",
      "fp-start-twice-0",
      { timeout: 10_000 },
    );
    await expect(taps(page)).toBeHidden();
    await expect(stage(page).locator("[data-caption]")).toHaveText(
      /^Built in: 2 with one safe answer/,
      { timeout: 15_000 },
    );
    await expect(taps(page)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Skip", exact: true }),
    ).toBeHidden();
    await expect(page.locator("[data-latest]")).toHaveText(Q1.text);
  });

  // Direction/24, fix 6: the closing line says the counts, and gives the
  // visitor the door to the plan.
  for (const [where, width, height] of [
    ["wide", 1440, 900],
    ["phone", 390, 844],
  ] as const) {
    test(`${where}: at N of N, "Open your failure plan" sits under the closing line and opens the plan`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await toFirstQuestion(page, ["plan-rest"]);
      const door = page.getByRole("button", { name: "Open your failure plan" });
      await expect(door).toBeHidden();
      await taps(page).getByRole("button", { name: REST }).click();
      await expect(progress(page)).toHaveText("Your calls: 3 of 3");
      // The rest opens the plan by itself. Once it is shut, the door is there.
      await expect(sheet(page)).toBeVisible();
      await sheet(page).getByRole("button", { name: "Close" }).click();
      await expect(sheet(page)).toBeHidden();
      const closing = "Your failure plan is done. 3 calls made, 2 built in.";
      const said =
        where === "phone"
          ? page.locator("[data-latest]")
          : log(page).locator(".msg").last();
      await expect(said).toHaveText(closing);
      await expect(door).toBeInViewport();
      const line = await boxOf(said);
      const button = await boxOf(door);
      expect(button.y).toBeGreaterThanOrEqual(line.y + line.height - 1);
      await door.click();
      await expect(sheet(page)).toBeVisible();
      await expect(
        sheet(page).getByRole("heading", { name: "Your failure plan" }),
      ).toBeInViewport();
      // Start over takes it away.
      await sheet(page).getByRole("button", { name: "Close" }).click();
      await page.getByRole("button", { name: "Start over" }).click();
      await expect(door).toBeHidden();
    });
  }

  // Direction/23, fix 3: no Play, Back, Next, or Break it in any phone frame.
  test("phone: Play is whole on the screen at a question, above the dock", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await toFirstQuestion(page);
    const play = stage(page)
      .locator(".player-bar")
      .getByRole("button", { name: /^Play/ });
    await expect(play).toBeInViewport({ ratio: 1 });
    const dock = await boxOf(page.locator("[data-dock]"));
    const button = await boxOf(play);
    expect(button.y + button.height).toBeLessThanOrEqual(dock.y);
  });

  test("phone: the stage's note is one line", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await toFirstQuestion(page);
    const note = stage(page).getByText("A preview with made-up data.", {
      exact: true,
    });
    await expect(note).toBeVisible();
    const { height, line } = await note.evaluate((one) => ({
      height: one.getBoundingClientRect().height,
      line: Number.parseFloat(getComputedStyle(one).lineHeight),
    }));
    expect(height).toBeLessThan(line * 1.5);
  });

  test("phone: the taps sit between the chat's latest words and the box", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await toFirstQuestion(page);
    const latest = await boxOf(page.locator("[data-latest]"));
    const group = await boxOf(taps(page));
    const form = await boxOf(page.locator("[data-box]"));
    expect(group.y).toBeGreaterThanOrEqual(latest.y + latest.height);
    expect(group.y + group.height).toBeLessThanOrEqual(form.y);
    await expect(taps(page)).toBeInViewport();
    await expect(progress(page)).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
});

// Direction/18, fixes 5 to 7, and a run started during a change's hold.

test.describe("a talk under way", () => {
  test("the example chips go once a talk has started, and Start over takes their place", async ({
    page,
  }) => {
    const chat = await answer(page, ["first", "second", "markup"]);
    await page.goto("/create");
    const chips = page.locator("[data-chips]");
    const slot = async (one: import("@playwright/test").Locator) => {
      const box = await boxOf(one);
      const dock = await boxOf(page.locator("[data-dock]"));
      return box.y - (dock.y + dock.height);
    };
    // Measured once the page has settled: its fonts, and the line that
    // says the replies are recorded.
    await expect(page.getByText(RECORDED, { exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const before = await slot(chips);
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(chips).toBeHidden();
    const over = page.getByRole("button", { name: "Start over" });
    await expect(over).toBeVisible();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    // Where the chips were: right under the box. The talk grows to fill
    // the column once the chips go, so the box itself moves down.
    expect(Math.abs((await slot(over)) - before)).toBeLessThan(4);
    await say(page, "A doctor signs each letter.");
    await expect(stage(page).locator('[data-place="out"]')).toHaveCount(1);

    // Start over: the talk, the stage, and the tape are as the page
    // opened, and the next message starts a new talk.
    await over.click();
    await expect(log(page)).toHaveText(OPENING);
    await expect(page.locator("[data-latest]")).toHaveText(OPENING);
    await expect(chips).toBeVisible();
    await expect(over).toBeHidden();
    await expect(stage(page).locator("[data-place]")).toHaveCount(0);
    await expect(stage(page).locator("[data-rest-folder]")).toBeVisible();
    await expect(page.locator("[data-tool-lines] li")).toHaveCount(0);
    await expect(page.locator("[data-suggest]")).toBeHidden();
    await say(page, "We type orders twice.");
    await expect(log(page)).toContainText("stays plain too.");
    expect(chat.posts[2]).toEqual({
      talk: [{ role: "visitor", text: "We type orders twice." }],
      script: null,
    });
  });

  test("Start over waits while a turn streams", async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/chat", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: { mode: "recorded" } });
        return;
      }
      await held;
      await route.fulfill({
        status: 200,
        contentType: "application/x-ndjson; charset=utf-8",
        body: stream("markup"),
      });
    });
    await page.goto("/create");
    await say(page, "We type orders twice.");
    await expect(
      page.getByRole("button", { name: "Start over" }),
    ).toBeDisabled();
    release();
    await expect(
      page.getByRole("button", { name: "Start over" }),
    ).toBeEnabled();
  });

  test("a turn that fails before the chat says anything leaves no talk, so the chips come back", async ({
    page,
  }) => {
    await answer(page, ["busy"]);
    await page.goto("/create");
    await say(page, "We count stock by hand.");
    await expect(log(page)).toContainText("The chat is busy right now.");
    await expect(page.locator("[data-chips]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start over" })).toBeHidden();
  });

  // Direction/32: the small reel shot came from the window changing size.
  // The page had fallen back to about 800 wide, a phone's layout, and was
  // then set to 1440. The stage kept the phone's shot. When the window
  // changes size, the stage fits the cast again.
  test("drawn at 800 wide, then widened to 1440, the wide shot fills the stage, with its names grown", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 800, height: 900 });
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await say(page, "A doctor signs each letter.");
    await expect(stage(page).locator('[data-place="out"]')).toHaveCount(1);
    // The change holds, then the wide shot comes back.
    await page.waitForTimeout(3_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => isWide(page), { timeout: 5_000 }).toBe(true);
    await expect
      .poll(() =>
        stage(page)
          .locator("[data-cast] .nameplate")
          .evaluateAll((all) =>
            all.every((one) => getComputedStyle(one).transform !== "none"),
          ),
      )
      .toBe(true);
  });

  // Direction/32: after about ten seconds with no news, the line by the box
  // says it is still working.
  test("a turn with no news for ten seconds says it is still working", async ({
    page,
  }) => {
    await page.clock.install();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/chat", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: { mode: "recorded" } });
        return;
      }
      await held;
      await route.fulfill({
        status: 200,
        contentType: "application/x-ndjson; charset=utf-8",
        body: stream("first"),
      });
    });
    await page.goto("/create");
    await say(page, "We type orders twice.");
    const waiting = page.locator("[data-waiting]");
    await expect(waiting).toHaveText("Drawing.");
    await page.clock.fastForward(11_000);
    await expect(waiting).toHaveText("Still working on it.");
    release();
    await expect(waiting).toBeHidden();
  });

  test("wide: the chat column is as tall as the monitor, at rest and during a talk", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    const column = async () => {
      const top = await boxOf(page.locator("[data-chat]"));
      const extra = await boxOf(page.locator("[data-extra]"));
      const monitor = await boxOf(page.locator("[data-monitor]"));
      return {
        top: top.y - monitor.y,
        bottom: extra.y + extra.height - (monitor.y + monitor.height),
        talk: top.height / monitor.height,
      };
    };
    const rest = await column();
    expect(Math.abs(rest.top)).toBeLessThan(4);
    expect(Math.abs(rest.bottom)).toBeLessThan(4);
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await say(page, "A doctor signs each letter.");
    await expect(stage(page).locator('[data-place="out"]')).toHaveCount(1);
    const during = await column();
    expect(Math.abs(during.top)).toBeLessThan(4);
    expect(Math.abs(during.bottom)).toBeLessThan(4);
    // The talk takes most of it, and scrolls inside it.
    expect(during.talk).toBeGreaterThan(0.5);
    const scrolls = await log(page).evaluate(
      (one) => one.scrollHeight > one.clientHeight,
    );
    const fits = await log(page).evaluate(
      (one) => one.scrollTop + one.clientHeight >= one.scrollHeight - 2,
    );
    expect(scrolls ? fits : true).toBe(true);
  });

  test("wide: the talk never runs over the box, and its last line stays in view as the room under it grows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await answer(page, ["long", "first"]);
    await page.goto("/create");
    await say(page, "We fax referral letters by hand.");
    await expect(log(page)).toContainText("Who signs the letter");
    await say(page, CHIPS[0].text);
    // The reply offers a reply chip, so the room under the talk grows.
    await expect(page.locator("[data-suggest] button")).toBeVisible();
    const talk = await boxOf(log(page));
    const dock = await boxOf(page.locator("[data-dock]"));
    expect(talk.y + talk.height).toBeLessThanOrEqual(dock.y);
    expect(talk.height).toBeGreaterThanOrEqual(160);
    // The last line is in view, at the foot of the talk.
    await expect
      .poll(() =>
        log(page).evaluate(
          (one) => one.scrollTop + one.clientHeight >= one.scrollHeight - 2,
        ),
      )
      .toBe(true);
  });

  test("the strip of calls has its heading, and the look of the paper tape", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await say(page, "A doctor signs each letter.");
    const calls = page.getByRole("list", { name: "Calls to the server" });
    await expect(
      page.getByRole("heading", { name: "Calls to the server" }),
    ).toBeVisible();
    await expect(calls.locator("li")).toHaveCount(2);
    // The paper tape: white paper, a torn edge at its foot, and the line
    // just printed lit.
    const paper = await calls.evaluate((one) => ({
      paper: getComputedStyle(one).backgroundColor,
      edge: getComputedStyle(one, "::after").backgroundImage,
      newest: getComputedStyle(one.lastElementChild ?? one).backgroundColor,
      older: getComputedStyle(one.firstElementChild ?? one).backgroundColor,
    }));
    const tape = await stage(page)
      .locator("[data-tape] ol")
      .evaluate((one) => ({
        paper: getComputedStyle(one).backgroundColor,
        edge: getComputedStyle(one, "::after").backgroundImage,
      }));
    expect(paper.paper).toBe(tape.paper);
    expect(paper.edge).toBe(tape.edge);
    expect(paper.edge).toContain("linear-gradient");
    expect(paper.newest).toBe("rgb(255, 244, 207)");
    expect(paper.older).not.toBe(paper.newest);
  });

  test("a trouble from Break it during a change's hold is not cut off by the wide shot", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await answer(page, ["first", "second"]);
    await page.goto("/create");
    await page.getByRole("button", { name: CHIPS[0].text }).click();
    await expect(stage(page).locator("[data-place]")).toHaveCount(4);
    await page
      .locator("[data-suggest]")
      .getByRole("button", { name: "A doctor signs each letter." })
      .click();
    await expect(stage(page)).toHaveClass(/changing/);
    // Direction/20, fix C: Break it opens Your failure plan. A trouble the
    // script holds of its own, outside the plan, is listed there too.
    await stage(page).locator('.player-bar [data-action="break"]').click();
    await expect(sheet(page).getByRole("heading", { level: 3 })).toHaveText([
      "From the talk",
    ]);
    await rowOf(page, "No reason given")
      .getByRole("button", { name: "Play" })
      .click();
    // The run has started, so the change on show ends at once.
    await expect(stage(page)).not.toHaveClass(/changing/, { timeout: 1000 });
  });
});
