import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { scene } from "../src/jobs/prior-authorization";
import { durationOf, HOLD, troubleOf } from "../src/lib/stage";
import { DRAWN, DRAWN_FOLDERS } from "./folders";

// The home page is a stage. The design the owner picked on 5 December
// 2026: a headline, his nine items as channels, and a stage that plays a
// job. Pick a channel, and the stage shows that job. Each job has its own
// address. The prior authorization job is drawn. The other eight say
// their scene is coming.

const ITEMS = [
  {
    id: "prior-authorization",
    title: "Prior authorization letters",
    live: true,
  },
  {
    id: "ebay-store-agent",
    title: "eBay store agent",
    live: true,
    line: "Runs the day-to-day work of a store.",
  },
  { id: "rma-photo-review", title: "RMA photo review", live: true },
  { id: "sales-call-analysis", title: "Sales call analysis", live: true },
  {
    id: "rest-apis",
    title: "REST APIs for ERP and order management",
    live: true,
  },
  { id: "monitoring", title: "Monitoring and observability", live: true },
  {
    id: "inventory-sync",
    title: "Real-time inventory sync across marketplaces",
    live: true,
    line: "Automation with no AI in it.",
  },
  { id: "sql-reporting", title: "SQL reporting", live: true },
  {
    id: "data-warehouse-chat-bot",
    title: "Data warehouse pipelines and a company chat bot",
    live: false,
    line: "ETL into Databricks or Snowflake, and a chat bot that answers from that data.",
  },
];

// The jobs, past prior authorization, whose scenes are drawn and switched
// on: DRAWN, from the job folders in src/jobs. The rest are coming.
const COMING = ITEMS.filter(
  (item) => item.id !== "prior-authorization" && !DRAWN.has(item.id),
);
/** Each job's place in the drawer, from 0. */
const folderAt = (id: string) => ITEMS.findIndex((item) => item.id === id);

const CAPTIONS = [
  "Staff clicks one button.",
  "The request goes to the EHR.",
  "The patient record comes back.",
  "The agent picks the fields the letter needs.",
  "It drafts the letter to the health plan.",
  "A person reads it and signs.",
  "The letter goes out by mail, fax, or email.",
];
const END = "Done. This is a demo, so nothing was sent.";

/** How long a step plays and holds, from the scene's own data. */
const stepTime = (index: number) =>
  durationOf(scene.steps[index]?.frames ?? []) + HOLD;
/** How long a beat of a trouble plays and holds. */
const beatTime = (id: string, index: number) =>
  durationOf(troubleOf(scene, id).beats[index]?.frames ?? []) + HOLD;

const stage = (page: Page) => page.locator("[data-stage]");
const caption = (page: Page) => page.locator("[data-caption]");
const status = (page: Page) => page.getByRole("status");
const button = (page: Page, name: string) =>
  stage(page).getByRole("button", { name, exact: true });
const dots = (page: Page) =>
  page.getByRole("group", { name: "Steps" }).getByRole("button");

test.describe("the home page", () => {
  test("opens with one headline, one line, the channels, and the stage", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Jeremiah Carreon");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "I build software that takes the busywork off your team.",
    );
    await expect(
      page.getByText("Pick a folder. Press play. Watch it run.", {
        exact: true,
      }),
    ).toBeVisible();
    // Nothing is picked yet, so the monitor's title bar holds no job.
    await expect(
      stage(page).getByRole("heading", {
        level: 2,
        name: "Prior authorization letters",
      }),
    ).toBeHidden();
  });

  test("keeps my name, resume, and contact in view, small", async ({
    page,
  }) => {
    await page.goto("/");
    const bar = page.getByRole("banner");
    await expect(
      bar.getByRole("link", { name: "Jeremiah Carreon" }),
    ).toHaveAttribute("href", "/");
    await expect(
      bar.getByRole("link", { name: "Resume", exact: true }),
    ).toHaveAttribute("href", "/resume");
    await expect(bar.getByRole("link", { name: "Email me" })).toHaveAttribute(
      "href",
      "mailto:me@jeremiahcarreon.com",
    );
    const about = page.getByRole("region", { name: "About" });
    await expect(
      about.getByRole("list", { name: "Roles" }).getByRole("listitem"),
    ).toHaveText([
      "Senior full-stack engineer",
      "Forward deployed engineer",
      "AI or solutions engineer",
    ]);
    await expect(about).toContainText(
      "I specialize in systems where mistakes cost real money.",
    );
    for (const [name, href] of [
      ["See the resume", "/resume"],
      ["Resume (PDF)", "/resume.pdf"],
      ["me@jeremiahcarreon.com", "mailto:me@jeremiahcarreon.com"],
      ["LinkedIn", "https://www.linkedin.com/in/jeremiah-carreon"],
      ["GitHub", "https://github.com/jeremiahcarreon"],
    ] as const) {
      await expect(
        about.getByRole("link", { name, exact: true }),
      ).toHaveAttribute("href", href);
    }
  });

  test("uses its own two fonts, Inter and Sora", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() =>
      [...document.fonts]
        .filter((font) => font.status === "loaded")
        .map((font) => font.family.replaceAll('"', ""))
        .sort(),
    );
    expect(loaded).toEqual(["Inter", "Sora"]);
  });
});

test.describe("each job's own page", () => {
  for (const item of ITEMS.slice(1)) {
    test(`/job/${item.id} shows ${item.title}, with its folder lifted out of the drawer`, async ({
      page,
    }) => {
      await page.goto(`/job/${item.id}`);
      await expect(stage(page).getByRole("heading", { level: 2 })).toHaveText(
        item.title,
      );
      const picked = page.locator('[data-jobs] [aria-current="page"]');
      await expect(picked).toHaveCount(1);
      await expect(picked).toContainText(item.title);
      await expect(picked).toHaveAttribute("data-state", "on-screen");
      await expect(
        stage(page).getByText("In production", { exact: true }),
      ).toHaveCount(item.live ? 1 : 0);
      if (item.line !== undefined)
        await expect(stage(page)).toContainText(item.line);
      if (DRAWN.has(item.id)) {
        // Its scene is drawn: the stage plays it, and tests/<job>.spec.ts
        // checks the scene itself.
        await expect(stage(page)).not.toContainText("being drawn");
        await expect(button(page, "Play")).toHaveCount(1);
        return;
      }
      // No empty stage: its scene is being drawn, and it says so.
      await expect(stage(page)).toContainText("This scene is being drawn.");
      await expect(button(page, "Play")).toHaveCount(0);
    });
  }

  test("the one job not in production says nothing about production", async ({
    page,
  }) => {
    await page.goto("/job/data-warehouse-chat-bot");
    await expect(stage(page)).not.toContainText(/production|shipped|deployed/i);
  });

  test("/job/prior-authorization shows the job's first frame with Play, and its folder lifted", async ({
    page,
  }) => {
    for (const path of [
      "/job/prior-authorization",
      "/demo/prior-authorization",
    ]) {
      await page.goto(path);
      await expect(
        stage(page).getByRole("heading", { level: 1 }),
        path,
      ).toHaveText("Prior authorization letters");
      await expect(
        stage(page)
          .locator("[data-title-card]")
          .getByRole("button", { name: "Play" }),
        path,
      ).toBeVisible();
    }
    await expect(
      page.locator('[data-jobs] [aria-current="page"]'),
    ).toContainText("Prior authorization letters");
  });
});

