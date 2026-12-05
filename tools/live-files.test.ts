import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  addressOf,
  checkLiveFiles,
  inputProblem,
  type GetBytes,
  type LiveCheckInput,
} from "./live-files.ts";

// A package holds every file of the built site and a list of their
// hashes. This check asks a site for each file and compares. The deploy
// runs it against a new version before that version gets any traffic. A
// visitor can run it against the live site.
//
// It has to know where Cloudflare serves each file. site/wrangler.jsonc
// sets those rules: short.html is served at /short, an address with no
// file gets 404.html, and _headers is not served at all.

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

/** The list of hashes for some files, the way the packager writes it. */
const sumsFor = (files: Record<string, string>) =>
  Object.entries(files)
    .map(([path, text]) => `${hash(text)}  ${path}\n`)
    .join("");

const site = {
  "index.html": "<h1>Home</h1>\n",
  "short.html": "<h1>Short</h1>\n",
  "404.html": "<h1>Not here</h1>\n",
  "resume.txt": "A resume.\n",
  "fonts/a.woff2": "not really a font",
  ".well-known/security.txt": "Contact: mailto:someone@example.com\n",
  _headers: "/*\n  X-Content-Type-Options: nosniff\n",
};

const origin = "https://example.test";

interface Asked {
  url: string;
  headers: Record<string, string>;
}

/**
 * A stand-in for a site that serves these files the way Cloudflare does.
 * `answers` replaces the answer for single addresses.
 */
function serving(
  files: Record<string, string>,
  answers: Record<string, { status: number; body: string } | Error> = {},
): { get: GetBytes; asked: Asked[] } {
  const asked: Asked[] = [];
  const byAddress = new Map<string, string>();
  for (const [path, text] of Object.entries(files)) {
    if (path === "_headers" || path === "404.html") continue;
    if (path === "index.html") byAddress.set("/", text);
    else if (path.endsWith(".html")) {
      byAddress.set(`/${path.slice(0, -".html".length)}`, text);
    } else byAddress.set(`/${path}`, text);
  }
  const get: GetBytes = (url, headers) => {
    asked.push({ url, headers });
    const address = new URL(url).pathname;
    const fixed = answers[address];
    if (fixed instanceof Error) return Promise.reject(fixed);
    if (fixed) {
      return Promise.resolve({
        status: fixed.status,
        body: Buffer.from(fixed.body),
      });
    }
    const text = byAddress.get(address);
    return Promise.resolve(
      text === undefined
        ? { status: 404, body: Buffer.from(files["404.html"] ?? "") }
        : { status: 200, body: Buffer.from(text) },
    );
  };
  return { get, asked };
}

const waits: number[] = [];
const input = (
  get: GetBytes,
  more: Partial<LiveCheckInput> = {},
): LiveCheckInput => ({
  sums: sumsFor(site),
  origin,
  headers: {},
  get,
  wait: (milliseconds) => {
    waits.push(milliseconds);
    return Promise.resolve();
  },
  ...more,
});

describe("where a file in the package is served", () => {
  test.each([
    ["index.html", "/"],
    ["short.html", "/short"],
    ["resume.html", "/resume"],
    ["docs/guide.html", "/docs/guide"],
    ["docs/index.html", "/docs"],
    ["resume.txt", "/resume.txt"],
    ["resume.json", "/resume.json"],
    ["fonts/archivo.woff2", "/fonts/archivo.woff2"],
    [".well-known/security.txt", "/.well-known/security.txt"],
    ["_astro/index.BgVv_EAW.css", "/_astro/index.BgVv_EAW.css"],
    ["proof.txt.sig", "/proof.txt.sig"],
  ])("%s is served at %s", (path, address) => {
    expect(addressOf(path)).toBe(address);
  });

  test.each(["404.html", "_headers", "_redirects"])(
    "%s has no address of its own",
    (path) => {
      expect(addressOf(path)).toBeUndefined();
    },
  );
});

