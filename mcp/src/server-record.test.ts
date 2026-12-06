import { describe, expect, test } from "vitest";
import type { Bundle } from "./bundle-types.ts";
import * as scene from "./generated/scene.js";
import { CHAT_CLIENT, type UseEvent } from "./record.ts";
import { handle } from "./server.ts";

// The server's side of the record seam, from direction/15. Each handshake
// and each tool call goes through the recorder it is given. An event says
// what happened and who called, and nothing of what they sent. The chat
// names itself in its user-agent, since the server keeps no session.

const URL_ = "https://mcp.jeremiahcarreon.com/mcp";
const EMPTY: Bundle = { samples: [], scenes: [] };
// A string no event may ever hold. It is put together here, so it sits in
// no file as one piece.
const MARK = ["MARKED", "c7f3", "visitor-words"].join("-");
// An address from the range set aside for documentation, put together
// here, so none sits in the repo as text.
const ADDRESS = [203, 0, 113, 7].join(".");

let id = 0;
async function rpc(
  method: string,
  params: unknown,
  record: (event: UseEvent) => void,
  agent = "some-agent/1.0",
) {
  id += 1;
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
        "user-agent": agent,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
    EMPTY,
    record,
  );
  return response;
}

const handshake = (name: unknown, version: unknown) => ({
  protocolVersion: "2025-11-25",
  capabilities: {},
  clientInfo: { name, version },
});

describe("a handshake", () => {
  test("is one event with the client app's name and version", async () => {
    const seen: UseEvent[] = [];
    await rpc("initialize", handshake("Some Desktop App", "2.1.0"), (e) =>
      seen.push(e),
    );
    expect(seen).toEqual([
      {
        kind: "handshake",
        source: "agent",
        outcome: "fine",
        client: { name: "Some Desktop App", version: "2.1.0" },
      },
    ]);
  });

  test("from the site's chat says so", async () => {
    const seen: UseEvent[] = [];
    await rpc(
      "initialize",
      handshake(CHAT_CLIENT, "0.1.0"),
      (e) => seen.push(e),
      `${CHAT_CLIENT}/0.1.0`,
    );
    expect(seen[0]?.source).toBe("chat");
  });

  test("with a name that is not plain text keeps only its plain characters", async () => {
    const seen: UseEvent[] = [];
    await rpc("initialize", handshake("<b>App</b>", { not: "text" }), (e) =>
      seen.push(e),
    );
    expect(seen[0]?.client).toEqual({ name: "bAppb", version: "unknown" });
  });
});

describe("a tool call", () => {
  test("is one event with the tool's name and how it ended", async () => {
    const seen: UseEvent[] = [];
    await rpc("tools/call", { name: "list_blueprints", arguments: {} }, (e) =>
      seen.push(e),
    );
    await rpc(
      "tools/call",
      { name: "get_blueprint", arguments: { blueprint: "no-such-job" } },
      (e) => seen.push(e),
    );
    expect(seen).toEqual([
      {
        kind: "tool-call",
        source: "agent",
        outcome: "fine",
        tool: "list_blueprints",
      },
      {
        kind: "tool-call",
        source: "agent",
        outcome: "refused",
        tool: "get_blueprint",
      },
    ]);
  });

  test("to a tool the server does not have names no tool", async () => {
    const seen: UseEvent[] = [];
    await rpc("tools/call", { name: MARK, arguments: {} }, (e) => seen.push(e));
    expect(seen).toEqual([
      { kind: "tool-call", source: "agent", outcome: "refused" },
    ]);
  });

  test("from the site's chat says so", async () => {
    const seen: UseEvent[] = [];
    await rpc(
      "tools/call",
      { name: "check_scene", arguments: { script: scene.EXAMPLE_SCRIPT } },
      (e) => seen.push(e),
      `${CHAT_CLIENT}/0.1.0`,
    );
    expect(seen).toEqual([
      {
        kind: "tool-call",
        source: "chat",
        outcome: "fine",
        tool: "check_scene",
      },
    ]);
  });
});

describe("what is never in an event", () => {
  test("a visitor's words, in any argument of any tool, or in a script", async () => {
    const seen: UseEvent[] = [];
    const record = (e: UseEvent) => seen.push(e);
    const script = JSON.parse(JSON.stringify(scene.EXAMPLE_SCRIPT)) as {
      beats: { caption: string }[];
    };
    const first = script.beats[0];
    if (first !== undefined) first.caption = `A ${MARK} caption.`;
    await rpc(
      "tools/call",
      { name: "check_scene", arguments: { script } },
      record,
    );
    await rpc(
      "tools/call",
      {
        name: "change_scene",
        arguments: {
          script,
          changes: [{ op: "replace", path: "/beats/1/caption", value: MARK }],
        },
      },
      record,
    );
    await rpc(
      "tools/call",
      { name: "get_blueprint", arguments: { blueprint: MARK } },
      record,
    );
    await rpc("initialize", handshake(MARK.slice(0, 10), "1"), record);
    expect(seen.length).toBe(4);
    expect(JSON.stringify(seen)).not.toContain(MARK);
  });

  test("an address, or anything from the request's headers but the chat's name", async () => {
    const seen: UseEvent[] = [];
    await handle(
      new Request(URL_, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "mcp-protocol-version": "2025-11-25",
          "user-agent": MARK,
          "cf-connecting-ip": ADDRESS,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "list_blueprints", arguments: {} },
        }),
      }),
      EMPTY,
      (e) => seen.push(e),
    );
    expect(JSON.stringify(seen)).not.toContain(MARK);
    expect(JSON.stringify(seen)).not.toContain(ADDRESS);
  });
});

describe("a recorder that fails", () => {
  test("never breaks the call", async () => {
    const response = await rpc(
      "tools/call",
      { name: "list_blueprints", arguments: {} },
      () => {
        throw new Error("The store is down.");
      },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { result?: unknown };
    expect(body.result).toBeDefined();
  });
});
