import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";
import { buildItems } from "../src/data/build-items";
import { DRAWN, DRAWN_FOLDERS, stepOf } from "./folders";

// When someone pastes this site's address into LinkedIn, Slack, or a
// chat, the app shows a title, a line of text, and a picture. These tests
// check what each page offers for that. They also check that each picture
// is what it claims to be: a photo of one page on this site.
//
// The pictures are printed after the build, by `pnpm run print`. Run that
// before these tests.

const site = "https://jeremiahcarreon.com";
const WIDTH = 1200;
const HEIGHT = 627;
// LinkedIn's help page on sharing: "Max file size: 5 MB".
const LINKEDIN_LIMIT = 5_000_000;

const NAME = "Jeremiah Carreon";
const HOST = "jeremiahcarreon.com";
const homeAlt =
  "A monitor with the robot at work, at the step where the agent picks the fields the letter needs. Jeremiah Carreon. Roles: Senior full-stack engineer, Forward deployed engineer, AI or solutions engineer. Southern California. Pacific time. Remote. Full time or contract. jeremiahcarreon.com";
const priorAuthAlt =
  "A monitor playing the Prior authorization letters scene, at the step where it drafts the letter to the health plan. Prior authorization letters. Jeremiah Carreon. jeremiahcarreon.com";

const titleOf = (id: string) =>
  buildItems.find((item) => item.id === id)?.title ?? "";
const lowerFirst = (text: string) =>
  text.charAt(0).toLowerCase() + text.slice(1);

// Each picture, the page it is a photo of, and the words for it. The home
// page's comes first, then prior authorization's. Each job drawn from the
// kit, and switched on, has one too, stopped at the step its folder names.
// Its own browser test, in its folder, checks its words as written.
const pictures = [
  {
    path: "/link-preview.png",
    page: "/link-preview",
    screen: "/link-preview/screen/home.png",
    alt: homeAlt,
    from: "/job/prior-authorization",
    step: {
      number: 4,
      caption: "The agent picks the fields the letter needs.",
    },
  },
  {
    path: "/link-preview/prior-authorization.png",
    page: "/link-preview/prior-authorization",
    screen: "/link-preview/screen/prior-authorization.png",
    alt: priorAuthAlt,
    from: "/job/prior-authorization",
    step: { number: 5, caption: "It drafts the letter to the health plan." },
  },
  ...DRAWN_FOLDERS.map((job) => {
    const step = stepOf(job, job.preview);
    const title = titleOf(job.id);
    return {
      path: `/link-preview/${job.id}.png`,
      page: `/link-preview/${job.id}`,
      screen: `/link-preview/screen/${job.id}.png`,
      alt: `A monitor playing the ${title} scene, at the step where ${lowerFirst(step.caption)} ${title}. ${NAME}. ${HOST}`,
      from: `/job/${job.id}`,
      step,
    };
  }),
];

/** The picture a listed page should name: its job's own, or the home one. */
const expectedPicture = (path: string) =>
  pictures.slice(1).find((one) => one.from === path) ?? pictures[0];

/** The jobs with no scene yet, so their pages use the home page's picture. */
const COMING = buildItems.filter(
  (item) => item.id !== "prior-authorization" && !DRAWN.has(item.id),
);

/** Every value a page gives for one preview tag. A tag given twice has two. */
const tag = (page: Page, name: string) =>
  page
    .locator(`meta[property="${name}"], meta[name="${name}"]`)
    .evaluateAll((tags) => tags.map((item) => item.getAttribute("content")));

/** The pages a visitor can be sent to: the ones the sitemap lists. */
async function listedPaths(request: APIRequestContext): Promise<string[]> {
  const xml = await (await request.get("/sitemap.xml")).text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1]).pathname,
  );
}

