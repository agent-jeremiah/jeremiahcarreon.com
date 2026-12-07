import { describe, expect, test } from "vitest";
import {
  fakeMessages,
  usageOf,
  type FakeReply,
} from "../../test-fixtures/fake-messages.ts";
import type { ModelCall } from "./driver.ts";
import { driverFor } from "./index.ts";
import { liveDriver, NO_KEY } from "./live.ts";

// Slice 2: the live driver. It calls the Claude Messages API through the
// official SDK, streaming, and gives the Worker what the recorded driver
// gives: the reply's blocks, its stop reason, and its usage. The tests run
// the real SDK against a fake of the API, so nothing leaves this process.
// The key here is a made-up value, put together at run time.

const KEY = ["sk", "ant", "test", "0123456789abcdef"].join("-");

const CALL: ModelCall = {
  model: "claude-haiku-5-5",
  system: [
    { type: "text", text: "The rules." },
    {
      type: "text",
      text: "The scene format.",
      cache_control: { type: "ephemeral" },
    },
  ],
  tools: [
    {
      name: "check_scene",
      description: "Checks a script.",
      input_schema: { type: "object", properties: {} },
      cache_control: { type: "ephemeral" },
    },
  ],
  messages: [{ role: "user", content: "We answer refund requests by hand." }],
  maxTokens: 1500,
};

const SAYS: FakeReply = {
  content: [{ type: "text", text: "Here is a first sketch." }],
  stopReason: "end_turn",
  usage: usageOf({
    input_tokens: 120,
    output_tokens: 30,
    cache_read_input_tokens: 25_000,
    cache_creation_input_tokens: 0,
  }),
};

describe("the live driver", () => {
  test("sends the call as the Messages API takes it: the model, the cap, the system and tools with their cache marks, and the talk, streamed", async () => {
    const api = fakeMessages([SAYS]);
    const driver = liveDriver({ apiKey: KEY, fetch: api.fetch });
    expect(driver.mode).toBe("live");
    await driver.call(CALL, () => undefined);
    expect(api.seen).toHaveLength(1);
    const sent = api.seen[0];
    expect(sent?.url).toMatch(/\/v1\/messages$/);
    expect(sent?.body).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 1500,
      stream: true,
      system: CALL.system,
      messages: CALL.messages,
    });
    // Each tool streams its input as it is made, and keeps its cache mark.
    expect(sent?.body.tools).toEqual([
      { ...CALL.tools[0], eager_input_streaming: true },
    ]);
    // No sampling settings: Haiku 5.5 refuses them.
    expect(sent?.body).not.toHaveProperty("temperature");
    expect(sent?.body).not.toHaveProperty("top_p");
  });

  test("hands the words on as they stream, and gives back the blocks, the stop reason, and the usage", async () => {
    const reply: FakeReply = {
      content: [
        { type: "text", text: "Here is a first sketch." },
        {
          type: "tool_use",
          id: "toolu_1",
          name: "check_scene",
          input: { script: { cast: [] } },
        },
      ],
      stopReason: "tool_use",
      usage: usageOf({
        input_tokens: 300,
        output_tokens: 80,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 25_000,
      }),
    };
    const api = fakeMessages([reply]);
    const pieces: string[] = [];
    const got = await liveDriver({ apiKey: KEY, fetch: api.fetch }).call(
      CALL,
      (piece) => pieces.push(piece),
    );
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join("")).toBe("Here is a first sketch.");
    expect(got.content).toEqual(reply.content);
    expect(got.stopReason).toBe("tool_use");
    expect(got.usage).toEqual(reply.usage);
  });

  test.each([
    ["claude-haiku-5-5", { type: "disabled" }],
    ["claude-sonnet-5-5", { type: "between_tools" }],
    ["claude-opus-5-5", undefined],
  ])(
    "%s: thinking is off where the model allows it, and left as the model has it where not",
    async (model, thinking) => {
      const api = fakeMessages([SAYS]);
      await liveDriver({ apiKey: KEY, fetch: api.fetch }).call(
        { ...CALL, model },
        () => undefined,
      );
      expect(api.seen[0]?.body.thinking).toEqual(thinking);
    },
  );

  test("keeps a thinking block as it came, so a tool round sends it back unchanged", async () => {
    const reply: FakeReply = {
      content: [
        { type: "thinking", thinking: "Draw it first.", signature: "sig-1" },
        { type: "tool_use", id: "toolu_1", name: "check_scene", input: {} },
      ],
      stopReason: "tool_use",
      usage: usageOf({ input_tokens: 10, output_tokens: 10 }),
    };
    const api = fakeMessages([reply]);
    const got = await liveDriver({ apiKey: KEY, fetch: api.fetch }).call(
      { ...CALL, model: "claude-opus-5-5" },
      () => undefined,
    );
    expect(got.content[0]).toEqual({
      type: "thinking",
      thinking: "Draw it first.",
      signature: "sig-1",
    });
  });

  test("the key goes in the x-api-key header and nowhere else, and an error never says it back", async () => {
    const api = fakeMessages(["error"]);
    const driver = liveDriver({ apiKey: KEY, fetch: api.fetch, retries: 0 });
    const failed = await driver
      .call(CALL, () => undefined)
      .then(
        () => null,
        (error: unknown) => error,
      );
    expect(failed).toBeInstanceOf(Error);
    expect(String((failed as Error).message)).not.toContain(KEY);
    expect(api.seen[0]?.key).toBe(KEY);
    expect(JSON.stringify(api.seen[0]?.otherHeaders)).not.toContain(KEY);
    expect(JSON.stringify(api.seen[0]?.body)).not.toContain(KEY);
  });
});

describe("the driver for a config", () => {
  test("is live when the config says so and a key is given", () => {
    const driver = driverFor({ mode: "live" }, { recordings: [], apiKey: KEY });
    expect(driver.mode).toBe("live");
  });

  test("live with no key is refused, and says what is missing", () => {
    expect(() => driverFor({ mode: "live" }, { recordings: [] })).toThrow(
      NO_KEY,
    );
  });
});
