import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// The built site is served here by the same runtime Cloudflare uses, with
// the settings in wrangler.jsonc. So these tests show what a visitor gets
// from Cloudflare: which address gives which file, what an address with no
// file gets, and which headers come with each answer.
//
// headers.spec.ts shows that the policy lets the pages work. These tests
// show that the server really sends it.

const built = join(import.meta.dirname, "..", "dist");

const files = readdirSync(built, { recursive: true, encoding: "utf8" });

// Every page, by the address a visitor uses: /short for short.html.
const pages = files
  .filter((name) => name.endsWith(".html") && name !== "404.html")
  .map((name) => `/${name.replace(/\.html$/, "")}`)
  .map((path) => (path === "/index" ? "/" : path))
  .sort();

// One file of each other kind the site holds.
const stylesheet = files.find((name) => /^_astro\/.+\.css$/.test(name)) ?? "";
const others = [
  `/${stylesheet}`,
  "/fonts/archivo.woff2",
  "/favicon.svg",
  "/link-preview.png",
  "/resume.txt",
  "/resume.json",
  "/card.txt",
  "/sitemap.xml",
  "/robots.txt",
  "/proof.txt",
  "/proof.txt.sig",
  "/.well-known/security.txt",
];

/** The headers under "/*" in the built _headers file, with names in small letters. */
function headersForEveryFile(): [string, string][] {
  const found: [string, string][] = [];
  let inBlock = false;
  for (const line of readFileSync(join(built, "_headers"), "utf8").split(
    "\n",
  )) {
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    if (!line.startsWith(" ")) {
      inBlock = line.trim() === "/*";
      continue;
    }
    if (!inBlock) continue;
    const at = line.indexOf(":");
    found.push([
      line.slice(0, at).trim().toLowerCase(),
      line.slice(at + 1).trim(),
    ]);
  }
  return found;
}

/** Where an answer sends the visitor on to, as a path. */
const sentOnTo = (location: string | undefined) =>
  new URL(location ?? "", "http://127.0.0.1:4321").pathname;

test.describe("which address gives which file", () => {
  test("the test reads a real site: pages, a stylesheet, and the other files", () => {
    expect(pages).toContain("/");
    expect(pages).toContain("/short");
    expect(pages).toContain("/resume");
    expect(stylesheet).not.toBe("");
    for (const path of others) {
      expect(files, `${path} is in the built site`).toContain(path.slice(1));
    }
  });

  for (const path of pages) {
    test(`${path} is a page`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe(
        "text/html; charset=utf-8",
      );
    });
  }

  for (const path of pages.filter((each) => each !== "/")) {
    test(`${path}/ and ${path}.html are sent on to ${path}`, async ({
      request,
    }) => {
      for (const other of [`${path}/`, `${path}.html`]) {
        const response = await request.get(other, { maxRedirects: 0 });
        expect([301, 302, 307, 308], other).toContain(response.status());
        expect(sentOnTo(response.headers().location), other).toBe(path);
      }
    });
  }

  test("/index.html is sent on to /", async ({ request }) => {
    const response = await request.get("/index.html", { maxRedirects: 0 });
    expect([301, 302, 307, 308]).toContain(response.status());
    expect(sentOnTo(response.headers().location)).toBe("/");
  });

  for (const path of others) {
    test(`${path} is sent as it was built, byte for byte`, async ({
      request,
    }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(
        (await response.body()).equals(readFileSync(join(built, path))),
      ).toBe(true);
    });
  }
});

test.describe("an address with no file", () => {
  for (const path of ["/no-such-page", "/deep/no/such/page", "/short/more"]) {
    test(`${path} gets the 404 page, with the status 404`, async ({
      request,
    }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(404);
      expect(await response.text()).toBe(
        readFileSync(join(built, "404.html"), "utf8"),
      );
    });
  }

  test("a browser that goes to such an address is shown the 404 page", async ({
    page,
  }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
    await expect(page.locator("h1")).toBeVisible();
  });

  test("the file that holds the headers is not served itself", async ({
    request,
  }) => {
    const response = await request.get("/_headers", { maxRedirects: 0 });
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain("Content-Security-Policy");
  });

  test("the settings file is not served either", async ({ request }) => {
    for (const path of ["/wrangler.jsonc", "/package.json"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });
});

test.describe("the headers that come with every answer", () => {
  const wanted = headersForEveryFile();

  test("the built _headers file holds the policy and the other security headers", () => {
    const names = wanted.map(([name]) => name);
    expect(names).toContain("content-security-policy");
    expect(names).toContain("strict-transport-security");
    expect(names).toContain("x-content-type-options");
    expect(wanted.length).toBeGreaterThanOrEqual(7);
  });

  for (const path of [...pages, ...others, "/no-such-page"]) {
    test(`${path} is sent with every one of them`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      const sent = response.headers();
      for (const [name, value] of wanted) {
        expect(sent[name], `${name} on ${path}`).toBe(value);
      }
    });
  }
});

test.describe("the kind each file is sent as", () => {
  for (const path of [
    "/resume.txt",
    "/card.txt",
    "/robots.txt",
    "/proof.txt",
    "/.well-known/security.txt",
  ]) {
    test(`${path} is plain text, and says it is UTF-8`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.headers()["content-type"]).toBe(
        "text/plain; charset=utf-8",
      );
    });
  }

  test("the other kinds", async ({ request }) => {
    const kind = async (path: string) =>
      (await request.get(path)).headers()["content-type"];
    expect(await kind("/resume.json")).toBe("application/json");
    expect(await kind("/sitemap.xml")).toBe("application/xml");
    expect(await kind("/link-preview.png")).toBe("image/png");
    expect(await kind("/favicon.svg")).toBe("image/svg+xml");
    expect(await kind("/stills/prior-authorization.webp")).toBe("image/webp");
    expect(await kind("/fonts/archivo.woff2")).toBe("font/woff2");
    expect(await kind(`/${stylesheet}`)).toBe("text/css; charset=utf-8");
  });
});

// The test server has a few addresses of its own for people who build
// Workers. Cloudflare does not serve them. They are switched off here, so
// that the site under test has nothing a visitor would not get.
test.describe("the test server's own extras", () => {
  test("its explorer for local work is switched off", async ({ request }) => {
    const response = await request.get("/cdn-cgi/local/explorer/api");
    expect(response.status()).toBe(404);
  });
});