describe("a site that serves the package", () => {
  test("passes, and says what it compared", async () => {
    const { get } = serving(site);
    expect(await checkLiveFiles(input(get))).toEqual({
      exitCode: 0,
      lines: [
        "https://example.test serves all 5 files as the package lists them.",
        "An address with no file gets the 404 page, with the status 404.",
        "The file _headers is not served.",
      ],
    });
  });

  test("asks for each file once, at the address Cloudflare serves it", async () => {
    const { get, asked } = serving(site);
    await checkLiveFiles(input(get));
    const addresses = asked.map((each) => new URL(each.url).pathname);
    expect(addresses.filter((each) => !each.startsWith("/no-file-"))).toEqual([
      "/",
      "/short",
      "/resume.txt",
      "/fonts/a.woff2",
      "/.well-known/security.txt",
      "/_headers",
    ]);
    expect(asked.every((each) => each.url.startsWith(`${origin}/`))).toBe(true);
  });

  test("asks for one address that has no file, to see the 404 page", async () => {
    const { get, asked } = serving(site);
    await checkLiveFiles(input(get));
    const missing = asked
      .map((each) => new URL(each.url).pathname)
      .filter((each) => each.startsWith("/no-file-"));
    expect(missing).toHaveLength(1);
    // The address is a long one that no site would hold by chance.
    expect(missing[0]).toMatch(/^\/no-file-[0-9a-f]{32}$/);
  });

  test("sends the given headers with every request, so the deploy can ask for one version", async () => {
    const { get, asked } = serving(site);
    const headers = {
      "Cloudflare-Workers-Version-Overrides": 'a-site="1234"',
    };
    await checkLiveFiles(input(get, { headers }));
    expect(asked.length).toBeGreaterThan(0);
    for (const each of asked) expect(each.headers).toEqual(headers);
  });

  test("a package with no 404 page and no _headers file says nothing about them", async () => {
    const files = { "index.html": "<h1>Home</h1>\n", "a.txt": "A.\n" };
    const { get } = serving(files);
    expect(await checkLiveFiles(input(get, { sums: sumsFor(files) }))).toEqual({
      exitCode: 0,
      lines: [
        "https://example.test serves all 2 files as the package lists them.",
      ],
    });
  });

  test("one file", async () => {
    const files = { "index.html": "<h1>Home</h1>\n" };
    const { get } = serving(files);
    const result = await checkLiveFiles(input(get, { sums: sumsFor(files) }));
    expect(result.lines).toEqual([
      "https://example.test serves the 1 file as the package lists it.",
    ]);
  });
});

describe("a site that differs from the package", () => {
  test("a file with other bytes fails, and both hashes are named", async () => {
    const { get } = serving({ ...site, "resume.txt": "Another resume.\n" });
    expect(await checkLiveFiles(input(get))).toEqual({
      exitCode: 1,
      lines: [
        `/resume.txt does not match resume.txt in the package. It was sent with the hash ${hash("Another resume.\n")}. The package lists ${hash("A resume.\n")}.`,
        "1 of 7 checks failed. The site does not serve the package.",
      ],
    });
  });

  test("a page with one byte more fails", async () => {
    const { get } = serving({ ...site, "short.html": "<h1>Short</h1>\n " });
    const result = await checkLiveFiles(input(get));
    expect(result.exitCode).toBe(1);
    expect(result.lines[0]).toMatch(
      /^\/short does not match short\.html in the package\./,
    );
  });

  test("a file the site does not have fails", async () => {
    const rest = Object.fromEntries(
      Object.entries(site).filter(([path]) => path !== "resume.txt"),
    );
    const { get } = serving(rest);
    const result = await checkLiveFiles(input(get));
    expect(result.exitCode).toBe(1);
    expect(result.lines[0]).toBe(
      "/resume.txt answered with the status 404. The package has resume.txt, so it should be 200.",
    );
  });

  test("a file that is sent on to another address fails. The check does not go there", async () => {
    const { get, asked } = serving(site, {
      "/short": { status: 307, body: "" },
    });
    const result = await checkLiveFiles(input(get));
    expect(result.exitCode).toBe(1);
    expect(result.lines[0]).toBe(
      "/short answered with the status 307. The package has short.html, so it should be 200.",
    );
    expect(asked.filter((each) => each.url.endsWith("/short"))).toHaveLength(1);
  });

  test("an address with no file that answers 200 fails", async () => {
    const { get } = serving(site, {});
    const always: GetBytes = async (url, headers) => {
      const answer = await get(url, headers);
      return answer.status === 404 ? { ...answer, status: 200 } : answer;
    };
    const result = await checkLiveFiles(input(always));
    expect(result.exitCode).toBe(1);
    expect(result.lines).toContain(
      "An address with no file answered with the status 200. It should be 404.",
    );
  });

  test("a 404 page with other words fails", async () => {
    const { get } = serving({ ...site, "404.html": "<h1>Gone</h1>\n" });
    const result = await checkLiveFiles(input(get));
    expect(result.exitCode).toBe(1);
    expect(result.lines[0]).toMatch(
      /^An address with no file did not get 404\.html from the package\./,
    );
  });

  test("a site that serves its _headers file fails", async () => {
    const { get } = serving(site, {
      "/_headers": { status: 200, body: site._headers },
    });
    const result = await checkLiveFiles(input(get));
    expect(result.exitCode).toBe(1);
    expect(result.lines[0]).toBe(
      "/_headers answered with the status 200. That file should not be served.",
    );
  });

  test("every problem is listed, and the last line gives the count", async () => {
    const { get } = serving(
      { ...site, "index.html": "<h1>Other</h1>\n" },
      { "/short": { status: 404, body: "" } },
    );
    const result = await checkLiveFiles(input(get));
    expect(result.exitCode).toBe(1);
    expect(result.lines).toHaveLength(3);
    expect(result.lines[0]).toMatch(/^\/ does not match index\.html/);
    expect(result.lines[1]).toMatch(/^\/short answered with the status 404/);
    expect(result.lines[2]).toBe(
      "2 of 7 checks failed. The site does not serve the package.",
    );
  });
});

