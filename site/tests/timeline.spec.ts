import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The front page as the real site builds it. Its events are the posts in
// site/src/content/posts and a marker for the start of each job in the
// resume file. This test reads those files itself, and sorts them itself,
// so the page and the test can't share a mistake.

interface Job {
  name: string;
  position: string;
  startDate: string;
}
interface ResumeFile {
  basics: {
    name: string;
    label: string;
    email: string;
    profiles: { network: string; url: string }[];
  };
  work: Job[];
}

const repo = join(import.meta.dirname, "..", "..");
const resume = JSON.parse(
  readFileSync(join(repo, "data", "resume.json"), "utf8"),
) as ResumeFile;
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const jobs = [...resume.work].sort((a, b) =>
  a.startDate.localeCompare(b.startDate),
);
const slugOf = (job: Job) => `work-${job.startDate}`;
const whenOf = (job: Job) => {
  const [year = "", month = ""] = job.startDate.split("-");
  return `${MONTHS[Number(month) - 1] ?? ""} ${year}`;
};

/** One event as the page should show it. */
interface Expected {
  slug: string;
  /** The date that sorts it, as YYYY-MM-DD. */
  date: string;
  when: string;
  title: string;
  summary: string;
  /** A post's own page. A marker has none. */
  page: string | undefined;
  /** A work marker links to the resume. */
  work: boolean;
  /** Waits for its final yes, so the feed leaves it out. */
  review: boolean;
}

/**
 * The front matter and body of one post file. The values are written in
 * double quotes, as JSON writes them, or bare for a date or a yes or no.
 */
function readPost(file: string): Expected | undefined {
  const text = readFileSync(join(postsFolder, file), "utf8");
  const [, head = "", body = ""] =
    /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text) ?? [];
  const fields = new Map<string, string>();
  for (const line of head.split("\n")) {
    const [, key = "", raw = ""] = /^([a-z]+): (.*)$/.exec(line) ?? [];
    fields.set(key, raw.startsWith('"') ? (JSON.parse(raw) as string) : raw);
  }
  if (fields.get("draft") === "true") return undefined;
  const slug = file.slice(0, -".md".length);
  return {
    slug,
    date: fields.get("date") ?? "",
    when: fields.get("when") ?? "",
    title: fields.get("title") ?? "",
    summary: fields.get("summary") ?? "",
    page: body.trim() === "" ? undefined : `/posts/${slug}`,
    work: false,
    review: fields.get("review") === "true",
  };
}

const postsFolder = join(repo, "site", "src", "content", "posts");
const posts = readdirSync(postsFolder)
  .filter((file) => file.endsWith(".md"))
  .flatMap((file) => readPost(file) ?? []);

/** Every event, oldest first. Two on the same day go in the order of their names. */
const timeline: Expected[] = [
  ...posts,
  ...jobs.map((job) => ({
    slug: slugOf(job),
    date: `${job.startDate}-01`,
    when: whenOf(job),
    title: job.position,
    summary: job.name,
    page: undefined,
    work: true,
    review: false,
  })),
].sort(
  (a, b) =>
    a.date.localeCompare(b.date) ||
    (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
);
const pages = timeline.flatMap((event) =>
  event.page ? [{ ...event, page: event.page }] : [],
);
const years = [...new Set(timeline.map((event) => event.date.slice(0, 4)))];

const events = (page: Page) => page.locator("[data-event]");

/** Scrolls to the foot of the page, and waits two frames for the script to draw. */
async function toTheBottom(page: Page): Promise<void> {
  await page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    for (let frame = 0; frame < 2; frame++) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  });
}

test.describe("the front page's top", () => {
  test("gives my name, my one line, and the four ways to reach me, all from the resume file", async ({
    page,
  }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(
      resume.basics.name,
    );
    await expect(main.getByText(resume.basics.label)).toBeVisible();
    const top = main.locator("[data-top]");
    await expect(
      top.getByRole("link", { name: "Resume", exact: true }),
    ).toHaveAttribute("href", "/resume");
    for (const profile of resume.basics.profiles) {
      await expect(
        top.getByRole("link", { name: profile.network, exact: true }),
      ).toHaveAttribute("href", profile.url);
    }
    await expect(
      top.getByRole("link", { name: resume.basics.email }),
    ).toHaveAttribute("href", `mailto:${resume.basics.email}`);
  });

  test("links to no old page, only to the resume and to the posts", async ({
    page,
  }) => {
    await page.goto("/");
    const inside = await page
      .getByRole("main")
      .getByRole("link")
      .evaluateAll((links) =>
        links
          .map((link) => link.getAttribute("href") ?? "")
          .filter((href) => href.startsWith("/")),
      );
    expect(inside).toContain("/resume");
    const allowed = new Set(["/resume", ...pages.map((post) => post.page)]);
    for (const href of inside) expect(allowed.has(href), href).toBe(true);
  });
});

