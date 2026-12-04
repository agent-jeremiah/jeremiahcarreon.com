import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Cloudflare reads the _headers file and sends its headers with every
// static file. The test server here does not, so these tests read the
// file and send the headers themselves. Then a real browser shows whether
// the policy lets the pages work and blocks everything else.

const file = readFileSync(
  join(import.meta.dirname, "..", "dist", "_headers"),
  "utf8",
);

/** The headers under one path in a _headers file. */
function headersFor(path: string): Map<string, string> {
  const found = new Map<string, string>();
  let inBlock = false;
  for (const line of file.split("\n")) {
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    if (!line.startsWith(" ")) {
      inBlock = line.trim() === path;
      continue;
    }
    if (!inBlock) continue;
    const at = line.indexOf(":");
    found.set(
      line.slice(0, at).trim().toLowerCase(),
      line.slice(at + 1).trim(),
    );
  }
  return found;
}

const headers = headersFor("/*");
const policy = headers.get("content-security-policy") ?? "";
const directives = new Map(
  policy
    .split(";")
    .map((part) => part.trim().split(/\s+/))
    .map(([name, ...values]): [string, string[]] => [name, values]),
);

/** Loads a page with the given headers on every answer. Returns what the browser blocked. */
async function loadWith(
  page: Page,
  path: string,
  extra: Record<string, string>,
): Promise<string[]> {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) {
      blocked.push(message.text());
    }
  });
  await page.route("**/*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), ...extra },
    });
  });
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  return blocked;
}

test.describe("the headers every page is sent", () => {
  test("cover every path with one block", () => {
    expect(headers.size).toBeGreaterThan(0);
  });

  test("tell browsers to use HTTPS for a year, on every subdomain, without preload", () => {
    const hsts = headers.get("strict-transport-security") ?? "";
    const age = Number(/max-age=(\d+)/.exec(hsts)?.[1] ?? "0");
    expect(age).toBeGreaterThanOrEqual(31_536_000);
    // The owner turned this on, on 4 December 2026.
    expect(hsts.split(";").map((part) => part.trim())).toContain(
      "includeSubDomains",
    );
    // Preload covers every future subdomain and is hard to undo. The
    // brief says to ask the owner first.
    expect(hsts).not.toContain("preload");
  });

  test("carry the other standard headers", () => {
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(headers.get("permissions-policy")).toMatch(/camera=\(\)/);
    expect(headers.get("permissions-policy")).toMatch(/geolocation=\(\)/);
    expect(headers.get("permissions-policy")).toMatch(/microphone=\(\)/);
  });

  test("fit Cloudflare's limit of 2,000 characters for one line", () => {
    for (const line of file.split("\n")) {
      expect(line.length).toBeLessThanOrEqual(2000);
    }
  });
});

test.describe("the Content Security Policy", () => {
  test("starts from nothing allowed", () => {
    expect(directives.get("default-src")).toEqual(["'none'"]);
  });

  test("allows only this site, and only what the pages use", () => {
    expect(directives.get("style-src")).toEqual(["'self'"]);
    expect(directives.get("font-src")).toEqual(["'self'"]);
    expect(directives.get("img-src")).toEqual(["'self'"]);
  });

  test("locks the page's base address, its forms, and who may frame it", () => {
    expect(directives.get("base-uri")).toEqual(["'none'"]);
    expect(directives.get("form-action")).toEqual(["'none'"]);
    expect(directives.get("frame-ancestors")).toEqual(["'none'"]);
  });

  test("has no escape hatch", () => {
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toContain("unsafe-hashes");
    expect(policy).not.toContain("*");
    expect(policy).not.toMatch(/\b(https?|data|blob):/);
  });

  for (const path of ["/", "/no-such-page"]) {
    test(`lets ${path} work in full, with nothing blocked`, async ({
      page,
    }) => {
      const blocked = await loadWith(page, path, Object.fromEntries(headers));
      expect(blocked).toEqual([]);
      const fonts = await page.evaluate(() =>
        [...document.fonts]
          .filter((font) => font.status === "loaded")
          .map((font) => font.family.replaceAll('"', ""))
          .sort(),
      );
      expect(fonts).toEqual(["Archivo", "OCR B"]);
      // The stylesheet applied: the top bar is the label's ink, not the default.
      const bar = await page
        .locator(".bar")
        .evaluate((element) => getComputedStyle(element).backgroundColor);
      expect(bar).toBe("rgb(11, 11, 12)");
    });
  }

  test("this test would notice a block: a policy with no styles allowed blocks them", async ({
    page,
  }) => {
    const blocked = await loadWith(page, "/", {
      "content-security-policy": "default-src 'none'",
    });
    expect(blocked.length).toBeGreaterThan(0);
  });

  test("blocks a script written into the page", async ({ page }) => {
    const blocked: string[] = [];
    page.on("console", (message) => {
      if (message.text().includes("Content Security Policy")) {
        blocked.push(message.text());
      }
    });
    await page.route("**/*", async (route) => {
      const response = await route.fetch();
      const isPage = route.request().resourceType() === "document";
      await route.fulfill({
        response,
        headers: { ...response.headers(), ...Object.fromEntries(headers) },
        ...(isPage
          ? {
              body: (await response.text()).replace(
                "</body>",
                '<script>document.title = "ran"</script></body>',
              ),
            }
          : {}),
      });
    });
    await page.goto("/");
    await expect(page).toHaveTitle("Jeremiah Carreon");
    expect(blocked.length).toBeGreaterThan(0);
  });
});
