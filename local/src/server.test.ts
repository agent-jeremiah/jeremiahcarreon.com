import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createLocalServer, headerRules, type Handler } from "./server.ts";

// The one command from direction/14: the site, the MCP server, and the
// chat on one machine, with Node only. This is its server. It serves the
// built site the way Cloudflare does (drop-trailing-slash, a 404 page, the
// headers in _headers), and hands /api/chat and /mcp to the two handlers it
// is given. It listens on this machine's own loopback address only.

const HEADERS = `# A comment, as the real file has.
/*
  Content-Security-Policy: default-src 'none'; script-src 'self'
  X-Frame-Options: DENY
`;

let root = "";
let base = "";
let close: () => Promise<void> = () => Promise.resolve();
const seen: { path: string; method: string; body: string }[] = [];

const handler =
  (name: string): Handler =>
  async (request) => {
    seen.push({
      path: `${name}:${new URL(request.url).pathname}`,
      method: request.method,
      body: await request.text(),
    });
    // A stream in two pieces, so the test sees it arrive as a stream.
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`{"from":"${name}"}\n`));
        controller.enqueue(new TextEncoder().encode('{"type":"done"}\n'));
        controller.close();
      },
    });
    return new Response(body, {
      headers: { "content-type": "application/x-ndjson" },
    });
  };

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "local-site-"));
  mkdirSync(join(root, "job"));
  writeFileSync(join(root, "index.html"), "<h1>Home</h1>");
  writeFileSync(join(root, "create.html"), "<h1>Create</h1>");
  writeFileSync(join(root, "job", "rest-apis.html"), "<h1>REST</h1>");
  writeFileSync(join(root, "404.html"), "<h1>Not here</h1>");
  writeFileSync(join(root, "robots.txt"), "User-agent: *\n");
  writeFileSync(join(root, "app.js"), "export {};\n");
  const server = createLocalServer({
    root,
    rules: headerRules(HEADERS),
    chat: handler("chat"),
    mcp: handler("mcp"),
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${String(port)}`;
  close = () =>
    new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
});

afterAll(async () => {
  await close();
  rmSync(root, { recursive: true, force: true });
});

const get = (path: string, init: RequestInit = {}) =>
  fetch(`${base}${path}`, { redirect: "manual", ...init });

describe("the built site, as Cloudflare serves it", () => {
  test.each([
    ["/", "<h1>Home</h1>"],
    ["/create", "<h1>Create</h1>"],
    ["/job/rest-apis", "<h1>REST</h1>"],
    ["/robots.txt", "User-agent: *\n"],
  ])("%s", async (path, body) => {
    const response = await get(path);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(body);
  });

  test.each([
    ["/create/", "/create"],
    ["/create.html", "/create"],
    ["/job/rest-apis/", "/job/rest-apis"],
  ])("%s is sent on to %s", async (path, to) => {
    const response = await get(path);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(to);
  });

  test("an address with no file gets the 404 page, with the status 404", async () => {
    const response = await get("/no-such-page");
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("<h1>Not here</h1>");
  });

  test("a path that climbs out of the site gets 404", async () => {
    for (const path of [
      "/../package.json",
      "/%2e%2e/package.json",
      "/job/..%2f..%2fpackage.json",
    ]) {
      const response = await get(path);
      expect(response.status, path).toBe(404);
    }
  });

  test("each file has its type", async () => {
    expect((await get("/")).headers.get("content-type")).toMatch(/^text\/html/);
    expect((await get("/app.js")).headers.get("content-type")).toMatch(
      /^text\/javascript/,
    );
    expect((await get("/robots.txt")).headers.get("content-type")).toMatch(
      /^text\/plain/,
    );
  });

  test("every answer carries the headers in _headers, the security policy first", async () => {
    for (const path of ["/", "/app.js", "/no-such-page"]) {
      const response = await get(path);
      expect(response.headers.get("content-security-policy"), path).toBe(
        "default-src 'none'; script-src 'self'",
      );
      expect(response.headers.get("x-frame-options"), path).toBe("DENY");
    }
  });

  test("a page takes GET and HEAD only", async () => {
    expect((await get("/", { method: "HEAD" })).status).toBe(200);
    expect((await get("/", { method: "POST" })).status).toBe(405);
  });
});

describe("the chat and the MCP server", () => {
  test("/api/chat goes to the chat, body and all, and its answer streams back", async () => {
    const response = await get("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"talk":[]}',
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/x-ndjson");
    expect(await response.text()).toBe('{"from":"chat"}\n{"type":"done"}\n');
    expect(seen.at(-1)).toEqual({
      path: "chat:/api/chat",
      method: "POST",
      body: '{"talk":[]}',
    });
  });

  test("/mcp goes to the MCP server", async () => {
    const response = await get("/mcp", { method: "POST", body: "{}" });
    expect(await response.text()).toContain('"from":"mcp"');
    expect(seen.at(-1)?.path).toBe("mcp:/mcp");
  });

  test("a handler that throws gets a plain 500, and the server keeps serving", async () => {
    const root2 = mkdtempSync(join(tmpdir(), "local-site-"));
    writeFileSync(join(root2, "index.html"), "ok");
    const server = createLocalServer({
      root: root2,
      rules: [],
      chat: () => Promise.reject(new Error("broken")),
      mcp: handler("mcp"),
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const { port } = server.address() as AddressInfo;
    const at = `http://127.0.0.1:${String(port)}`;
    const failed = await fetch(`${at}/api/chat`, {
      method: "POST",
      body: "{}",
    });
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain("broken");
    expect((await fetch(`${at}/`)).status).toBe(200);
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
    rmSync(root2, { recursive: true, force: true });
  });
});

describe("the header rules", () => {
  test("read each rule's pattern and headers, and skip comments", () => {
    expect(headerRules(HEADERS)).toEqual([
      {
        pattern: "/*",
        headers: {
          "Content-Security-Policy": "default-src 'none'; script-src 'self'",
          "X-Frame-Options": "DENY",
        },
      },
    ]);
  });
});