test.describe("the pages the sitemap lists", () => {
  test("include the home page, the short version, and every job, so the tests below have pages to check", async ({
    request,
  }) => {
    const paths = await listedPaths(request);
    expect(paths).toContain("/");
    expect(paths).toContain("/short");
    expect(paths).toContain("/job/prior-authorization");
    for (const id of DRAWN) expect(paths).toContain(`/job/${id}`);
    expect(paths.filter((path) => path.startsWith("/job/"))).toHaveLength(9);
  });

  test("each offer their own title and description", async ({
    page,
    request,
  }) => {
    for (const path of await listedPaths(request)) {
      await page.goto(path);
      const title = await page.title();
      const description = await page
        .locator('meta[name="description"]')
        .getAttribute("content");
      expect(title, path).not.toBe("");
      expect(description, path).not.toBeNull();
      expect(await tag(page, "og:title"), path).toEqual([title]);
      expect(await tag(page, "og:description"), path).toEqual([description]);
    }
  });

  test("no two share a title or a description", async ({ page, request }) => {
    const titles: string[] = [];
    const descriptions: string[] = [];
    const paths = await listedPaths(request);
    for (const path of paths) {
      await page.goto(path);
      titles.push(await page.title());
      descriptions.push(
        (await page
          .locator('meta[name="description"]')
          .getAttribute("content")) ?? "",
      );
    }
    expect(new Set(titles).size).toBe(paths.length);
    expect(new Set(descriptions).size).toBe(paths.length);
  });

  test("a job with no line and no scene says its scene is being drawn, and asks no one to press play", async ({
    page,
  }) => {
    const quiet = COMING.filter((item) => item.text === undefined);
    for (const item of quiet) {
      await page.goto(`/job/${item.id}`);
      const description = await page
        .locator('meta[name="description"]')
        .getAttribute("content");
      expect(description, item.id).toBe(
        `${item.title}, one of the jobs ${NAME} builds. Its scene is being drawn.`,
      );
    }
  });

  test("each give their one true address", async ({ page, request }) => {
    for (const path of await listedPaths(request)) {
      await page.goto(path);
      const canonical = await page
        .locator('link[rel="canonical"]')
        .getAttribute("href");
      expect(canonical, path).toBe(`${site}${path}`);
      expect(await tag(page, "og:url"), path).toEqual([canonical]);
    }
  });

  test("each point at their own picture, by its full address, and give its size", async ({
    page,
    request,
  }) => {
    for (const path of await listedPaths(request)) {
      await page.goto(path);
      expect(await tag(page, "og:image"), path).toEqual([
        `${site}${expectedPicture(path).path}`,
      ]);
      expect(await tag(page, "og:image:type"), path).toEqual(["image/png"]);
      expect(await tag(page, "og:image:width"), path).toEqual(["1200"]);
      expect(await tag(page, "og:image:height"), path).toEqual(["627"]);
    }
  });

  test("the prior authorization job names its own picture, and a job with no scene names the home page's", async ({
    page,
  }) => {
    await page.goto("/job/prior-authorization");
    expect(await tag(page, "og:image")).toEqual([
      `${site}/link-preview/prior-authorization.png`,
    ]);
    for (const item of COMING) {
      await page.goto(`/job/${item.id}`);
      expect(await tag(page, "og:image"), item.id).toEqual([
        `${site}/link-preview.png`,
      ]);
    }
    await page.goto("/");
    expect(await tag(page, "og:image")).toEqual([`${site}/link-preview.png`]);
  });

  test("each say in words what their picture shows", async ({
    page,
    request,
  }) => {
    for (const path of await listedPaths(request)) {
      await page.goto(path);
      expect(await tag(page, "og:image:alt"), path).toEqual([
        expectedPicture(path).alt,
      ]);
    }
  });

  test("each ask for the wide picture layout", async ({ page, request }) => {
    for (const path of await listedPaths(request)) {
      await page.goto(path);
      expect(await tag(page, "og:type"), path).toEqual(["website"]);
      expect(await tag(page, "twitter:card"), path).toEqual([
        "summary_large_image",
      ]);
    }
  });

  test("each carry the tags in the page as it is sent, where an app that runs no script can read them", async ({
    request,
  }) => {
    for (const path of await listedPaths(request)) {
      const html = await (await request.get(path)).text();
      const address = `${site}${expectedPicture(path).path}`.replaceAll(
        /[./]/g,
        (char) => `\\${char}`,
      );
      expect(html, path).toMatch(
        new RegExp(
          `<meta\\s+property="og:image"\\s+content="${address}"\\s*/?>`,
        ),
      );
    }
  });
});