// The file cabinet, from direction/03. The page opens on a choice: the
// monitor with its title card, and under it an open drawer of folders.
test.describe("the drawer", () => {
  const drawer = (page: Page) => page.getByRole("navigation", { name: "Jobs" });
  const folders = (page: Page) => drawer(page).locator("[data-folder]");

  test("holds ten folders: the nine jobs in two groups, and Your workflow here", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(drawer(page).locator("[data-divider]")).toHaveText([
      "AI agents",
      "Systems and data",
    ]);
    await expect(folders(page)).toHaveCount(10);
    for (const [at, item] of ITEMS.entries()) {
      const folder = folders(page).nth(at);
      await expect(folder, item.id).toContainText(
        String(at + 1).padStart(2, "0"),
      );
      await expect(folder, item.id).toContainText(item.title);
      await expect(folder, item.id).toHaveAttribute("href", `/job/${item.id}`);
      await expect(folder, item.id).toHaveAttribute(
        "data-group",
        at < 4 ? "agents" : "systems",
      );
      await expect(
        folder.getByText("In production", { exact: true }),
        item.id,
      ).toHaveCount(item.live ? 1 : 0);
    }
    const yours = folders(page).last();
    await expect(yours).toContainText("Your workflow here");
    const href = (await yours.getAttribute("href")) ?? "";
    expect(href.startsWith("mailto:me@jeremiahcarreon.com?")).toBe(true);
    const query = new URLSearchParams(href.split("?")[1]);
    expect(query.get("subject")).toBe("A workflow I'd like built");
    expect(query.get("body")).toBe(
      "What is the work today?\nWhich systems does it touch?\nWhat would done look like?\n",
    );
  });

  test("a job with no scene yet has a pale folder that says Scene coming soon, apart from its In production mark", async ({
    page,
  }) => {
    await page.goto("/");
    for (const item of COMING) {
      const coming = folders(page).nth(folderAt(item.id));
      await expect(coming, item.id).toHaveAttribute("data-state", "coming");
      // Two marks, each its own: one about the scene, one about the job.
      await expect(
        coming.getByText("Scene coming soon", { exact: true }),
        item.id,
      ).toHaveCount(1);
      await expect(
        coming.getByText("In production", { exact: true }),
        item.id,
      ).toHaveCount(item.live ? 1 : 0);
      await expect(coming, item.id).not.toContainText("Coming soon");
    }
    for (const id of DRAWN) {
      await expect(folders(page).nth(folderAt(id)), id).toHaveAttribute(
        "data-state",
        "ready",
      );
    }
    const first = folders(page).first();
    await expect(first).not.toContainText(/coming soon/i);
  });

  test("nothing is picked on the home page, and the title card offers the first one", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, undefined, "/");
    await expect(page.locator('[data-jobs] [aria-current="page"]')).toHaveCount(
      0,
    );
    const card = stage(page).locator("[data-title-card]");
    await expect(card).toContainText(
      "Pick a folder. Press play. Watch it run.",
    );
    await card.getByRole("button", { name: "Play the first one" }).click();
    await expect(caption(page)).toHaveText(CAPTIONS[0] ?? "");
    await expect(
      stage(page).getByRole("heading", {
        level: 2,
        name: "Prior authorization letters",
      }),
    ).toBeVisible();
    await expect(folders(page).first()).toHaveAttribute(
      "data-state",
      "on-screen",
    );
    await context.close();
  });

  test("a folder lifts under the pointer and with the arrow keys", async ({
    page,
  }) => {
    await page.goto("/");
    const lift = (at: number) =>
      folders(page)
        .nth(at)
        .evaluate((one) => new DOMMatrix(getComputedStyle(one).transform).f);
    await folders(page).nth(2).hover();
    await expect.poll(() => lift(2)).toBeLessThan(-2);
    await folders(page).nth(2).focus();
    await page.keyboard.press("ArrowRight");
    await expect(folders(page).nth(3)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(folders(page).nth(2)).toBeFocused();
  });

  test("picking a folder opens its job's own page, with its folder lifted out", async ({
    page,
  }) => {
    await page.goto("/");
    await folders(page).nth(4).click();
    await expect(page).toHaveURL(/\/job\/rest-apis$/);
    await expect(
      page.locator('[data-jobs] [aria-current="page"]'),
    ).toHaveAttribute("data-state", "on-screen");
  });

  test("on a phone, each drawer is a row of tabs that scrolls sideways and snaps, with its middle one lifted", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, PHONE, "/");
    const rows = drawer(page).locator("[data-row]");
    await expect(rows).toHaveCount(2);
    for (const at of [0, 1]) {
      const row = rows.nth(at);
      expect(
        await row.evaluate((one) => getComputedStyle(one).scrollSnapType),
      ).toContain("x");
      expect(
        await row.evaluate((one) => one.scrollWidth > one.clientWidth),
      ).toBe(true);
      await expect(row.locator("[data-folder].centred")).toHaveCount(1);
    }
    await context.close();
  });

  // Fix 1 of 6 December: a visitor sees the folders without scrolling.
  for (const size of [
    { width: 1440, height: 800 },
    { width: 390, height: 800 },
  ]) {
    test(`at rest on the home page at ${String(size.width)} by ${String(size.height)}, the monitor is only its title card, and the folder tabs are in view`, async ({
      browser,
    }) => {
      const { context, page } = await still(browser, size, "/");
      await expect(stage(page).locator("[data-player-bar]")).toBeHidden();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const tab = await boxOf(page, "[data-jobs] [data-folder] .tab");
      expect(tab.y + tab.height).toBeLessThanOrEqual(size.height);
      // A pick gives the monitor its full size, and its bar.
      await stage(page)
        .getByRole("button", { name: "Play the first one" })
        .click();
      await expect(stage(page).locator("[data-player-bar]")).toBeVisible();
      const picture = await boxOf(page, "[data-screen] .picture");
      expect(picture.width / picture.height).toBeCloseTo(
        size.width > 860 ? 16 / 9 : 4 / 5,
        1,
      );
      await context.close();
    });
  }

  // Fix 2: a cabinet with two drawers, one above the other, both open.
  test("on a wide screen, two drawers hold all ten folders in view at once, with no scrolling", async ({
    browser,
  }) => {
    const { context, page } = await still(
      browser,
      { width: 1440, height: 800 },
      "/",
    );
    const drawers = drawer(page).locator("[data-drawer]");
    await expect(drawers).toHaveCount(2);
    await expect(drawers.nth(0).locator("[data-divider]")).toHaveText(
      "AI agents",
    );
    await expect(drawers.nth(0).locator("[data-folder]")).toHaveCount(4);
    await expect(drawers.nth(1).locator("[data-divider]")).toHaveText(
      "Systems and data",
    );
    await expect(drawers.nth(1).locator("[data-folder]")).toHaveCount(6);
    await expect(drawers.nth(1).locator("[data-folder]").last()).toContainText(
      "Your workflow here",
    );
    const top = await boxOf(page, "[data-drawer]");
    const under = await drawers.nth(1).boundingBox();
    expect(under?.y ?? 0).toBeGreaterThan(top.y + top.height - 1);
    for (const at of [0, 1]) {
      const row = drawers.nth(at).locator("[data-row]");
      expect(
        await row.evaluate((one) => one.scrollWidth <= one.clientWidth),
      ).toBe(true);
    }
    await drawer(page).scrollIntoViewIfNeeded();
    const nav = await boxOf(page, "[data-jobs]");
    expect(nav.height).toBeLessThanOrEqual(800);
    await drawer(page).evaluate((one) => {
      one.scrollIntoView({ block: "start" });
    });
    for (const at of Array.from({ length: 10 }, (_, k) => k)) {
      const box = await folders(page).nth(at).boundingBox();
      if (box === null) throw new Error(`Folder ${String(at)} has no box.`);
      expect(box.x, String(at)).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, String(at)).toBeLessThanOrEqual(1440);
      expect(box.y, String(at)).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, String(at)).toBeLessThanOrEqual(800);
    }
    await context.close();
  });

  // The workstation's two notes for the final pass, 6 December.
  for (const width of [1440, 1280, 390]) {
    test(`at ${String(width)} wide, every tab is the same height, and no name runs past three lines`, async ({
      browser,
    }) => {
      const { context, page } = await still(
        browser,
        { width, height: 900 },
        "/",
      );
      const tabs = await folders(page).evaluateAll((all) =>
        all.map((one) => {
          const tab = one.querySelector(".tab");
          const name = one.querySelector(".name");
          if (tab === null || name === null) return { tab: 0, lines: 99 };
          const line = Number.parseFloat(getComputedStyle(name).lineHeight);
          return {
            tab: tab.getBoundingClientRect().height,
            lines: Math.round(name.getBoundingClientRect().height / line),
          };
        }),
      );
      const heights = tabs.map((one) => one.tab);
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
      for (const [at, one] of tabs.entries()) {
        expect(one.lines, String(at)).toBeLessThanOrEqual(3);
      }
      await context.close();
    });
  }

  test("on a wide screen, the top drawer's four folders spread across its width", async ({
    browser,
  }) => {
    const { context, page } = await still(
      browser,
      { width: 1440, height: 900 },
      "/",
    );
    const top = drawer(page).locator("[data-drawer]").first();
    const row = await top.locator("[data-row]").boundingBox();
    const boxes = await top.locator("[data-folder]").evaluateAll((all) =>
      all.map((one) => {
        const box = one.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }),
    );
    expect(boxes).toHaveLength(4);
    const first = boxes.at(0);
    const last = boxes.at(-1);
    if (row === null || first === undefined || last === undefined) {
      throw new Error("The top drawer has no row.");
    }
    // The four take up the row from near one side to near the other.
    expect(last.right - first.left).toBeGreaterThan(row.width * 0.8);
    // And the gaps between them are even.
    const gaps = boxes
      .slice(1)
      .map((one, at) => one.left - (boxes[at]?.right ?? 0));
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(2);
    await context.close();
  });

  // Fix 3: folders drawn as folders.
  test("each folder is a tab on a manila body, the tabs step left to right, and a job with a scene shows a still of it", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, undefined, "/");
    const manila = await folders(page)
      .nth(0)
      .locator(".face")
      .evaluate((one) => getComputedStyle(one).backgroundColor);
    expect(manila).toBe("rgb(233, 211, 162)");
    // Within a drawer, the first three tabs sit further and further right.
    const offset = async (at: number) => {
      const folder = await folders(page).nth(at).boundingBox();
      const tab = await folders(page).nth(at).locator(".tab").boundingBox();
      return (tab?.x ?? 0) - (folder?.x ?? 0);
    };
    for (const start of [0, 4]) {
      const steps = [
        await offset(start),
        await offset(start + 1),
        await offset(start + 2),
      ];
      expect(steps[1] ?? 0, String(start)).toBeGreaterThan((steps[0] ?? 0) + 4);
      expect(steps[2] ?? 0, String(start)).toBeGreaterThan((steps[1] ?? 0) + 4);
    }
    // The job with a scene shows a still of it. The others show none.
    const shown = folders(page).first().locator("img[data-still]");
    await expect(shown).toHaveAttribute("alt", "");
    expect(
      await shown.evaluate(
        (one) => one instanceof HTMLImageElement && one.naturalWidth > 0,
      ),
    ).toBe(true);
    // A job with no scene yet shows none.
    for (const item of COMING) {
      await expect(
        folders(page).nth(folderAt(item.id)).locator("img"),
        item.id,
      ).toHaveCount(0);
    }
    // Every job with a scene has its still: prior authorization's, and
    // each job folder's that is switched on.
    for (const at of [0, ...[...DRAWN].map(folderAt)]) {
      const one = folders(page).nth(at).locator("img[data-still]");
      await one.scrollIntoViewIfNeeded();
      expect(
        await one.evaluate(
          (image) =>
            image instanceof HTMLImageElement && image.naturalWidth > 0,
        ),
        String(at),
      ).toBe(true);
    }
    await context.close();
  });

  // Fix 5: a pick lifts the folder toward the monitor for about a quarter
  // of a second, then its page opens. With reduced motion it opens at once.
  for (const reduce of [false, true]) {
    test(`a pick ${reduce ? "with reduced motion opens the page at once" : "lifts the folder toward the monitor first"}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 800 },
        reducedMotion: reduce ? "reduce" : "no-preference",
      });
      const page = await context.newPage();
      await page.goto("/");
      const folder = folders(page).nth(4);
      await folder.scrollIntoViewIfNeeded();
      // The page leaves, so what happened is kept in the tab's session.
      await page.evaluate(() => {
        const keep = (key: string, value: number) => {
          sessionStorage.setItem(key, String(value));
        };
        document.addEventListener(
          "click",
          () => {
            keep("clicked", performance.now());
          },
          { capture: true },
        );
        window.addEventListener("pagehide", () => {
          keep("left", performance.now());
        });
        const start = document
          .querySelectorAll("[data-folder]")
          .item(4)
          .getBoundingClientRect().top;
        new MutationObserver(() => {
          for (const flight of document.querySelectorAll("[data-flight]")) {
            keep("flew", 1);
            for (const one of flight.getAnimations()) one.currentTime = 200;
            keep("rose", start - flight.getBoundingClientRect().top);
            for (const one of flight.getAnimations()) one.currentTime = 0;
          }
        }).observe(document.body, { childList: true });
      });
      await folder.click();
      await expect(page).toHaveURL(/\/job\/rest-apis$/);
      const kept = await page.evaluate(() => ({
        flew: sessionStorage.getItem("flew"),
        rose: Number(sessionStorage.getItem("rose")),
        took:
          Number(sessionStorage.getItem("left")) -
          Number(sessionStorage.getItem("clicked")),
      }));
      if (reduce) {
        expect(kept.flew).toBeNull();
        expect(kept.took).toBeLessThan(150);
      } else {
        expect(kept.flew).toBe("1");
        expect(kept.rose).toBeGreaterThan(40);
        expect(kept.took).toBeGreaterThanOrEqual(200);
        expect(kept.took).toBeLessThan(700);
      }
      await context.close();
    });
  }

  // Fix 6: no large empty space above his name on a phone.
  test("on a phone, the title card has no large empty space above my name", async ({
    browser,
  }) => {
    const { context, page } = await still(
      browser,
      { width: 390, height: 800 },
      "/",
    );
    const monitor = await boxOf(page, "[data-monitor]");
    const name = await stage(page)
      .locator("[data-title-card]")
      .getByText("Jeremiah Carreon", { exact: true })
      .boundingBox();
    expect((name?.y ?? Infinity) - monitor.y).toBeLessThanOrEqual(56);
    await context.close();
  });
});

// The About card, from direction/03: a staff badge, drawn large.
test.describe("the badge", () => {
  test("hangs beside the drawer on a wide screen, and under it on a phone", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, undefined, "/");
    const badge = await page
      .getByRole("region", { name: "About" })
      .boundingBox();
    const drawer = await page
      .getByRole("navigation", { name: "Jobs" })
      .boundingBox();
    expect(badge?.x ?? 0).toBeGreaterThan(
      (drawer?.x ?? 0) + (drawer?.width ?? 0) - 1,
    );
    await context.close();
    const phone = await still(browser, PHONE, "/");
    const small = await phone.page
      .getByRole("region", { name: "About" })
      .boundingBox();
    const row = await phone.page
      .getByRole("navigation", { name: "Jobs" })
      .boundingBox();
    expect(small?.y ?? 0).toBeGreaterThan(
      (row?.y ?? 0) + (row?.height ?? 0) - 1,
    );
    await phone.context.close();
  });

  test("shows the robot waving, his name, and swings a little, but not with reduced motion", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/");
    const badge = page.getByRole("region", { name: "About" });
    await expect(badge.locator("[data-robot]")).toBeVisible();
    await expect(
      badge.getByRole("heading", { name: "Jeremiah Carreon" }),
    ).toBeVisible();
    const swinging = await badge.evaluate((one) =>
      one
        .getAnimations({ subtree: true })
        .some((a) => a instanceof CSSAnimation),
    );
    expect(swinging).toBe(true);
    await context.close();
    const still2 = await browser.newContext({ reducedMotion: "reduce" });
    const quiet = await still2.newPage();
    await quiet.goto("/");
    const moving = await quiet
      .getByRole("region", { name: "About" })
      .evaluate((one) =>
        one
          .getAnimations({ subtree: true })
          .some((a) => a instanceof CSSAnimation && a.playState === "running"),
      );
    expect(moving).toBe(false);
    await still2.close();
  });
});

// The second pass, from the storyboard of 6 December 2026
// (direction/00 and 01). With reduced motion each move lands at once, and
// the page's clock stands in for time, so a test can step through the
// run beat by beat and read where everything lands.

/**
 * A page with reduced motion and a stopped clock. It opens the prior
 * authorization job's own page unless told otherwise, because on the home
 * page at rest the monitor is only a title card, with no player bar.
 */
async function still(
  browser: Browser,
  size = { width: 1280, height: 900 },
  path = "/job/prior-authorization",
): Promise<{ context: import("@playwright/test").BrowserContext; page: Page }> {
  const context = await browser.newContext({
    viewport: size,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(path);
  return { context, page };
}
const PHONE = { width: 390, height: 844 };

const opacity = (page: Page, part: string) =>
  stage(page)
    .locator(`[data-part="${part}"]`)
    .evaluate((one) => Number(getComputedStyle(one).opacity));
const tape = (page: Page) =>
  stage(page).locator("[data-tape-lines] li").allTextContents();
const bar = (page: Page) => stage(page).locator("[data-player-bar]");
const barButton = (page: Page, name: string) =>
  bar(page).getByRole("button", { name, exact: true });
const zoom = (page: Page) =>
  stage(page)
    .locator('[data-part="camera"]')
    .evaluate((one) => new DOMMatrix(getComputedStyle(one).transform).a);
const boxOf = async (page: Page, selector: string) => {
  const box = await page.locator(selector).first().boundingBox();
  if (box === null) throw new Error(`${selector} has no box.`);
  return box;
};
const inside = (
  inner: { x: number; y: number; width: number; height: number },
  outer: { x: number; y: number; width: number; height: number },
) =>
  inner.x >= outer.x - 1 &&
  inner.y >= outer.y - 1 &&
  inner.x + inner.width <= outer.x + outer.width + 1 &&
  inner.y + inner.height <= outer.y + outer.height + 1;

/** Opens "Break it", and picks a trouble. */
async function breakIt(page: Page, id: string): Promise<void> {
  await barButton(page, "Break it").click();
  const label = troubleOf(scene, id).label;
  await stage(page)
    .locator("[data-tray]")
    .getByRole("button", { name: label, exact: true })
    .click();
}

test.describe("the stage's controls", () => {
  test("it starts on step 1 and waits for Play", async ({ browser }) => {
    const { context, page } = await still(browser);
    await expect(stage(page).locator("[data-step-label]")).toHaveText(
      "Step 1 of 7",
    );
    await expect(barButton(page, "Play")).toBeVisible();
    await page.clock.runFor(10000);
    await expect(stage(page).locator("[data-step-label]")).toHaveText(
      "Step 1 of 7",
    );
    await context.close();
  });

  test("Play runs the seven beats in turn, then the end card says nothing was sent", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, undefined, "/");
    await stage(page)
      .getByRole("button", { name: "Play the first one" })
      .click();
    for (const [index, line] of CAPTIONS.entries()) {
      await expect(caption(page), String(index)).toHaveText(line);
      await page.clock.runFor(stepTime(index));
    }
    await expect(caption(page)).toHaveText(END);
    const card = stage(page).locator("[data-end-card]");
    for (const name of ["Play again", "Break it", "See the code"]) {
      await expect(card.getByRole("button", { name }), name).toBeVisible();
    }
    await expect(barButton(page, "Play again")).toBeVisible();
    await context.close();
  });

  test("Pause stops it where it is, and Play goes on", async ({ browser }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    await page.clock.runFor(stepTime(0) / 2);
    await barButton(page, "Pause").click();
    await page.clock.runFor(30000);
    await expect(caption(page)).toHaveText(CAPTIONS[0] ?? "");
    await barButton(page, "Play").click();
    await page.clock.runFor(stepTime(0) / 2 + 50);
    await expect(caption(page)).toHaveText(CAPTIONS[1] ?? "");
    await context.close();
  });

  test("the dots jump to a step, say which step they are, and a jump pauses", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    await dots(page).nth(3).click();
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    await expect(dots(page).nth(3)).toHaveAttribute("aria-current", "step");
    await expect(dots(page).nth(3)).toHaveAccessibleName(
      `Step 4: ${CAPTIONS[3] ?? ""}`,
    );
    await page.clock.runFor(20000);
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    await context.close();
  });

  test("Back and Next move one step, and stop at the ends", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await expect(barButton(page, "Back")).toBeDisabled();
    await barButton(page, "Next").click();
    await expect(caption(page)).toHaveText(CAPTIONS[1] ?? "");
    await barButton(page, "Back").click();
    await expect(caption(page)).toHaveText(CAPTIONS[0] ?? "");
    await dots(page).last().click();
    await expect(barButton(page, "Next")).toBeDisabled();
    await context.close();
  });

  test("the arrow keys move one step, but not in the note box", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await dots(page).nth(2).click();
    await page.keyboard.press("ArrowRight");
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    await page.keyboard.press("ArrowLeft");
    await expect(caption(page)).toHaveText(CAPTIONS[2] ?? "");
    await barButton(page, "Change something").click();
    const box = page.getByLabel("Add a note for the next run");
    await box.fill("skip it");
    await box.press("ArrowLeft");
    await expect(caption(page)).toHaveText(CAPTIONS[2] ?? "");
    await context.close();
  });

  test("a swipe on the scene moves one step, and a short drag does nothing", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const scene = await boxOf(page, "[data-scene]");
    await dots(page).nth(2).click();
    const y = scene.y + scene.height * 0.15;
    await page.mouse.move(scene.x + scene.width * 0.8, y);
    await page.mouse.down();
    await page.mouse.move(scene.x + scene.width * 0.3, y, { steps: 5 });
    await page.mouse.up();
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    await page.mouse.move(scene.x + scene.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(scene.x + scene.width * 0.5 + 20, y, { steps: 3 });
    await page.mouse.up();
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    await context.close();
  });
});

test.describe("the ledger tape", () => {
  test("prints a line per beat, in order, and on a retry adds lines and never changes one", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    await page.clock.runFor(stepTime(0) + stepTime(1) + 100);
    expect(await tape(page)).toEqual([
      "Request made.",
      "Asked the EHR.",
      "Got the record.",
    ]);
    await breakIt(page, "ehr-slow");
    await page.clock.runFor(stepTime(0) + 100);
    const before = await tape(page);
    for (let beat = 0; beat < 3; beat += 1) {
      await page.clock.runFor(beatTime("ehr-slow", beat));
    }
    const after = await tape(page);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after).toEqual([
      "Request made.",
      "No answer.",
      "Alert sent: Slack, email, text.",
      "Tried again.",
      "Got the record.",
    ]);
    await context.close();
  });

  test("shows on a wide screen, starts hidden on a phone, and a button shows or hides it", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const strip = stage(page).locator("[data-tape]");
    await expect(strip).toBeVisible();
    await barButton(page, "Hide the tape").click();
    await expect(strip).toBeHidden();
    await context.close();
    const phone = await still(browser, PHONE);
    await expect(stage(phone.page).locator("[data-tape]")).toBeHidden();
    await expect(barButton(phone.page, "Show the tape")).toBeVisible();
    await phone.context.close();
  });
});

test.describe("the letter, and the three ways out", () => {
  test("Read the letter shows from the letter step, opens the letter over the scene, and closes it", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const read = button(page, "Read the letter");
    await dots(page).nth(3).click();
    await expect(read).toBeHidden();
    await dots(page).nth(4).click();
    await expect(read).toBeVisible();
    await read.click();
    const letter = stage(page).getByRole("region", { name: "The letter" });
    await expect(letter).toBeVisible();
    await expect(letter).toContainText(
      "To: Sample Health Plan, prior authorization review",
    );
    await expect(letter).toContainText(
      "Medication B and Medication C were tried first. Neither worked.",
    );
    await letter.getByRole("button", { name: "Close the letter" }).click();
    await expect(letter).toBeHidden();
    await context.close();
  });

  for (const [way, name, said, line] of [
    ["mail", "Send by mail", "Mailed", "Sent by mail."],
    ["fax", "Send by fax", "Faxed", "Sent by fax."],
    ["email", "Send by email", "Emailed", "Sent by email."],
  ] as const) {
    test(`the ${way} object is a button: it plays its way out, and says nothing was sent`, async ({
      browser,
    }) => {
      const { context, page } = await still(browser);
      await dots(page).last().click();
      await stage(page).getByRole("button", { name }).click();
      await expect(status(page)).toHaveText(
        `${said} to Sample Health Plan. This is a demo, so nothing was sent.`,
      );
      expect(await opacity(page, `note-${way}`)).toBe(1);
      expect((await tape(page)).at(-1)).toBe(line);
      await context.close();
    });
  }

  test("on a phone, the ways out are big stacked buttons at the last step", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, PHONE);
    const ways = stage(page).getByRole("group", { name: "Send it" });
    await expect(ways).toBeHidden();
    await dots(page).last().click();
    await expect(ways).toBeVisible();
    const boxes = await ways
      .getByRole("button")
      .evaluateAll((all) => all.map((one) => one.getBoundingClientRect()));
    expect(boxes).toHaveLength(3);
    for (const [index, one] of boxes.entries()) {
      expect(one.height, String(index)).toBeGreaterThanOrEqual(44);
      if (index > 0) {
        expect(one.top).toBeGreaterThan(boxes[index - 1]?.top ?? 0);
      }
    }
    await ways.getByRole("button", { name: "Fax" }).click();
    await expect(status(page)).toContainText("Faxed");
    await context.close();
  });

  test("Change something: a note, and a run again from a named step, picks up there and rides on the job", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Change something").click();
    await page
      .getByLabel("Add a note for the next run")
      .fill("skip the diagnosis");
    await page
      .getByLabel("Run again from")
      .selectOption({ label: "Pick the fields" });
    await stage(page).getByRole("button", { name: "Run again" }).click();
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    const sticky = stage(page).locator("[data-sticky]");
    await expect(sticky).toBeVisible();
    await expect(sticky).toContainText("skip the diagnosis");
    await expect(stage(page).locator("[data-change]")).toBeHidden();
    await context.close();
  });

  test("a note goes in as text, never as markup", async ({ browser }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Change something").click();
    await page.getByLabel("Add a note for the next run").fill("<b>bold</b>");
    await stage(page).getByRole("button", { name: "Run again" }).click();
    await expect(stage(page).locator("[data-note]")).toHaveText(
      "Note: <b>bold</b>",
    );
    expect(await stage(page).locator("[data-note] b").count()).toBe(0);
    await context.close();
  });

  test("says on screen that it is scripted, and that no AI model reads the note", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await expect(stage(page).locator(".notice")).toHaveText(
      "Scripted demo with sample data. Not the flow of any real system.",
    );
    await barButton(page, "Change something").click();
    await expect(stage(page).locator("[data-change]")).toContainText(
      "No AI model reads your note.",
    );
    await context.close();
  });
});

test.describe("Break it", () => {
  test("opens a tray of the four troubles, and Escape closes it", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Break it").click();
    const tray = stage(page).locator("[data-tray]");
    await expect(tray).toBeVisible();
    await expect(barButton(page, "Break it")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(tray.getByRole("button")).toHaveText([
      "The EHR is slow",
      "The EHR is down",
      "Sent twice",
      "The wrong person",
      "A field is missing",
      "Close",
    ]);
    await page.keyboard.press("Escape");
    await expect(tray).toBeHidden();
    await context.close();
  });

  test("the EHR is slow: the beacon turns, the alert lands on three devices, it tries again, and the run goes on", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "ehr-slow");
    await page.clock.runFor(stepTime(0));
    await expect(caption(page)).toHaveText("The EHR gives no answer.");
    expect(await opacity(page, "stuck")).toBe(1);
    await page.clock.runFor(beatTime("ehr-slow", 0));
    await expect(caption(page)).toHaveText(
      "The watcher sees it and sends the alert.",
    );
    expect(await opacity(page, "beacon-red")).toBe(1);
    for (const [way, label] of [
      ["slack", "Slack"],
      ["email", "Email"],
      ["text", "Text"],
    ] as const) {
      const device = stage(page).locator(`[data-alert="${way}"]`);
      expect(await opacity(page, `dev-${way}`), way).toBe(1);
      await expect(device, way).toContainText(label);
      await expect(device, way).toContainText(
        "Stuck: Ask the EHR. Trying again.",
      );
    }
    await page.clock.runFor(beatTime("ehr-slow", 1));
    await expect(caption(page)).toHaveText(
      "It tries again, and the EHR answers.",
    );
    await page.clock.runFor(beatTime("ehr-slow", 2));
    await expect(caption(page)).toHaveText(CAPTIONS[2] ?? "");
    expect(await opacity(page, "beacon-red")).toBe(0);
    expect(await opacity(page, "dev-slack")).toBe(0);
    await context.close();
  });

  // From direction/11: the second try fails too, a second alert says a
  // person needs to finish it, and the run stops.
  test("the EHR is down: it tries again with no answer, a second alert says a person must finish it, and it stops with Play again", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "ehr-down");
    await page.clock.runFor(stepTime(0));
    await expect(caption(page)).toHaveText("The EHR gives no answer.");
    await page.clock.runFor(beatTime("ehr-down", 0));
    await expect(caption(page)).toHaveText(
      "The watcher sees it and sends the alert.",
    );
    await page.clock.runFor(beatTime("ehr-down", 1));
    await expect(caption(page)).toHaveText("It tries again. Still no answer.");
    expect(await opacity(page, "ring-red")).toBe(1);
    expect(await opacity(page, "stuck")).toBe(1);
    await page.clock.runFor(beatTime("ehr-down", 2));
    await expect(caption(page)).toHaveText(
      "It stops and tells a person. It does not keep trying forever.",
    );
    expect(await opacity(page, "beacon-red")).toBe(1);
    for (const way of ["slack", "email", "text"] as const) {
      expect(await opacity(page, `dev-${way}`), way).toBe(1);
      expect(await opacity(page, `then-${way}`), way).toBe(1);
      await expect(
        stage(page).locator(`[data-alert="${way}"]`),
        way,
      ).toContainText("Stopped: Ask the EHR. A person needs to finish it.");
    }
    expect(await tape(page)).toEqual([
      "Request made.",
      "No answer.",
      "Alert sent: Slack, email, text.",
      "Tried again. No answer.",
      "Stopped. A person was told.",
    ]);
    await page.clock.runFor(beatTime("ehr-down", 3));
    await expect(stage(page)).toHaveClass(/stopped/);
    await expect(
      stage(page)
        .locator("[data-end-card]")
        .getByRole("button", { name: "Play again" }),
    ).toBeVisible();
    // The beacon stays red when the run stops.
    expect(await opacity(page, "beacon-red")).toBe(1);
    await context.close();
  });

  test("sent twice: the second request is stamped and fades, and the run goes on with one job", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "sent-twice");
    await expect(caption(page)).toHaveText("The same request arrives twice.");
    expect(await opacity(page, "slip2")).toBe(1);
    await page.clock.runFor(beatTime("sent-twice", 0));
    await expect(caption(page)).toHaveText("It is answered once.");
    await page.clock.runFor(beatTime("sent-twice", 1));
    await expect(caption(page)).toHaveText(CAPTIONS[2] ?? "");
    expect(await opacity(page, "slip2")).toBe(0);
    await context.close();
  });

  test("the wrong person: refused at the desk, the agent never wakes, and it stops with Play again", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "wrong-person");
    await expect(caption(page)).toHaveText("This person may not send letters.");
    expect(await opacity(page, "eyes-shut")).toBe(1);
    await page.clock.runFor(beatTime("wrong-person", 0));
    await expect(caption(page)).toHaveText(
      "The platform says no. The agent is never asked.",
    );
    expect(await opacity(page, "eyes-shut")).toBe(1);
    await page.clock.runFor(beatTime("wrong-person", 1));
    const card = stage(page).locator("[data-end-card]");
    await expect(
      card.getByRole("button", { name: "Play again" }),
    ).toBeVisible();
    await expect(card.getByRole("button", { name: "Break it" })).toBeHidden();
    await expect(caption(page)).toHaveText(
      "The platform says no. The agent is never asked.",
    );
    await context.close();
  });

  test("a field is missing: it stops, raises its flag, and asks a person", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "missing-field");
    await page.clock.runFor(stepTime(0) + stepTime(1) + stepTime(2));
    await expect(caption(page)).toHaveText("A field is missing.");
    await page.clock.runFor(beatTime("missing-field", 0));
    await expect(caption(page)).toHaveText(
      "It stops and asks a person. It does not guess.",
    );
    expect(await opacity(page, "needs-person")).toBe(1);
    expect(await opacity(page, "chip4")).toBe(0);
    await page.clock.runFor(beatTime("missing-field", 1));
    await expect(
      stage(page)
        .locator("[data-end-card]")
        .getByRole("button", { name: "Play again" }),
    ).toBeVisible();
    await context.close();
  });

  test("a jump during a trouble leaves it, clean", async ({ browser }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "ehr-slow");
    await page.clock.runFor(stepTime(0) + beatTime("ehr-slow", 0));
    expect(await opacity(page, "dev-email")).toBe(1);
    await dots(page).nth(3).click();
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    expect(await opacity(page, "dev-email")).toBe(0);
    expect(await opacity(page, "beacon-red")).toBe(0);
    await page.clock.runFor(30000);
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    await context.close();
  });

  test("a plain Play never breaks", async ({ browser }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    await page.clock.runFor(stepTime(0) + stepTime(1) + 100);
    await expect(caption(page)).toHaveText(CAPTIONS[2] ?? "");
    await expect(stage(page)).not.toHaveAttribute("data-trouble", /.+/);
    await context.close();
  });
});

test.describe("the camera, and the machine as the control", () => {
  test("opens wide, goes close on Play, and pulls back wide at the end", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const wide = await zoom(page);
    await barButton(page, "Play").click();
    const close = await zoom(page);
    expect(close).toBeGreaterThan(wide * 1.5);
    for (let index = 0; index < CAPTIONS.length; index += 1) {
      await page.clock.runFor(stepTime(index));
    }
    await expect(caption(page)).toHaveText(END);
    expect(await zoom(page)).toBeCloseTo(wide, 2);
    await context.close();
  });

  for (const size of [{ width: 1280, height: 900 }, PHONE]) {
    test(`at ${String(size.width)} wide, the station at work is whole in the picture at every step`, async ({
      browser,
    }) => {
      const { context, page } = await still(browser, size);
      const objects: Record<string, string> = {
        desk: "desk",
        ehr: "cabinet",
        agent: "worker",
        letter: "writing-desk",
        out: "mailbox",
      };
      for (const [index, step] of scene.steps.entries()) {
        await dots(page).nth(index).click();
        const picture = await boxOf(page, "[data-scene]");
        const object = await boxOf(
          page,
          `[data-object="${objects[step.station] ?? ""}"]`,
        );
        expect(inside(object, picture), step.id).toBe(true);
      }
      await context.close();
    });
  }

  test("the station at work lifts under a light, and the others dim", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await dots(page).nth(1).click();
    const look = (id: string) =>
      stage(page)
        .locator(`[data-station="${id}"]`)
        .evaluate((one) => Number(getComputedStyle(one).opacity));
    expect(await look("ehr")).toBe(1);
    expect(await look("agent")).toBeCloseTo(0.5, 1);
    expect(
      await stage(page)
        .locator('[data-station="ehr"]')
        .evaluate((one) => getComputedStyle(one).outlineStyle),
    ).not.toBe("solid");
    await context.close();
  });

  test("a click on a station jumps to its step, and so do Enter and Space", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await stage(page).locator('[data-station="ehr"]').click({ force: true });
    await expect(caption(page)).toHaveText(CAPTIONS[1] ?? "");
    await stage(page).locator('[data-station="letter"]').focus();
    await page.keyboard.press("Enter");
    await expect(caption(page)).toHaveText(CAPTIONS[4] ?? "");
    await stage(page).locator('[data-station="desk"]').focus();
    await page.keyboard.press(" ");
    await expect(caption(page)).toHaveText(CAPTIONS[0] ?? "");
    await context.close();
  });

  test("the timeline scrubs like a video, and settles on the nearest step", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const timeline = stage(page).getByRole("slider", { name: "Timeline" });
    await timeline.fill("2.6");
    await timeline.dispatchEvent("change");
    await expect(caption(page)).toHaveText(CAPTIONS[3] ?? "");
    await context.close();
  });
});

test.describe("the screen", () => {
  test("is the full width of the page, about 16 by 9, and 4 by 5 on a phone", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const box = await boxOf(page, "[data-screen] .picture");
    const column = await boxOf(page, "main");
    expect(box.width / box.height).toBeGreaterThan(1.7);
    expect(box.width / box.height).toBeLessThan(1.85);
    expect(box.width).toBeGreaterThan(column.width * 0.85);
    await context.close();
    const phone = await still(browser, PHONE);
    const tall = await boxOf(phone.page, "[data-screen] .picture");
    expect(tall.width / tall.height).toBeCloseTo(0.8, 1);
    await phone.context.close();
  });

  for (const size of [{ width: 1280, height: 900 }, PHONE]) {
    test(`at ${String(size.width)} wide, three bands: a strip, the scene, and the caption under it, never on it`, async ({
      browser,
    }) => {
      const { context, page } = await still(browser, size);
      await dots(page).nth(2).click();
      const strip = await boxOf(page, "[data-screen] .strip");
      const scene = await boxOf(page, "[data-scene]");
      const words = await boxOf(page, "[data-caption]");
      expect(strip.y + strip.height).toBeLessThanOrEqual(scene.y + 1);
      expect(words.y).toBeGreaterThanOrEqual(scene.y + scene.height - 1);
      await expect(stage(page).locator(".strip .notice")).toBeVisible();
      await context.close();
    });
  }

  test("shows a title card before Play: my name, the page's one heading, and one big Play", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, undefined, "/");
    const card = stage(page).locator("[data-title-card]");
    await expect(card).toBeVisible();
    await expect(card.getByRole("heading", { level: 1 })).toHaveText(
      "I build software that takes the busywork off your team.",
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(card).toContainText("Jeremiah Carreon");
    await card.getByRole("button", { name: "Play the first one" }).click();
    await expect(card).toHaveCSS("opacity", "0");
    await expect(barButton(page, "Pause")).toBeVisible();
    await context.close();
  });

  for (const width of [320, 390]) {
    test(`on a phone ${String(width)} wide, the title card fits with room to spare`, async ({
      browser,
    }) => {
      const { context, page } = await still(
        browser,
        { width, height: 800 },
        "/",
      );
      const card = stage(page).locator("[data-title-card]");
      const parts = [
        card.getByText("Jeremiah Carreon", { exact: true }),
        card.getByRole("heading", { level: 1 }),
        card.getByText("Pick a folder. Press play. Watch it run.", {
          exact: true,
        }),
        card.getByRole("button", { name: "Play the first one" }),
      ];
      const room = await boxOf(page, "[data-title-card]");
      let above = room.y + 12;
      for (const [index, part] of parts.entries()) {
        const box = await part.boundingBox();
        if (box === null) throw new Error(`Part ${String(index)} has no box.`);
        expect(box.y, String(index)).toBeGreaterThanOrEqual(above - 1);
        above = box.y + box.height;
      }
      expect(above).toBeLessThanOrEqual(room.y + room.height - 12);
      await context.close();
    });
  }

  test("at rest, the title card reads clean, and the bar's Play is quiet", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await expect(caption(page)).toBeHidden();
    await expect(stage(page).locator(".notice")).toBeVisible();
    await expect(barButton(page, "Play")).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await stage(page)
      .locator("[data-title-card]")
      .getByRole("button", { name: "Play" })
      .click();
    await expect(caption(page)).toBeVisible();
    await expect(barButton(page, "Pause")).not.toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await context.close();
  });

  test("on a phone, Play, Back, and Next sit right under the picture", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, PHONE);
    const picture = await boxOf(page, "[data-screen] .picture");
    const play = await boxOf(page, '[data-player-bar] [data-action="play"]');
    expect(play.y).toBeGreaterThanOrEqual(picture.y + picture.height - 1);
    expect(play.y).toBeLessThan(picture.y + picture.height + 120);
    await context.close();
  });

  test("the scene is drawn with big, real objects, not icon tiles", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const screenBox = await boxOf(page, "[data-scene]");
    for (const object of [
      "desk",
      "cabinet",
      "worker",
      "writing-desk",
      "mailbox",
      "fax",
      "inbox",
    ]) {
      const box = await boxOf(page, `[data-object="${object}"]`);
      expect(box.width, object).toBeGreaterThan(screenBox.width * 0.04);
      expect(box.height, object).toBeGreaterThan(screenBox.height * 0.12);
    }
    await expect(stage(page).locator(".tile")).toHaveCount(0);
    await context.close();
  });

  test("words in the scene are at least 14 pixels tall on a phone", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, PHONE);
    const sizes = (selector: string) =>
      stage(page)
        .locator(selector)
        .evaluateAll((all) =>
          all.map((one) => {
            if (!(one instanceof SVGGraphicsElement)) return 0;
            const scale = one.getScreenCTM()?.a ?? 0;
            return scale * Number.parseFloat(getComputedStyle(one).fontSize);
          }),
        );
    const checks: [number, string][] = [
      [0, ".card-text"],
      [3, ".chip text"],
      [4, ".tag-text"],
      [6, ".name"],
    ];
    for (const [step, selector] of checks) {
      await dots(page).nth(step).click();
      for (const size of await sizes(selector)) {
        expect(size, selector).toBeGreaterThanOrEqual(14);
      }
    }
    await context.close();
  });

  test("it moves a little even at rest", async ({ page }) => {
    await page.goto("/");
    const moving = await stage(page).evaluate((box) =>
      box
        .getAnimations({ subtree: true })
        .some(
          (one) => one instanceof CSSAnimation && one.playState === "running",
        ),
    );
    expect(moving).toBe(true);
  });
});

test.describe("for every visitor", () => {
  test("with reduced motion, nothing moves, and every control works", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Next").click();
    await dots(page).last().click();
    await stage(page).getByRole("button", { name: "Send by mail" }).click();
    const running = await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter(
            (one) =>
              one.playState === "running" &&
              Number(one.effect?.getComputedTiming().duration) > 0,
          ).length,
    );
    expect(running).toBe(0);
    await expect(status(page)).toHaveText(
      "Mailed to Sample Health Plan. This is a demo, so nothing was sent.",
    );
    await context.close();
  });

  test("with scripts off, the steps are a plain list, and no control shows", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");
    const list = page
      .getByRole("list", { name: "The steps" })
      .getByRole("listitem");
    await expect(list).toHaveCount(7);
    await expect(list.first()).toContainText(CAPTIONS[0] ?? "");
    // Playwright's text search passes over a noscript block, so this
    // reads the line by its class.
    await expect(page.locator(".steps-end")).toHaveText(END);
    await expect(stage(page).getByRole("button")).toHaveCount(0);
    await context.close();
  });

  test("on a phone, the screen comes first, then the channels in one row that scrolls sideways", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    const page = await context.newPage();
    await page.goto("/");
    // The drawer's row of folders is what scrolls.
    const row = page.locator("[data-jobs] [data-row]").first();
    const fits = await row.evaluate((one) => one.scrollWidth > one.clientWidth);
    expect(fits).toBe(true);
    const rowBox = await row.boundingBox();
    const stageBox = await stage(page).boundingBox();
    expect((stageBox?.y ?? Infinity) < (rowBox?.y ?? 0)).toBe(true);
    const about = await page
      .getByRole("region", { name: "About" })
      .boundingBox();
    expect((rowBox?.y ?? Infinity) < (about?.y ?? 0)).toBe(true);
    await context.close();
  });

  test("no page of the stage scrolls sideways at 320 pixels", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 640 },
    });
    const page = await context.newPage();
    for (const path of ["/", ...COMING.map((item) => `/job/${item.id}`)]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, path).toBe(0);
    }
    await context.close();
  });

  for (const path of ["/", ...COMING.map((item) => `/job/${item.id}`)]) {
    test(`${path} passes the accessibility rules for WCAG 2.2 AA`, async ({
      page,
    }) => {
      await page.goto(path);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test("passes the accessibility rules at the end card, with the letter and Break it open", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await barButton(page, "Play").click();
    for (let index = 0; index < CAPTIONS.length; index += 1) {
      await page.clock.runFor(stepTime(index));
    }
    await expect(caption(page)).toHaveText(END);
    await stage(page).getByRole("button", { name: "Read the letter" }).click();
    await barButton(page, "Break it").click();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
    await context.close();
  });
});

// The fixes from the workstation's read of #85, direction/08, in its
// numbers.
test.describe("the second pass, fixed", () => {
  const scenePicture = (page: Page) => boxOf(page, "[data-scene]");
  const objects = (page: Page) =>
    stage(page)
      .locator("[data-object]")
      .evaluateAll((all) =>
        all
          .map((one) => {
            const box = one.getBoundingClientRect();
            let seen = 1;
            for (
              let at: Element | null = one;
              at !== null;
              at = at.parentElement
            ) {
              seen *= Number(getComputedStyle(at).opacity);
            }
            return { name: one.getAttribute("data-object"), box, seen };
          })
          .filter((one) => one.seen > 0.05),
      );
  const overlaps = (
    a: { x: number; y: number; width: number; height: number },
    b: { left: number; top: number; right: number; bottom: number },
  ) =>
    a.x < b.right - 1 &&
    b.left < a.x + a.width - 1 &&
    a.y < b.bottom - 1 &&
    b.top < a.y + a.height - 1;
  const playToEnd = async (page: Page) => {
    await barButton(page, "Play").click();
    for (let index = 0; index < CAPTIONS.length; index += 1) {
      await page.clock.runFor(stepTime(index));
    }
    await expect(caption(page)).toHaveText(END);
  };

  for (const size of [{ width: 1280, height: 900 }, PHONE]) {
    test(`1. at ${String(size.width)} wide, no end button sits on a drawn object`, async ({
      browser,
    }) => {
      const { context, page } = await still(browser, size);
      await playToEnd(page);
      const card = stage(page).locator("[data-end-card]");
      const buttons = await card.getByRole("button").all();
      expect(buttons.length).toBeGreaterThan(0);
      const drawn = await objects(page);
      const picture = await scenePicture(page);
      for (const button of buttons) {
        if (!(await button.isVisible())) continue;
        const box = await button.boundingBox();
        if (box === null) continue;
        for (const one of drawn) {
          const cut = {
            left: Math.max(one.box.left, picture.x),
            right: Math.min(one.box.right, picture.x + picture.width),
            top: Math.max(one.box.top, picture.y),
            bottom: Math.min(one.box.bottom, picture.y + picture.height),
          };
          if (cut.right <= cut.left || cut.bottom <= cut.top) continue;
          expect(overlaps(box, cut), String(one.name)).toBe(false);
        }
      }
      await context.close();
    });
  }

  test("1. in the wrong person, Play again sits on nothing drawn", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "wrong-person");
    await page.clock.runFor(
      beatTime("wrong-person", 0) + beatTime("wrong-person", 1),
    );
    const again = await stage(page)
      .locator("[data-end-card]")
      .getByRole("button", { name: "Play again" })
      .boundingBox();
    if (again === null) throw new Error("No Play again.");
    for (const one of await objects(page)) {
      expect(overlaps(again, one.box), String(one.name)).toBe(false);
    }
    await context.close();
  });

  test("2. on a wide screen, the end card's wide shot fills the width", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await playToEnd(page);
    const picture = await scenePicture(page);
    const desk = await boxOf(page, '[data-object="desk"]');
    const inbox = await boxOf(page, '[data-object="inbox"]');
    expect(desk.x - picture.x).toBeLessThan(picture.width * 0.12);
    expect(picture.x + picture.width - (inbox.x + inbox.width)).toBeLessThan(
      picture.width * 0.12,
    );
    expect(desk.x).toBeGreaterThanOrEqual(picture.x - 1);
    expect(inbox.x + inbox.width).toBeLessThanOrEqual(
      picture.x + picture.width + 1,
    );
    // The row sits in the middle of the height left above the buttons.
    const card = await boxOf(page, '[data-end-card] [data-action="replay"]');
    const top = Math.min(desk.y, inbox.y);
    const bottom = Math.max(desk.y + desk.height, inbox.y + inbox.height);
    const above = top - picture.y;
    const below = card.y - bottom;
    expect(below).toBeGreaterThan(0);
    expect(Math.abs(above - below)).toBeLessThan(picture.height * 0.2);
    await context.close();
  });

  test("2. on a phone, the end card keeps the last close shot, dimmed, with the buttons under it", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, PHONE);
    await dots(page).last().click();
    const close = await zoom(page);
    await page.clock.runFor(100);
    await barButton(page, "Play again").isVisible();
    await dots(page).nth(5).click();
    await barButton(page, "Play").click();
    await page.clock.runFor(stepTime(5) + stepTime(6));
    await expect(caption(page)).toHaveText(END);
    expect(await zoom(page)).toBeCloseTo(close, 2);
    const dim = await stage(page)
      .locator("[data-scene]")
      .evaluate((one) => Number(getComputedStyle(one).opacity));
    expect(dim).toBeLessThan(0.8);
    const picture = await boxOf(page, "[data-screen] .picture");
    const again = await stage(page)
      .locator("[data-end-card]")
      .getByRole("button", { name: "Play again" })
      .boundingBox();
    expect(again?.y ?? 0).toBeGreaterThanOrEqual(
      picture.y + picture.height - 1,
    );
    await context.close();
  });

  test("3. the tape has its own column, and never sits over the scene", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await dots(page).nth(3).click();
    const tapeBox = await boxOf(page, "[data-tape]");
    const scene = await scenePicture(page);
    expect(tapeBox.x).toBeGreaterThanOrEqual(scene.x + scene.width - 1);
    await barButton(page, "Hide the tape").click();
    const wider = await scenePicture(page);
    expect(wider.width).toBeGreaterThan(scene.width);
    await context.close();
  });

  test("4. the names of the ways out sit on plates, clear of the cable", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await dots(page).last().click();
    const cable = await boxOf(page, ".cable");
    for (const name of await stage(page).locator(".name").all()) {
      const box = await name.boundingBox();
      if (box === null) continue;
      const clear =
        box.y + box.height <= cable.y + 1 ||
        box.y >= cable.y + cable.height - 1;
      expect(clear, (await name.textContent()) ?? "").toBe(true);
    }
    await context.close();
  });

  test("4. the camera comes in on the way out: the three objects fill the middle", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await dots(page).last().click();
    const picture = await scenePicture(page);
    const mailbox = await boxOf(page, '[data-object="mailbox"]');
    const inbox = await boxOf(page, '[data-object="inbox"]');
    expect(inbox.x + inbox.width - mailbox.x).toBeGreaterThan(
      picture.width * 0.45,
    );
    await context.close();
  });

  test("4. on a phone, Mail, Fax, and Email show at beat 7 only, and go once it is sent", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, PHONE);
    const ways = stage(page).getByRole("group", { name: "Send it" });
    await dots(page).nth(5).click();
    await expect(ways).toBeHidden();
    // Play from a step plays the next one at once.
    await barButton(page, "Play").click();
    await expect(caption(page)).toHaveText(CAPTIONS[6] ?? "");
    await expect(ways).toBeVisible();
    await page.clock.runFor(stepTime(6));
    await expect(caption(page)).toHaveText(END);
    await expect(ways).toBeHidden();
    await context.close();
  });

  test("5. the hand is drawn as a hand: a finger to press, and a pen to sign", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await expect(stage(page).locator('[data-part="hand"] .finger')).toHaveCount(
      1,
    );
    await expect(
      stage(page).locator('[data-part="hand2"] .pen-body'),
    ).toHaveCount(1);
    await expect(
      stage(page).locator('[data-part="guest"] .guest-hand'),
    ).toHaveCount(1);
    await context.close();
  });

  test("6. the stamp arm and the clock ring hide until a trouble uses them", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    for (let index = 0; index < CAPTIONS.length; index += 1) {
      await dots(page).nth(index).click();
      expect(await opacity(page, "stamp"), String(index)).toBe(0);
      expect(await opacity(page, "ring-track"), String(index)).toBe(0);
    }
    await context.close();
  });

  test("7. the wrong person holds one shot with the desk, its barrier, and the sleeping robot whole", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "wrong-person");
    await page.clock.runFor(beatTime("wrong-person", 0));
    await expect(caption(page)).toHaveText(
      "The platform says no. The agent is never asked.",
    );
    const picture = await scenePicture(page);
    for (const selector of [
      '[data-part="guest"]',
      '[data-part="barrier"]',
      '[data-object="worker"]',
    ]) {
      expect(inside(await boxOf(page, selector), picture), selector).toBe(true);
    }
    await context.close();
  });

  test("8. on a wide screen, the alert devices sit in the top third, readable, and clear of the stuck slip", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await breakIt(page, "ehr-slow");
    await page.clock.runFor(stepTime(0) + beatTime("ehr-slow", 0));
    const picture = await scenePicture(page);
    const slip = await boxOf(page, '[data-part="slip"]');
    for (const way of ["slack", "email", "text"]) {
      const box = await boxOf(page, `[data-alert="${way}"]`);
      expect(box.width, way).toBeGreaterThan(picture.width * 0.14);
      expect(box.y + box.height, way).toBeLessThanOrEqual(
        picture.y + picture.height / 3 + 2,
      );
      expect(inside(box, picture), way).toBe(true);
      const clear =
        box.x + box.width <= slip.x ||
        slip.x + slip.width <= box.x ||
        box.y + box.height <= slip.y ||
        slip.y + slip.height <= box.y;
      expect(clear, way).toBe(true);
    }
    await context.close();
  });

  for (const size of [{ width: 1280, height: 900 }, PHONE]) {
    test(`9. at ${String(size.width)} wide, no word in the scene is half cut by the edge, at any step`, async ({
      browser,
    }) => {
      const { context, page } = await still(browser, size);
      for (let index = 0; index < CAPTIONS.length; index += 1) {
        await dots(page).nth(index).click();
        const cut = await stage(page)
          .locator("[data-scene]")
          .evaluate((scene) => {
            const picture = scene.getBoundingClientRect();
            const words = [...scene.querySelectorAll("text")];
            return words
              .filter((one) => {
                let seen = 1;
                for (
                  let at: Element | null = one;
                  at !== null;
                  at = at.parentElement
                ) {
                  seen *= Number(getComputedStyle(at).opacity);
                }
                return seen > 0.3 && one.textContent.trim() !== "";
              })
              .filter((one) => {
                const box = one.getBoundingClientRect();
                const inside =
                  box.left >= picture.left - 1 &&
                  box.right <= picture.right + 1 &&
                  box.top >= picture.top - 1 &&
                  box.bottom <= picture.bottom + 1;
                const outside =
                  box.right <= picture.left + 1 ||
                  box.left >= picture.right - 1 ||
                  box.bottom <= picture.top + 1 ||
                  box.top >= picture.bottom - 1;
                return !inside && !outside;
              })
              .map((one) => one.textContent);
          });
        expect(cut, `step ${String(index + 1)}`).toEqual([]);
      }
      await context.close();
    });
  }

  test("11. no text on the page is under 12 pixels, on a phone", async ({
    browser,
  }) => {
    const { context, page } = await still(browser, PHONE);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((one) => !(one instanceof SVGElement))
        .filter((one) =>
          [...one.childNodes].some(
            (node) =>
              node.nodeType === Node.TEXT_NODE &&
              (node.textContent ?? "").trim() !== "",
          ),
        )
        .filter((one) => (one as HTMLElement).offsetParent !== null)
        .filter((one) => Number.parseFloat(getComputedStyle(one).fontSize) < 12)
        .map((one) => one.textContent.trim().slice(0, 40)),
    );
    expect(small).toEqual([]);
    await context.close();
  });

  test("12. the tape is a strip of paper in a dark column, only as long as its lines, with a torn foot", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    const column = stage(page).locator("[data-tape]");
    const paper = column.locator("ol");
    expect(
      await column.evaluate((one) => getComputedStyle(one).backgroundColor),
    ).not.toBe("rgb(255, 255, 255)");
    await dots(page).nth(0).click();
    const one = await paper.boundingBox();
    await dots(page).nth(3).click();
    const four = await paper.boundingBox();
    const tall = await column.boundingBox();
    expect(four?.height ?? 0).toBeGreaterThan((one?.height ?? 0) + 30);
    expect(four?.height ?? 0).toBeLessThan((tall?.height ?? 0) * 0.6);
    expect(four?.y).toBeCloseTo(one?.y ?? 0, 0);
    const foot = await paper.evaluate(
      (one) => getComputedStyle(one, "::after").content,
    );
    expect(foot).not.toBe("none");
    await context.close();
  });

  test("13. the letter's tag sits centred over the letter, clear of Read the letter", async ({
    browser,
  }) => {
    const { context, page } = await still(browser);
    await dots(page).nth(4).click();
    const tag = await boxOf(page, '[data-part="tag-waiting"]');
    const sheet = await boxOf(page, '[data-part="letterform"] rect');
    const read = await boxOf(page, '[data-action="read"]');
    expect(
      Math.abs(tag.x + tag.width / 2 - (sheet.x + sheet.width / 2)),
    ).toBeLessThan(3);
    const clear =
      tag.x + tag.width <= read.x ||
      read.x + read.width <= tag.x ||
      tag.y + tag.height <= read.y ||
      read.y + read.height <= tag.y;
    expect(clear).toBe(true);
    await context.close();
  });
});

// Each job drawn from the kit lives in its own folder, and the browser
// loads its script only on its own page. So the home page carries no
// job's script, and a new job adds nothing to any other page.
test.describe("the scripts each page loads", () => {
  /** Every script a page loads, as text. */
  async function scriptsOn(browser: Browser, path: string): Promise<string[]> {
    const context = await browser.newContext();
    const page = await context.newPage();
    const bodies: Promise<string>[] = [];
    page.on("response", (response) => {
      if (response.request().resourceType() === "script") {
        bodies.push(response.text());
      }
    });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const texts = await Promise.all(bodies);
    await context.close();
    return texts;
  }

  for (const job of DRAWN_FOLDERS) {
    test(`only /job/${job.id} loads that job's own script`, async ({
      browser,
    }) => {
      // Its first caption is in its own script, and in no shared one.
      const mark = job.script.beats.at(0)?.caption ?? "";
      expect(mark.length).toBeGreaterThan(5);
      const own = await scriptsOn(browser, `/job/${job.id}`);
      expect(own.some((text) => text.includes(mark))).toBe(true);
      const others = [
        "/",
        ...ITEMS.filter((item) => item.id !== job.id).map(
          (item) => `/job/${item.id}`,
        ),
      ];
      for (const path of others) {
        const texts = await scriptsOn(browser, path);
        expect(texts.length, path).toBeGreaterThan(0);
        expect(
          texts.some((text) => text.includes(mark)),
          path,
        ).toBe(false);
      }
    });
  }
});
