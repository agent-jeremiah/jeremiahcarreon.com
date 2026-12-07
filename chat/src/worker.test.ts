import { describe, expect, test } from "vitest";
import { handle } from "../../mcp/src/server.ts";
import { talk } from "../test-fixtures/helpers.ts";
import { MemoryCounter, type Counter } from "./counter.ts";
import { NO_MATCH } from "./drivers/recorded.ts";
import { ERROR_TEXT } from "./handle.ts";
import worker, { type Env } from "./worker.ts";

// The Worker only wires its env to handleChat: the service binding to the
// MCP server, the counter's Durable Object, and the mode.

function env(mode?: string): Env {
  const counter = new MemoryCounter();
  return {
    MCP: { fetch: (request) => handle(request) },
    COUNTER: { idFromName: (name) => name, get: (): Counter => counter },
    ...(mode === undefined ? {} : { CHAT_MODE: mode }),
  };
}

const chat = (init?: RequestInit) =>
  new Request("https://jeremiahcarreon.com/api/chat", init);

const lines = async (response: Response) =>
  (await response.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as unknown);

describe("the Worker", () => {
  test("answers only at /api/chat", async () => {
    const response = await worker.fetch(
      new Request("https://jeremiahcarreon.com/"),
      env(),
    );
    expect(response.status).toBe(404);
  });

  test("is recorded unless the env says live", async () => {
    expect(await (await worker.fetch(chat(), env())).json()).toEqual({
      mode: "recorded",
    });
    expect(await (await worker.fetch(chat(), env("live"))).json()).toEqual({
      mode: "live",
    });
  });

  test("plays a turn through its bindings, with the recordings it holds", async () => {
    const response = await worker.fetch(
      chat({
        method: "POST",
        body: JSON.stringify({ talk: talk("We fax letters."), script: null }),
      }),
      env(),
    );
    expect(await lines(response)).toEqual([
      { type: "start", mode: "recorded" },
      { type: "text", text: NO_MATCH },
      { type: "done" },
    ]);
  });

  // Slice 2: live mode needs the key, a secret binding. Without one, the
  // turn gives the error line. This was "in live mode, before slice 2,
  // gives the error line".
  test("in live mode with no key, gives the error line", async () => {
    const response = await worker.fetch(
      chat({
        method: "POST",
        body: JSON.stringify({ talk: talk("We fax letters."), script: null }),
      }),
      env("live"),
    );
    expect(await lines(response)).toEqual([
      { type: "start", mode: "live" },
      { type: "error", text: ERROR_TEXT },
    ]);
  });
});