test.describe("a page that asks not to be listed", () => {
  // This one passes before any code is written, because no page has
  // preview tags yet. It pins that the 404 page never gains them.
  test("the page for an address that doesn't exist offers no preview", async ({
    page,
  }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
    await expect(
      page.locator('meta[property^="og:"], meta[name^="twitter:"]'),
    ).toHaveCount(0);
  });

  for (const one of pictures) {
    test(`the page ${one.page}, which a picture is a photo of, offers no preview of its own`, async ({
      page,
    }) => {
      const response = await page.goto(one.page);
      expect(response?.status()).toBe(200);
      await expect(
        page.locator('meta[property^="og:"], meta[name^="twitter:"]'),
      ).toHaveCount(0);
    });
  }
});

/** A file as the site serves it. Fails if it is not there as a PNG. */
async function servedPng(
  request: APIRequestContext,
  path: string,
): Promise<Buffer> {
  const response = await request.get(path);
  expect(response.status(), `the status of ${path}`).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  return response.body();
}

/** Opens the page a picture is a photo of, at the picture's own size. */
async function openPicturePage(browser: Browser, path: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const response = await page.goto(path);
  expect(response?.status(), `the status of ${path}`).toBe(200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/** The pixels of a PNG, read on an empty page. */
async function shares(page: Page, bytes: Buffer) {
  // The pixels are read on an empty page. A page of the site would
  // refuse the picture in this form, because the site's policy allows
  // pictures from the site's own addresses only.
  await page.goto("about:blank");
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const pen = canvas.getContext("2d");
    if (!pen) throw new Error("This browser gave no canvas.");
    pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 0, image.width, image.height);
    let dark = 0;
    let light = 0;
    let yellow = 0;
    for (let at = 0; at < data.length; at += 4) {
      const [red = 0, green = 0, blue = 0] = data.subarray(at, at + 3);
      if (red < 64 && green < 64 && blue < 64) dark += 1;
      if (red > 232 && green > 232 && blue > 232) light += 1;
      if (red > 230 && green > 170 && green < 225 && blue < 110) yellow += 1;
    }
    const pixels = data.length / 4;
    return {
      dark: dark / pixels,
      light: light / pixels,
      yellow: yellow / pixels,
    };
  }, bytes.toString("base64"));
}

for (const one of pictures) {
  test.describe(`the picture at ${one.path}`, () => {
    test("is served as a PNG", async ({ request }) => {
      const bytes = await servedPng(request, one.path);
      // Every PNG starts with the same eight bytes.
      expect(bytes.subarray(0, 8).toString("latin1")).toBe("\x89PNG\r\n\x1a\n");
    });

    test("is 1,200 by 627 pixels, the size the preview tags give and LinkedIn asks for", async ({
      request,
    }) => {
      const bytes = await servedPng(request, one.path);
      // The size is in the first block of the file, named IHDR.
      expect(bytes.subarray(12, 16).toString("latin1")).toBe("IHDR");
      expect(bytes.readUInt32BE(16)).toBe(WIDTH);
      expect(bytes.readUInt32BE(20)).toBe(HEIGHT);
    });

    test("weighs less than 150 KB, far under LinkedIn's 5 MB", async ({
      request,
    }) => {
      const bytes = await servedPng(request, one.path);
      test.info().annotations.push({
        type: "measured",
        description: `${String(bytes.length)} bytes`,
      });
      expect(bytes.length).toBeLessThan(150_000);
      expect(bytes.length).toBeLessThan(LINKEDIN_LIMIT);
    });

    test("is not blank: light words and the yellow accent on the dark ground, like the site", async ({
      page,
      request,
    }) => {
      const share = await shares(page, await servedPng(request, one.path));
      expect(share.dark).toBeGreaterThan(0.5);
      // Loosened from 2% on 6 December: the eBay store agent's picture has
      // a short title and no white letter on its screen, so about 1.2% of
      // it is near white. A blank picture has none.
      expect(share.light).toBeGreaterThan(0.01);
      expect(share.yellow).toBeGreaterThan(0.003);
    });

    test("shows a photo of the screen that the site serves too", async ({
      page,
      request,
    }) => {
      const screen = await servedPng(request, one.screen);
      const share = await shares(page, screen);
      // A screen that came out empty would be one flat color.
      expect(share.light).toBeGreaterThan(0.001);
    });

    test(`is a photo of the page at ${one.page}, as this browser draws it`, async ({
      browser,
      request,
    }) => {
      const served = await servedPng(request, one.path);
      const page = await openPicturePage(browser, one.page);
      const fresh = await page.screenshot({
        type: "png",
        clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
        animations: "disabled",
        scale: "css",
      });
      // The two are compared on an empty page, for the same reason as in
      // the test above.
      const empty = await page.context().newPage();
      const result = await empty.evaluate(
        async ([first, second]) => {
          const read = async (base64: string | undefined) => {
            const image = new Image();
            image.src = `data:image/png;base64,${base64 ?? ""}`;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.width;
            canvas.height = image.height;
            const pen = canvas.getContext("2d");
            if (!pen) throw new Error("This browser gave no canvas.");
            pen.drawImage(image, 0, 0);
            return pen.getImageData(0, 0, image.width, image.height);
          };
          const a = await read(first);
          const b = await read(second);
          if (a.width !== b.width || a.height !== b.height) {
            return { sameSize: false, differing: 1 };
          }
          let differing = 0;
          for (let at = 0; at < a.data.length; at += 4) {
            const apart = Math.max(
              Math.abs((a.data[at] ?? 0) - (b.data[at] ?? 0)),
              Math.abs((a.data[at + 1] ?? 0) - (b.data[at + 1] ?? 0)),
              Math.abs((a.data[at + 2] ?? 0) - (b.data[at + 2] ?? 0)),
            );
            if (apart > 32) differing += 1;
          }
          return {
            sameSize: true,
            differing: differing / (a.data.length / 4),
          };
        },
        [served.toString("base64"), fresh.toString("base64")],
      );
      expect(result.sameSize).toBe(true);
      // Both were drawn by the same browser, on the same machine, minutes
      // apart. Half a percent leaves room for a stray pixel and no more.
      expect(result.differing).toBeLessThan(0.005);
      await page.context().close();
    });
  });
}