test.describe("the timeline, from the posts and the resume", () => {
  test("the test finds the posts and the work entries", () => {
    expect(jobs.length).toBeGreaterThan(0);
    expect(posts.length).toBeGreaterThan(0);
    for (const post of posts) {
      expect(post.date, post.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(post.title, post.slug).not.toBe("");
      expect(post.summary, post.slug).not.toBe("");
    }
  });

  test("holds each event, oldest first, in the HTML, with its when, title, summary, and link", async ({
    request,
    page,
  }) => {
    const html = await (await request.get("/")).text();
    const order = [...html.matchAll(/data-event="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(order).toEqual(timeline.map((event) => event.slug));
    await page.goto("/");
    for (const [at, expected] of timeline.entries()) {
      const event = events(page).nth(at);
      await expect(event).toHaveAttribute("id", expected.slug);
      await expect(event.locator(".tl-when")).toHaveText(expected.when);
      await expect(event.getByRole("heading", { level: 3 })).toHaveText(
        expected.title,
      );
      await expect(event.locator(".tl-summary")).toHaveText(expected.summary);
      const story = event.getByRole("link", { name: "Read the full story" });
      const resumeLink = event.getByRole("link", {
        name: "Resume",
        exact: true,
      });
      if (expected.page) {
        await expect(story).toHaveAttribute("href", expected.page);
      } else {
        await expect(story).toHaveCount(0);
      }
      if (expected.work) {
        await expect(resumeLink).toHaveAttribute("href", "/resume");
      } else {
        await expect(resumeLink).toHaveCount(0);
      }
      await expect(event.getByRole("link")).toHaveCount(
        expected.page || expected.work ? 1 : 0,
      );
    }
  });

  test("labels each year on the line, with one break where years are skipped", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("[data-year]")).toHaveText(years);
    const gaps = await page
      .locator("[data-year]")
      .evaluateAll((rows) => rows.map((row) => row.hasAttribute("data-gap")));
    expect(gaps).toEqual(
      years.map((year, at) =>
        at === 0 ? false : Number(year) - Number(years[at - 1]) > 1,
      ),
    );
    expect(gaps.filter(Boolean).length).toBeGreaterThan(0);
  });

  test("lets a reader jump to a year, and to the newest event", async ({
    page,
  }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Jump to a year" });
    await expect(nav.getByRole("link")).toHaveText([...years, "Newest"]);
    const newest = timeline.at(-1);
    if (!newest) throw new Error("no event");
    await nav.getByRole("link", { name: "Newest" }).click();
    await expect(page).toHaveURL(new RegExp(`#${newest.slug}$`));
    await expect(page.locator(`#${newest.slug}`)).toBeInViewport();
  });

  test("an event's anchor scrolls to it", async ({ page }) => {
    const job = jobs[1];
    await page.setViewportSize({ width: 390, height: 500 });
    await page.goto(`/#${slugOf(job)}`);
    await expect(page.locator(`#${slugOf(job)}`)).toBeInViewport();
    await expect(page.locator(`#${slugOf(job)}`)).toHaveCSS("opacity", "1");
  });
});

test.describe("the line's shape", () => {
  test("on a wide screen it runs down the middle, and events take turns left and right", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const line = await page.locator("[data-line]").boundingBox();
    if (!line) throw new Error("no line");
    const middle = line.x + line.width / 2;
    const viewport = 1440;
    expect(Math.abs(middle - viewport / 2)).toBeLessThan(40);
    const sides = await events(page).evaluateAll(
      (all, at) =>
        all.map((event) => {
          const box = event
            .querySelector(".tl-card")
            ?.getBoundingClientRect() ?? { left: 0, right: 0 };
          if (box.right <= at) return "left";
          if (box.left >= at) return "right";
          return "across";
        }),
      middle,
    );
    expect(sides).toEqual(
      sides.map((_, at) => (at % 2 === 0 ? "left" : "right")),
    );
  });

  test("on a phone it sits at the left, with every event to its right", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const line = await page.locator("[data-line]").boundingBox();
    if (!line) throw new Error("no line");
    expect(line.x).toBeLessThan(60);
    const lefts = await events(page).evaluateAll((all) =>
      all.map(
        (event) =>
          event.querySelector(".tl-card")?.getBoundingClientRect().left ?? 0,
      ),
    );
    for (const left of lefts) expect(left).toBeGreaterThan(line.x + line.width);
  });

  for (const width of [320, 390, 1440]) {
    test(`fits a screen ${String(width)} pixels wide and passes the accessibility rules`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
});

test.describe("motion", () => {
  // A short screen, so some events start below it.
  const SHORT = { width: 390, height: 480 };

  test("an event below the screen fades in once it is scrolled to, and stays", async ({
    page,
  }) => {
    await page.setViewportSize(SHORT);
    await page.goto("/");
    const last = events(page).last();
    await expect(last).toHaveCSS("opacity", "0");
    await last.scrollIntoViewIfNeeded();
    await expect(last).toHaveCSS("opacity", "1");
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await expect(last).toHaveCSS("opacity", "1");
  });

  test("nothing on the first screen is ever hidden", async ({ page }) => {
    await page.setViewportSize(SHORT);
    await page.goto("/");
    const hidden = await events(page).evaluateAll(
      (all) =>
        all
          .filter((event) => event.getBoundingClientRect().top < innerHeight)
          .filter((event) => getComputedStyle(event).opacity !== "1").length,
    );
    expect(hidden).toBe(0);
  });

  test("the line fills down to where the reader is", async ({ page }) => {
    await page.setViewportSize(SHORT);
    await page.goto("/");
    const filled = () =>
      page.locator("[data-fill]").evaluate((fill) => {
        const line = fill.parentElement?.getBoundingClientRect();
        const box = fill.getBoundingClientRect();
        return line && line.height > 0 ? box.height / line.height : -1;
      });
    const atTop = await filled();
    await toTheBottom(page);
    await expect.poll(filled).toBeGreaterThan(atTop);
    expect(atTop).toBeLessThan(1);
  });

  test("with reduced motion set, nothing moves and everything shows", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      reducedMotion: "reduce",
      viewport: SHORT,
    });
    const page = await context.newPage();
    await page.goto("/");
    const states = await events(page).evaluateAll((all) =>
      all.map((event) => {
        const style = getComputedStyle(event);
        return [style.opacity, style.transform, style.transitionDuration];
      }),
    );
    for (const [opacity, transform, duration] of states) {
      expect(opacity).toBe("1");
      expect(transform).toBe("none");
      expect(duration).toBe("0s");
    }
    const fill = await page
      .locator("[data-fill]")
      .evaluate((element) => getComputedStyle(element).transform);
    expect(fill).toBe("none");
    await toTheBottom(page);
    expect(
      await page
        .locator("[data-fill]")
        .evaluate((element) => getComputedStyle(element).transform),
    ).toBe("none");
    await context.close();
  });

  test("with JavaScript off, every event shows and every link works", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: SHORT,
    });
    const page = await context.newPage();
    await page.goto("/");
    const count = await events(page).count();
    expect(count).toBe(timeline.length);
    for (let at = 0; at < count; at++) {
      await events(page).nth(at).scrollIntoViewIfNeeded();
      await expect(events(page).nth(at)).toHaveCSS("opacity", "1");
    }
    const newest = timeline.at(-1);
    if (!newest) throw new Error("no event");
    await page
      .getByRole("navigation", { name: "Jump to a year" })
      .getByRole("link", { name: "Newest" })
      .click();
    await expect(page).toHaveURL(new RegExp(`#${newest.slug}$`));
    const firstPost = pages[0];
    await page
      .locator(`#${firstPost.slug}`)
      .getByRole("link", { name: "Read the full story" })
      .click();
    await expect(page).toHaveURL(new RegExp(`${firstPost.page}$`));
    await page.goto("/");
    await page
      .locator(`#${slugOf(jobs[0])}`)
      .getByRole("link", { name: "Resume", exact: true })
      .click();
    await expect(page).toHaveURL(/\/resume$/);
    await context.close();
  });
});

