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
const RECORDED =
  "These replies are recorded. No model is answering in this preview.";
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

  test("phone: the monitor on top, the chat under it, the box pinned to the bottom", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page, []);
    await page.goto("/create");
    const monitor = await page.locator("[data-monitor]").boundingBox();
    const talk = await log(page).boundingBox();
    if (monitor === null || talk === null)
      throw new Error("Nothing to measure.");
    expect(monitor.y + monitor.height).toBeLessThanOrEqual(talk.y);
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