const clean = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

test.describe("the page the home page's picture is a photo of", () => {
  // On the picture's page the name is the heading. On the home page it
  // is the top bar's first link, since the stage's headline took the
  // heading.
  const nameAndRoles = async (page: Page) => ({
    name: clean(
      await (
        page.url().endsWith("/link-preview")
          ? page.getByRole("heading", { level: 1 })
          : page.getByRole("banner").getByRole("link").first()
      ).textContent(),
    ),
    roles: (
      await page
        .getByRole("list", { name: "Roles" })
        .locator("li")
        .allTextContents()
    ).map(clean),
  });

  test("shows the same name and roles as the home page", async ({
    browser,
    page,
  }) => {
    await page.goto("/");
    const home = await nameAndRoles(page);
    expect(home.name).toBe("Jeremiah Carreon");
    expect(home.roles.length).toBe(3);
    const shown = await openPicturePage(browser, "/link-preview");
    expect(await nameAndRoles(shown)).toEqual(home);
    await shown.context().close();
  });

  test("shows where I am, the terms, and the site's address", async ({
    browser,
  }) => {
    const shown = await openPicturePage(browser, "/link-preview");
    await expect(
      shown.getByText("Southern California. Pacific time. Remote."),
    ).toBeVisible();
    await expect(shown.getByText("Full time or contract.")).toBeVisible();
    await expect(
      shown.getByText("jeremiahcarreon.com", { exact: true }),
    ).toBeVisible();
    await shown.context().close();
  });

  test("shows the photo of the home page's screen, with the robot and its four chips", async ({
    browser,
  }) => {
    const shown = await openPicturePage(browser, "/link-preview");
    const screen = shown.getByRole("img", {
      name: "The home page's screen, at step 4: The agent picks the fields the letter needs.",
    });
    await expect(screen).toHaveAttribute(
      "src",
      "/link-preview/screen/home.png",
    );
    expect(
      await screen.evaluate((image: HTMLImageElement) => image.naturalWidth),
    ).toBeGreaterThan(0);
    await shown.context().close();
  });
});