test.describe("the feed's link", () => {
  test("the front page offers the feed to feed readers", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.locator('link[rel="alternate"][type="application/rss+xml"]'),
    ).toHaveAttribute("href", "/feed.xml");
  });
});

test.describe("the feed", () => {
  test("is XML that names the site, with an item for each post that has its final yes, newest first", async ({
    request,
  }) => {
    const response = await request.get("/feed.xml");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/xml/);
    const xml = await response.text();
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss /);
    expect(xml).toContain(`<title>${resume.basics.name}</title>`);
    expect(xml).toContain("<link>https://jeremiahcarreon.com/</link>");
    const items = [...xml.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>/g)].map(
      (match) => new URL(match[1]).pathname,
    );
    expect(items).toEqual(
      pages
        .filter((post) => !post.review)
        .map((post) => post.page)
        .reverse(),
    );
    for (const post of pages.filter((each) => each.review)) {
      expect(xml).not.toContain(post.page);
    }
  });
});

test.describe("the post pages", () => {
  test("Earlier and Later walk every post in order, from the first to the last and back", async ({
    page,
  }) => {
    expect(pages.length).toBeGreaterThan(1);
    const first = pages[0];
    await page.goto(first.page);
    await expect(page.getByRole("link", { name: /^Earlier/ })).toHaveCount(0);
    for (const next of pages.slice(1)) {
      await page.getByRole("link", { name: /^Later/ }).click();
      await expect(page).toHaveURL(new RegExp(`${next.page}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        next.title,
      );
    }
    await expect(page.getByRole("link", { name: /^Later/ })).toHaveCount(0);
    for (const back of pages.slice(0, -1).reverse()) {
      await page.getByRole("link", { name: /^Earlier/ }).click();
      await expect(page).toHaveURL(new RegExp(`${back.page}$`));
    }
  });

  test("a diff shows its added and removed lines each in a color of its own", async ({
    page,
  }) => {
    let diffs = 0;
    for (const post of pages) {
      await page.goto(post.page);
      const colors = await page.evaluate(() =>
        [...document.querySelectorAll(".prose pre.language-diff")].map(
          (pre) => {
            const of = (selector: string) =>
              [...pre.querySelectorAll(selector)].map(
                (token) => getComputedStyle(token).color,
              );
            return {
              plain: getComputedStyle(pre).color,
              added: of(".token.inserted"),
              removed: of(".token.deleted"),
            };
          },
        ),
      );
      for (const { plain, added, removed } of colors) {
        diffs++;
        expect(added.length + removed.length, post.slug).toBeGreaterThan(0);
        for (const color of added) {
          expect(color, post.slug).not.toBe(plain);
          for (const other of removed) expect(color, post.slug).not.toBe(other);
        }
        for (const color of removed) expect(color, post.slug).not.toBe(plain);
      }
    }
    expect(diffs).toBeGreaterThan(0);
  });

  // A post in review is not in the sitemap, so the checks that walk the
  // sitemap never reach it. This one walks every post.
  for (const width of [320, 390]) {
    test(`every post fits a screen ${String(width)} pixels wide, with code scrolling in its own box, styled tables, and the accessibility rules`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const post of pages) {
        await page.goto(post.page);
        const fit = await page.evaluate(() => {
          const column =
            document.querySelector(".prose")?.getBoundingClientRect().right ??
            0;
          const boxes = [
            ...document.querySelectorAll<HTMLElement>(".prose :is(pre, table)"),
          ];
          // A code block that is wider than its box scrolls, and a reader
          // with a keyboard can reach it to scroll it.
          const stuck = [
            ...document.querySelectorAll<HTMLElement>(".prose pre"),
          ].filter(
            (pre) =>
              pre.scrollWidth > pre.clientWidth &&
              (getComputedStyle(pre).overflowX !== "auto" || pre.tabIndex < 0),
          ).length;
          // Every table cell has room around its words and a rule below.
          const bare = [
            ...document.querySelectorAll<HTMLElement>(".prose :is(th, td)"),
          ].filter((cell) => {
            const style = getComputedStyle(cell);
            return (
              parseFloat(style.paddingLeft) < 4 ||
              parseFloat(style.borderBottomWidth) < 1
            );
          }).length;
          return {
            overflow:
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
            outside: boxes.filter(
              (box) => box.getBoundingClientRect().right > column + 1,
            ).length,
            stuck,
            bare,
          };
        });
        expect(fit, post.slug).toEqual({
          overflow: 0,
          outside: 0,
          stuck: 0,
          bare: 0,
        });
        if (width === 390) {
          const results = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(results.violations, post.slug).toEqual([]);
        }
      }
    });
  }
});

test.describe("the fixtures", () => {
  // Every fake entry's name and title, read from the fixture files.
  const folder = join(import.meta.dirname, "fixtures", "timeline");
  const fixtures = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .map((name) => {
      const text = readFileSync(join(folder, name), "utf8");
      const slug = name.slice(name.lastIndexOf("/") + 1, -".md".length);
      const title = /^title: (.+)$/m.exec(text)?.[1] ?? "";
      return { slug, title };
    });
  const built = join(import.meta.dirname, "..", "dist");
  const TEXT = /\.(html|xml|txt|json|js|css)$/;

  test("the test finds them", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(6);
    for (const fixture of fixtures) expect(fixture.title).not.toBe("");
  });

  test("never reach the built site: no page, and no word of them in any file", () => {
    const files = readdirSync(built, { recursive: true, encoding: "utf8" });
    for (const fixture of fixtures) {
      expect(files).not.toContain(`posts/${fixture.slug}.html`);
    }
    for (const name of files.filter((each) => TEXT.test(each))) {
      const text = readFileSync(join(built, name), "utf8");
      expect(text, name).not.toMatch(/fixture-|Fixture /);
      for (const fixture of fixtures) {
        expect(text, name).not.toContain(fixture.title);
      }
    }
  });

  test("have no address on the served site", async ({ request }) => {
    for (const fixture of fixtures) {
      const response = await request.get(`/posts/${fixture.slug}`);
      expect(response.status(), fixture.slug).toBe(404);
    }
  });
});
