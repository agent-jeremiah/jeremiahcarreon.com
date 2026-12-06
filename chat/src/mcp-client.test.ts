import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { CHAT_CLIENT } from "../../mcp/src/record.ts";
import { example, formatParts, realServer } from "../test-fixtures/helpers.ts";
import { CHAT_VERSION, McpClient, McpError } from "./mcp-client.ts";

// The chat is a real MCP client. These tests run it against the real MCP
// server in process, over the real protocol: JSON-RPC in a POST, as any
// visitor's agent would send it. No test reaches into the server's code.

const ENDPOINT = "https://mcp.jeremiahcarreon.com/mcp";

describe("the handshake", () => {
  test("says initialize with the chat's name and version, then initialized, then lists the tools", async () => {
    const server = realServer();
    const client = new McpClient(server.transport, ENDPOINT);
    const tools = await client.tools();
    expect(server.sent.map((one) => one.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/list",
    ]);
    expect(server.sent[0]?.params).toEqual({
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: CHAT_CLIENT, version: CHAT_VERSION },
    });
    expect(server.sent[1]?.id).toBeUndefined();
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["check_scene", "change_scene"]),
    );
  });

  test("names the version it agreed on with every request after it", async () => {
    const server = realServer();
    const client = new McpClient(server.transport, ENDPOINT);
    await client.tools();
    expect(server.sent[0]?.headers.get("mcp-protocol-version")).toBeNull();
    for (const later of server.sent.slice(1)) {
      expect(later.headers.get("mcp-protocol-version")).toBe("2025-11-25");
    }
  });

  test("sends the chat's user-agent on every request, so the server knows the chat", async () => {
    const server = realServer();
    const client = new McpClient(server.transport, ENDPOINT);
    await client.call("check_scene", { script: example() });
    expect(server.sent.length).toBeGreaterThanOrEqual(3);
    for (const one of server.sent) {
      expect(one.headers.get("user-agent")).toBe(
        `${CHAT_CLIENT}/${CHAT_VERSION}`,
      );
    }
    expect(server.events.length).toBeGreaterThan(0);
    for (const event of server.events) expect(event.source).toBe("chat");
  });

  test("its version is the chat package's version", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    expect(CHAT_VERSION).toBe(pkg.version);
  });

  test("happens once for many calls", async () => {
    const server = realServer();
    const client = new McpClient(server.transport, ENDPOINT);
    await client.call("check_scene", { script: example() });
    await client.call("check_scene", { script: example() });
    expect(
      server.sent.filter((one) => one.method === "initialize"),
    ).toHaveLength(1);
  });

  test("is tried again after it fails", async () => {
    const server = realServer();
    let down = true;
    const client = new McpClient(async (request) => {
      if (down) return new Response("Down.", { status: 503 });
      return server.transport(request);
    }, ENDPOINT);
    await expect(client.tools()).rejects.toThrow(McpError);
    down = false;
    await expect(client.tools()).resolves.not.toHaveLength(0);
  });
});

describe("what it keeps for the instance", () => {
  test("the tool list, asked for once", async () => {
    const server = realServer();
    const client = new McpClient(server.transport, ENDPOINT);
    const first = await client.tools();
    const asked = server.sent.length;
    const second = await client.tools();
    expect(second).toBe(first);
    expect(server.sent.length).toBe(asked);
  });

  test("the scene format's four parts, asked for once, as the server gives them", async () => {
    const server = realServer();
    const client = new McpClient(server.transport, ENDPOINT);
    const parts = await client.sceneFormat();
    await client.sceneFormat();
    expect(parts).toEqual(await formatParts());
    expect(parts).toHaveLength(4);
    expect(server.calls("get_scene_format")).toHaveLength(1);
  });
});

describe("a tool call", () => {
  test("a good script gets the server's link", async () => {
    const client = new McpClient(realServer().transport, ENDPOINT);
    const answer = await client.call("check_scene", { script: example() });
    expect(answer.ok).toBe(true);
    expect(answer.parts[0]).toMatch(
      /^The script is good\. Play it here: https:\/\/jeremiahcarreon\.com\/create#scene=/,
    );
  });

  test("a tool that says no is an answer, not a throw", async () => {
    const client = new McpClient(realServer().transport, ENDPOINT);
    const answer = await client.call("check_scene", { script: { cast: [] } });
    expect(answer.ok).toBe(false);
    expect(answer.parts[0]).toMatch(/problems/);
  });

  test("a tool the server does not have throws, with no detail from the call", async () => {
    const client = new McpClient(realServer().transport, ENDPOINT);
    const failed = client.call("no_such_tool", { words: "visitor words" });
    await expect(failed).rejects.toThrow(McpError);
    await expect(failed).rejects.not.toThrow(/visitor words/);
  });

  test("an answer that is not JSON-RPC throws", async () => {
    const server = realServer();
    let broken = false;
    const client = new McpClient(async (request) => {
      if (broken) return Response.json({ hello: "there" });
      return server.transport(request);
    }, ENDPOINT);
    await client.tools();
    broken = true;
    await expect(client.call("check_scene", {})).rejects.toThrow(McpError);
  });
});

describe("no side door", () => {
  test("the client imports nothing from the server's code but the chat's name", () => {
    const source = readFileSync(
      new URL("./mcp-client.ts", import.meta.url),
      "utf8",
    );
    const imports = [...source.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(imports).toEqual(["../../mcp/src/record.ts"]);
  });
});