test.describe("the page the prior authorization picture is a photo of", () => {
  const path = "/link-preview/prior-authorization";

  test("shows the job's name as its heading, my name, and the site's address", async ({
    browser,
  }) => {
    const shown = await openPicturePage(browser, path);
    expect(
      clean(await shown.getByRole("heading", { level: 1 }).textContent()),
    ).toBe("Prior authorization letters");
    await expect(shown.getByText("Jeremiah Carreon")).toBeVisible();
    await expect(
      shown.getByText("jeremiahcarreon.com", { exact: true }),
    ).toBeVisible();
    await shown.context().close();
  });

  test("shows the photo of the job's screen at the letter step", async ({
    browser,
  }) => {
    const shown = await openPicturePage(browser, path);
    const screen = shown.getByRole("img", {
      name: "The Prior authorization letters scene, at step 5: It drafts the letter to the health plan.",
    });
    await expect(screen).toHaveAttribute(
      "src",
      "/link-preview/screen/prior-authorization.png",
    );
    expect(
      await screen.evaluate((image: HTMLImageElement) => image.naturalWidth),
    ).toBeGreaterThan(0);
    await shown.context().close();
  });
});

for (const one of pictures) {
  test.describe(`the page at ${one.page}`, () => {
    // The print runs under Node, where the build's list of job folders
    // can't be read. It reads each picture's facts from its built page.
    test("carries its picture's facts for the print: where it goes, its screen, and the step that screen stops at", async ({
      page,
    }) => {
      await page.goto(one.page);
      const facts = page.locator("main[data-picture]");
      await expect(facts).toHaveCount(1);
      await expect(facts).toHaveAttribute("data-path", one.path);
      await expect(facts).toHaveAttribute("data-screen", one.screen);
      await expect(facts).toHaveAttribute("data-from", one.from);
      await expect(facts).toHaveAttribute("data-step", String(one.step.number));
      await expect(facts).toHaveAttribute("data-caption", one.step.caption);
    });

    test("is 1,200 by 627 pixels exactly, with nothing cut off", async ({
      browser,
    }) => {
      const shown = await openPicturePage(browser, one.page);
      const sizes = await shown.evaluate(() => {
        const root = document.documentElement;
        const main = document.querySelector("main");
        if (!main) return { wide: 0, tall: 0, frame: [], cut: ["no main"] };
        const box = main.getBoundingClientRect();
        const cut = [...main.querySelectorAll("h1, li, p, img")]
          .filter((item) => {
            const at = item.getBoundingClientRect();
            return (
              item.scrollWidth > item.clientWidth ||
              at.left < box.left ||
              at.top < box.top ||
              at.right > box.right ||
              at.bottom > box.bottom
            );
          })
          .map((item) => item.textContent.trim() || item.tagName);
        return {
          wide: root.scrollWidth,
          tall: root.scrollHeight,
          frame: [box.x, box.y, box.width, box.height],
          cut,
        };
      });
      expect(sizes.frame).toEqual([0, 0, WIDTH, HEIGHT]);
      expect(sizes.wide).toBe(WIDTH);
      expect(sizes.tall).toBe(HEIGHT);
      expect(sizes.cut).toEqual([]);
      await shown.context().close();
    });

    test("is drawn in the site's two typefaces, both loaded", async ({
      browser,
    }) => {
      const shown = await openPicturePage(browser, one.page);
      const loaded = await shown.evaluate(() => {
        const families: string[] = [];
        document.fonts.forEach((face) => {
          if (face.status === "loaded") {
            families.push(face.family.replaceAll('"', ""));
          }
        });
        return families.sort();
      });
      expect(loaded).toEqual(["Inter", "Sora"]);
      await shown.context().close();
    });

    test("asks search engines not to list it, and the sitemap leaves it out", async ({
      browser,
      request,
    }) => {
      const shown = await openPicturePage(browser, one.page);
      await expect(shown.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        "noindex",
      );
      await expect(shown.locator('link[rel="canonical"]')).toHaveCount(0);
      const listed = await listedPaths(request);
      expect(listed.filter((path) => path.startsWith("/link-preview"))).toEqual(
        [],
      );
      await shown.context().close();
    });

    test("ships no JavaScript and no inline styles", async ({ browser }) => {
      const shown = await openPicturePage(browser, one.page);
      expect(await shown.locator("script").count()).toBe(0);
      expect(await shown.locator("style").count()).toBe(0);
      expect(await shown.locator("[style]").count()).toBe(0);
      await shown.context().close();
    });

    test("passes the accessibility rules", async ({ browser }) => {
      const shown = await openPicturePage(browser, one.page);
      const results = await new AxeBuilder({ page: shown })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
      await shown.context().close();
    });
  });
}
