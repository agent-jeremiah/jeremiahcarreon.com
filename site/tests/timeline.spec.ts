import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The front page as the real site builds it. Until real entries come, its
// only events are the four work entries in the resume file. This test
// reads that file itself, so the page and the test can't share a mistake.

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

  test("links to no old page but the resume", async ({ page }) => {
    await page.goto("/");
    const inside = await page
      .getByRole("main")
      .getByRole("link")
      .evaluateAll((links) =>
        links
          .map((link) => link.getAttribute("href") ?? "")
          .filter((href) => href.startsWith("/")),
      );
    expect(inside.length).toBeGreaterThan(0);
    for (const href of inside) expect(href).toBe("/resume");
  });
});

test.describe("the timeline, from the resume", () => {
  test("holds each work entry's start, position, and company, oldest first, in the HTML", async ({
    request,
    page,
  }) => {
    const html = await (await request.get("/")).text();
    const order = [...html.matchAll(/data-event="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(order).toEqual(jobs.map(slugOf));
    await page.goto("/");
    for (const [at, job] of jobs.entries()) {
      const event = events(page).nth(at);
      await expect(event).toHaveAttribute("id", slugOf(job));
      await expect(event.locator(".tl-when")).toHaveText(whenOf(job));
      await expect(event.getByRole("heading", { level: 3 })).toHaveText(
        job.position,
      );
      await expect(event.locator(".tl-summary")).toHaveText(job.name);
      await expect(
        event.getByRole("link", { name: "Resume", exact: true }),
      ).toHaveAttribute("href", "/resume");
      await expect(
        event.getByRole("link", { name: "Read the full story" }),
      ).toHaveCount(0);
    }
  });

  test("labels each year on the line, with one break where years are skipped", async ({
    page,
  }) => {
    await page.goto("/");
    const years = [...new Set(jobs.map((job) => job.startDate.slice(0, 4)))];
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
    const years = [...new Set(jobs.map((job) => job.startDate.slice(0, 4)))];
    await expect(nav.getByRole("link")).toHaveText([...years, "Newest"]);
    const newest = jobs.at(-1);
    if (!newest) throw new Error("no work entry");
    await nav.getByRole("link", { name: "Newest" }).click();
    await expect(page).toHaveURL(new RegExp(`#${slugOf(newest)}$`));
    await expect(page.locator(`#${slugOf(newest)}`)).toBeInViewport();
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
    expect(count).toBe(jobs.length);
    for (let at = 0; at < count; at++) {
      await events(page).nth(at).scrollIntoViewIfNeeded();
      await expect(events(page).nth(at)).toHaveCSS("opacity", "1");
    }
    await page
      .getByRole("navigation", { name: "Jump to a year" })
      .getByRole("link", { name: "Newest" })
      .click();
    await expect(page).toHaveURL(/#work-/);
    await events(page)
      .first()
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
  test("is XML that names the site, with no item until a post exists", async ({
    request,
  }) => {
    const response = await request.get("/feed.xml");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/xml/);
    const xml = await response.text();
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss /);
    expect(xml).toContain(`<title>${resume.basics.name}</title>`);
    expect(xml).toContain("<link>https://jeremiahcarreon.com/</link>");
    expect(xml).not.toContain("<item>");
  });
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
    expect(files.filter((name) => name.startsWith("posts"))).toEqual([]);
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