describe("a site that gives no clear answer", () => {
  const down = new Error("The site could not be reached.");

  test("no answer, three times, fails with 2. It is not a pass, and it is not a difference", async () => {
    waits.length = 0;
    const { get, asked } = serving(site, { "/short": down });
    const result = await checkLiveFiles(input(get));
    expect(result).toEqual({
      exitCode: 2,
      lines: [
        "Try 1 for /short: The site could not be reached.",
        "Try 2 for /short: The site could not be reached.",
        "Try 3 for /short: The site could not be reached.",
        "No clear answer for /short after 3 tries, so the site was not compared with the package.",
      ],
    });
    expect(asked.filter((each) => each.url.endsWith("/short"))).toHaveLength(3);
    // It waits 2 seconds and then 4 between tries, and not after the last.
    expect(waits).toEqual([2000, 4000]);
  });

  test.each([500, 502, 503, 429])(
    "the status %d counts as no clear answer",
    async (status) => {
      const { get } = serving(site, { "/short": { status, body: "" } });
      const result = await checkLiveFiles(input(get));
      expect(result.exitCode).toBe(2);
      expect(result.lines[0]).toBe(
        `Try 1 for /short: It answered with the status ${String(status)}.`,
      );
    },
  );

  test("one failed try and then an answer passes", async () => {
    let tries = 0;
    const { get } = serving(site);
    const flaky: GetBytes = (url, headers) => {
      if (url.endsWith("/short")) {
        tries += 1;
        if (tries === 1) return Promise.reject(down);
      }
      return get(url, headers);
    };
    const result = await checkLiveFiles(input(flaky));
    expect(result.exitCode).toBe(0);
    expect(result.lines[0]).toBe(
      "Try 1 for /short: The site could not be reached.",
    );
  });

  test("it stops at the first address with no clear answer", async () => {
    const { get, asked } = serving(site, { "/": down });
    await checkLiveFiles(input(get));
    expect(asked.map((each) => new URL(each.url).pathname)).toEqual([
      "/",
      "/",
      "/",
    ]);
  });
});

describe("a list or an address that can't be used", () => {
  const refused = async (more: Partial<LiveCheckInput>, reason: string) => {
    const { get, asked } = serving(site);
    expect(await checkLiveFiles(input(get, more))).toEqual({
      exitCode: 2,
      lines: [reason],
    });
    // Nothing was asked for.
    expect(asked).toEqual([]);
  };
  const badList = "The list of hashes is not in the shape the packager writes.";
  const badOrigin =
    "Give the site as an origin, like https://example.com, with no path.";

  test("an empty list fails. It can't pass on nothing", async () => {
    await refused({ sums: "" }, badList);
  });

  test.each([
    ["a line with one space", `${hash("a")} index.html\n`],
    ["a short hash", `${hash("a").slice(0, 40)}  index.html\n`],
    ["a hash in capital letters", `${hash("a").toUpperCase()}  index.html\n`],
    ["a path that climbs out", `${hash("a")}  ../secret.txt\n`],
    ["a path that climbs out in the middle", `${hash("a")}  a/../../b\n`],
    ["a path that starts with a slash", `${hash("a")}  /index.html\n`],
    ["a path with a space", `${hash("a")}  my file.txt\n`],
    ["a path with a question mark", `${hash("a")}  a.txt?x=1\n`],
    ["a path with a percent sign", `${hash("a")}  a%2e.txt\n`],
    ["the same path twice", `${hash("a")}  a.txt\n${hash("b")}  a.txt\n`],
    ["no line break at the end", `${hash("a")}  index.html`],
    ["a blank line", `${hash("a")}  index.html\n\n`],
  ])("%s", async (_label, sums) => {
    await refused({ sums }, badList);
  });

  test.each([
    ["no scheme", "example.test"],
    ["another scheme", "ftp://example.test"],
    ["a path", "https://example.test/site"],
    ["a slash at the end", "https://example.test/"],
    ["a query", "https://example.test?x=1"],
    ["a name and password", "https://user:pass@example.test"],
    ["nothing", ""],
  ])("%s in place of an origin", async (_label, bad) => {
    await refused({ origin: bad }, badOrigin);
  });

  test("an origin on this machine, with a port, is fine", async () => {
    const { get } = serving(site);
    const result = await checkLiveFiles(
      input(get, { origin: "http://127.0.0.1:4321" }),
    );
    expect(result.exitCode).toBe(0);
  });
});

