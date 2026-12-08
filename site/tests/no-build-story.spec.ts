import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// The site no longer tells the story of how it was built. The page on how
// it was built and the verify page are gone. Their old addresses get the
// page for addresses that don't exist, with no redirect. No file of the
// site links to its repo, to a commit, to a pull request, or to a CI run,
// so the repo can go private and nothing on the site breaks.

const dist = join(import.meta.dirname, "..", "dist");

/** Every file in the built site, as a path from its root. */
function builtFiles(folder = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(dist, folder), {
    withFileTypes: true,
  })) {
    const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
    if (entry.isDirectory()) found.push(...builtFiles(path));
    else found.push(path);
  }
  return found.sort();
}

// The signed statement names the repo in its own words, and it is signed,
// so not a byte of it can change. It is text, not a link. It is the one
// file the scan passes over, and the signature beside it is not text.
const SIGNED = new Set(["proof.txt", "proof.txt.sig"]);

// The repo by its name, and any address on GitHub for a commit, a pull
// request, a CI run, or a release.
const REPO = /jeremiahcarreon\/jeremiahcarreon\.com/i;
const ON_GITHUB =
  /github\.com\/[^/\s"'<>]+\/[^/\s"'<>]+\/(commit|commits|pull|actions|releases|tree|blob)\b/i;

for (const path of ["/how-this-was-built", "/verify"]) {
  test(`${path} is gone, and answers with the page for an address that doesn't exist`, async ({
    page,
  }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    // No redirect: the answer comes from the address asked for.
    expect(new URL(response?.url() ?? "").pathname).toBe(path);
    expect(response?.request().redirectedFrom()).toBeNull();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "No such address",
    );
  });
}

test("the sitemap lists neither old page", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  expect(xml).toContain("<loc>");
  expect(xml).not.toMatch(/how-this-was-built|\/verify</);
});

test("no file of the site names the repo or links to a commit, a pull request, or a CI run", () => {
  const files = builtFiles();
  expect(files).toContain("index.html");
  expect(files).toContain("card.txt");
  const found = files
    .filter((file) => !SIGNED.has(file))
    .filter((file) => {
      const text = readFileSync(join(dist, file), "latin1");
      return REPO.test(text) || ON_GITHUB.test(text);
    });
  expect(found).toEqual([]);
});

test("the scan would find a link to the repo, a commit, a pull request, or a run", () => {
  for (const planted of [
    "https://github.com/jeremiahcarreon/jeremiahcarreon.com",
    'href="https://github.com/someone/somewhere/commit/26d8111"',
    "https://github.com/someone/somewhere/pull/122",
    "https://github.com/someone/somewhere/actions/runs/47518229052",
  ]) {
    expect(REPO.test(planted) || ON_GITHUB.test(planted), planted).toBe(true);
  }
  // A link to a GitHub profile is not one of them.
  const profile = "https://github.com/jeremiahcarreon";
  expect(REPO.test(profile) || ON_GITHUB.test(profile)).toBe(false);
});

test("no page links to either old address", async ({ page, request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1]).pathname,
  );
  expect(paths.length).toBeGreaterThanOrEqual(5);
  for (const path of [...paths, "/no-such-page"]) {
    await page.goto(path);
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    const old = hrefs.filter((href) =>
      /^\/(how-this-was-built|verify)(?=$|[#?])/.test(href ?? ""),
    );
    expect(old, path).toEqual([]);
  }
});
