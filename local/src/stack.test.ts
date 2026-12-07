import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { CHIPS } from "../../site/src/data/create-chips.ts";
import { createLocalServer } from "./server.ts";
import { costOf } from "../../chat/src/cost.ts";
import {
  fakeMessages,
  usageOf,
} from "../../chat/test-fixtures/fake-messages.ts";
import { localHandlers, spentLine } from "./stack.ts";

// The whole stack on one machine, as the one command runs it: the built
// site, the MCP server, and the chat on recorded replies. The chat reaches
// the server over plain HTTP on this machine's loopback address, as a real
// MCP client, with no side door into its code.

let base = "";
let root = "";
let close: () => Promise<void> = () => Promise.resolve();

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "local-stack-"));
  writeFileSync(join(root, "index.html"), "<h1>Home</h1>");
  const server = createLocalServer({
    root,
    rules: [],
    // The handlers learn the port once the server listens.
    chat: (request) => handlers.chat(request),
    mcp: (request) => handlers.mcp(request),
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${String(port)}`;
  handlers = localHandlers({
    mcpEndpoint: `${base}/mcp`,
    bundle: { samples: [], scenes: [] },
    mode: undefined,
  });
  close = () =>
    new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
});

let handlers: ReturnType<typeof localHandlers>;

afterAll(async () => {
  await close();
  rmSync(root, { recursive: true, force: true });
});

const lines = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);

describe("the one command's stack", () => {
  test("says its replies are recorded", async () => {
    const response = await fetch(`${base}/api/chat`);
    expect(await response.json()).toEqual({ mode: "recorded" });
  });

  test("a chip's first message comes back drawn: real tool calls, a checked script, and the next reply offered", async () => {
    const chip = CHIPS[0];
    if (chip === undefined) throw new Error("There are no chips.");
    const response = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        talk: [{ role: "visitor", text: chip.text }],
        script: null,
      }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(
      /^application\/x-ndjson/,
    );
    const got = lines(await response.text());
    const types = got.map((line) => line.type);
    expect(types[0]).toBe("start");
    expect(got[0]?.mode).toBe("recorded");
    expect(got).toContainEqual(
      expect.objectContaining({
        type: "tool",
        phase: "end",
        tool: "check_scene",
        ok: true,
      }),
    );
    const drawn = got.find((line) => line.type === "script");
    expect(drawn?.link).toMatch(
      /^https:\/\/jeremiahcarreon\.com\/create#scene=/,
    );
    expect(types).toContain("text");
    expect(types).toContain("suggest");
    expect(types.at(-1)).toBe("done");
  });

  test("the MCP server answers an outside agent at /mcp, too", async () => {
    const response = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });
    const body = (await response.json()) as {
      result: { tools: { name: string }[] };
    };
    expect(body.result.tools.map((tool) => tool.name)).toContain(
      "change_scene",
    );
  });

  // Slice 2: live needs ANTHROPIC_API_KEY in the command's environment.
  // This was "asks for live, and gets recorded until slice 2, and says so".
  test("asks for live with no key, gets recorded, and says what is missing", () => {
    const seen: string[] = [];
    const live = localHandlers({
      mcpEndpoint: `${base}/mcp`,
      bundle: { samples: [], scenes: [] },
      mode: "live",
      say: (line) => seen.push(line),
    });
    expect(live.mode).toBe("recorded");
    expect(seen.join(" ")).toMatch(/ANTHROPIC_API_KEY/);
  });

  test("asks for live with a key, and gets live, and never says the key", () => {
    const seen: string[] = [];
    const key = ["sk", "ant", "test", "0123456789abcdef"].join("-");
    const live = localHandlers({
      mcpEndpoint: `${base}/mcp`,
      bundle: { samples: [], scenes: [] },
      mode: "live",
      apiKey: key,
      say: (line) => seen.push(line),
    });
    expect(live.mode).toBe("live");
    expect(seen.join(" ")).not.toContain(key);
  });

  // Direction/28, small thing 8: when the one command stops, it says what
  // the talks since it started cost: the calls to the model, and the
  // dollars, from the API's own token counts. Never the key.
  test("counts the calls to the model and their cost, and the line it prints never holds the key", async () => {
    const key = ["sk", "ant", "test", "0123456789abcdef"].join("-");
    const usage = usageOf({ input_tokens: 1000, output_tokens: 200 });
    const api = fakeMessages(() => ({
      content: [
        {
          type: "tool_use",
          id: "toolu_fake",
          name: "reply",
          input: { say: "Tell me more." },
        },
      ],
      stopReason: "tool_use",
      usage,
    }));
    const live = localHandlers({
      mcpEndpoint: `${base}/mcp`,
      bundle: { samples: [], scenes: [] },
      mode: "live",
      apiKey: key,
      model: "claude-haiku-5-5",
      fetch: api.fetch,
    });
    expect(live.spent()).toEqual({ calls: 0, dollars: 0 });
    for (const text of ["We fax referrals.", "A doctor signs them."]) {
      const response = await live.chat(
        new Request(`${base}/api/chat`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            talk: [{ role: "visitor", text }],
            script: null,
          }),
        }),
      );
      await response.text();
    }
    const each = costOf("claude-haiku-5-5", usage);
    expect(live.spent().calls).toBe(api.seen.length);
    expect(live.spent().dollars).toBeCloseTo(each * api.seen.length, 10);
    const line = spentLine(live.spent());
    expect(line).toBe(
      `Since it started: ${String(api.seen.length)} calls to the model, $${(each * api.seen.length).toFixed(4)}.`,
    );
    expect(line).not.toContain(key);
  });

  test("on recorded replies it spends nothing", () => {
    expect(spentLine({ calls: 0, dollars: 0 })).toBe(
      "Since it started: 0 calls to the model, $0.0000.",
    );
    expect(spentLine({ calls: 1, dollars: 0.0123 })).toBe(
      "Since it started: 1 call to the model, $0.0123.",
    );
  });

  // Direction/27: the bundle reads the model from CHAT_MODEL in live mode,
  // with Sonnet 5.5 when it is not set. A model with no price can't have
  // its cost counted, so it is not used.
  test("in live mode, the model is CHAT_MODEL, Sonnet 5.5 when it is not set, and says which", () => {
    const key = ["sk", "ant", "test", "0123456789abcdef"].join("-");
    const stackWith = (model: string | undefined) => {
      const seen: string[] = [];
      const stack = localHandlers({
        mcpEndpoint: `${base}/mcp`,
        bundle: { samples: [], scenes: [] },
        mode: "live",
        apiKey: key,
        model,
        say: (line) => seen.push(line),
      });
      return { stack, seen: seen.join(" ") };
    };
    const haiku = stackWith("claude-haiku-5-5");
    expect(haiku.stack.model).toBe("claude-haiku-5-5");
    expect(haiku.seen).toContain("claude-haiku-5-5");
    const unset = stackWith(undefined);
    expect(unset.stack.model).toBe("claude-sonnet-5-5");
    expect(unset.seen).toContain("claude-sonnet-5-5");
    const unknown = stackWith("claude-no-such-model");
    expect(unknown.stack.model).toBe("claude-sonnet-5-5");
    expect(unknown.seen).toContain("claude-no-such-model");
    expect(unknown.seen).not.toContain(key);
  });
});