// The deploy asks this before it changes anything at Cloudflare, so a bad
// list or address is found at the start and not half-way.
describe("asking up front whether a list and an origin can be used", () => {
  const badList = "The list of hashes is not in the shape the packager writes.";
  const badOrigin =
    "Give the site as an origin, like https://example.com, with no path.";

  test("a good list and a good origin: nothing is wrong", () => {
    expect(inputProblem(sumsFor(site), origin)).toBeUndefined();
    expect(
      inputProblem(sumsFor(site), "http://127.0.0.1:4321"),
    ).toBeUndefined();
  });

  test.each([
    ["an empty list", ""],
    ["a list with a path that climbs out", `${hash("a")}  ../secret.txt\n`],
    ["a list with no line break at the end", `${hash("a")}  index.html`],
  ])("%s: the reason the check itself gives", (_label, sums) => {
    expect(inputProblem(sums, origin)).toBe(badList);
  });

  test.each([
    ["an origin with a path", "https://example.test/site"],
    ["an origin with no scheme", "example.test"],
    ["nothing", ""],
  ])("%s: the reason the check itself gives", (_label, bad) => {
    expect(inputProblem(sumsFor(site), bad)).toBe(badOrigin);
  });

  test("it says what the check says, for each of these", async () => {
    const cases: [string, string][] = [
      ["", origin],
      [sumsFor(site), "https://example.test/"],
      ["", ""],
      [`${hash("a")} index.html\n`, origin],
    ];
    for (const [sums, where] of cases) {
      const { get } = serving(site);
      const checked = await checkLiveFiles(input(get, { sums, origin: where }));
      expect(checked.exitCode).toBe(2);
      expect([inputProblem(sums, where)]).toEqual(checked.lines);
    }
  });
});

describe("the command, run for real", () => {
  let folder = "";
  let server: Server | undefined;
  let port = 0;
  let files: Record<string, string> = site;
  const seen: (string | undefined)[] = [];

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), "live-files-test-"));
    writeFileSync(join(folder, "SHA256SUMS"), sumsFor(site));
    // A small real server, with the same rules as the stand-in above.
    server = createServer((request, response) => {
      seen.push(request.headers["x-test"]?.toString());
      const { get } = serving(files);
      void get(`http://127.0.0.1${request.url ?? "/"}`, {}).then((answer) => {
        response.writeHead(answer.status);
        response.end(answer.body);
      });
    });
    await new Promise<void>((resolve) => {
      server?.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    port = typeof address === "object" && address ? address.port : 0;
  });

  afterAll(() => {
    server?.close();
    rmSync(folder, { recursive: true, force: true });
  });

  /** Runs the command, without holding up the server in this same process. */
  const run = (...args: string[]) =>
    new Promise<{ status: number | null; out: string }>((resolve) => {
      const child = spawn(
        process.execPath,
        [join(import.meta.dirname, "check-live-files.ts"), ...args],
        { stdio: ["ignore", "pipe", "pipe"] },
      );
      let out = "";
      child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
      child.on("close", (status) => {
        resolve({ status, out });
      });
    });

  test("passes against a server that serves the package", async () => {
    files = site;
    const result = await run(
      join(folder, "SHA256SUMS"),
      `http://127.0.0.1:${String(port)}`,
    );
    expect(result).toEqual({
      status: 0,
      out: [
        `http://127.0.0.1:${String(port)} serves all 5 files as the package lists them.`,
        "An address with no file gets the 404 page, with the status 404.",
        "The file _headers is not served.",
        "",
      ].join("\n"),
    });
  });

  test("ends with 1 when one file differs", async () => {
    files = { ...site, "resume.txt": "Another resume.\n" };
    const result = await run(
      join(folder, "SHA256SUMS"),
      `http://127.0.0.1:${String(port)}`,
    );
    expect(result.status).toBe(1);
    expect(result.out).toContain("/resume.txt does not match resume.txt");
  });

  test("sends a header given with --header on every request", async () => {
    files = site;
    seen.length = 0;
    const result = await run(
      join(folder, "SHA256SUMS"),
      `http://127.0.0.1:${String(port)}`,
      "--header",
      "X-Test: one version",
    );
    expect(result.status).toBe(0);
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(["one version"]));
  });

  test("ends with 2 when it is given no list or no site", async () => {
    expect((await run()).status).toBe(2);
    expect((await run(join(folder, "SHA256SUMS"))).status).toBe(2);
    expect(
      (await run(join(folder, "no-such-file"), "http://127.0.0.1:1")).status,
    ).toBe(2);
  });
});
