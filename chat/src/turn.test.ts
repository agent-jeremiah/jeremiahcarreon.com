import { describe, expect, test } from "vitest";
import * as scene from "../../mcp/src/generated/scene.js";
import {
  calls,
  example,
  fakeDriver,
  formatParts,
  makeDeps,
  runChat,
  says,
  talk,
  text,
  use,
} from "../test-fixtures/helpers.ts";
import { ERROR_TEXT } from "./handle.ts";
import { CONFIG } from "./config.ts";
import { CHAT_RULES } from "./prompt.ts";
import { formatIn } from "./prompt-form.ts";
import { DRAWN_NOW, NOTHING_DRAWN, TOOLS_SPENT } from "./turn.ts";

// One turn, end to end: the page's request, the Worker's checks, a model
// that says what the test tells it to, the real MCP server in process,
// and the stream of lines the page reads.

const FIRST = "We answer refund requests by hand.";

/** A script the check refuses: its first beat names no station. */
const broken = () => {
  const script = example() as { beats: Record<string, unknown>[] };
  const first = script.beats[0];
  if (first !== undefined) first.at = "nowhere";
  return script;
};

describe("the stream", () => {
  test("is the contract's lines, exactly, in order", async () => {
    const script = example();
    const { deps } = makeDeps({
      driver: fakeDriver([
        calls([
          text("Here is a first sketch."),
          use("check_scene", { script }),
        ]),
        says("Who reads a reply before it goes out?"),
      ]),
    });
    const { response, lines } = await runChat(
      { talk: talk(FIRST), script: null },
      deps,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/x-ndjson; charset=utf-8",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    // The model's words before its tool call are never shown. Only the
    // reply tool's shape is (direction/25).
    expect(lines).toEqual([
      { type: "start", mode: "recorded" },
      { type: "tool", phase: "start", call: "c1", tool: "check_scene" },
      {
        type: "tool",
        phase: "end",
        call: "c1",
        tool: "check_scene",
        ok: true,
        note: "The script is good.",
      },
      { type: "script", script, link: scene.playerLink(script) },
      { type: "text", text: "Who reads a reply before it goes out?" },
      { type: "done" },
    ]);
  });

  test("each line is one JSON object, and the last ends with a newline", async () => {
    const { deps } = makeDeps();
    const { raw } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(raw.endsWith("\n")).toBe(true);
    for (const line of raw.trimEnd().split("\n")) {
      expect(() => JSON.parse(line) as unknown).not.toThrow();
    }
  });

  test("a model that fails gives the error line, with no detail", async () => {
    const { deps } = makeDeps({
      driver: {
        mode: "live",
        call: () =>
          Promise.reject(
            new Error(`socket hang up at ${[10, 0, 0, 1].join(".")}`),
          ),
      },
    });
    const { lines, raw } = await runChat(
      { talk: talk(FIRST), script: null },
      deps,
    );
    expect(lines).toEqual([
      { type: "start", mode: "recorded" },
      { type: "error", text: ERROR_TEXT },
    ]);
    expect(raw).not.toContain("socket");
  });

  test("a server that can't be reached gives the error line, and the model is never called", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({
      transport: () => Promise.resolve(new Response("Down.", { status: 503 })),
      driver,
    });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines.at(-1)).toEqual({ type: "error", text: ERROR_TEXT });
    expect(driver.sent).toHaveLength(0);
  });

  test("a tool call the server drops is a failed tool line, and the turn goes on", async () => {
    const server = makeDeps().server;
    const { deps, events } = makeDeps({
      transport: async (request) => {
        const body = (await request.clone().json()) as {
          method: string;
          params?: { name?: string };
        };
        if (
          body.method === "tools/call" &&
          body.params?.name === "check_scene"
        ) {
          return new Response("Down.", { status: 503 });
        }
        return server.transport(request);
      },
      driver: fakeDriver([
        calls([use("check_scene", { script: example() })]),
        says("I could not draw it this time."),
      ]),
    });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines.slice(1)).toEqual([
      { type: "tool", phase: "start", call: "c1", tool: "check_scene" },
      {
        type: "tool",
        phase: "end",
        call: "c1",
        tool: "check_scene",
        ok: false,
        note: "The server did not answer.",
      },
      { type: "text", text: "I could not draw it this time." },
      { type: "done" },
    ]);
    expect(events.at(-1)).toEqual({
      kind: "tool-call",
      source: "chat",
      outcome: "failed",
      tool: "check_scene",
    });
  });
});

describe("the first reply draws", () => {
  test("a script line comes only after a passing check", async () => {
    const { deps } = makeDeps({
      driver: fakeDriver([
        calls([use("check_scene", { script: broken() })]),
        calls([use("check_scene", { script: example() })]),
        says("Who signs?"),
      ]),
    });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    const ends = lines.filter(
      (line) => line.type === "tool" && line.phase === "end",
    );
    expect(ends.map((line) => line.ok)).toEqual([false, true]);
    expect(ends[0]?.note).toBe("1 problem");
    const scripts = lines.flatMap((line, index) =>
      line.type === "script" ? [index] : [],
    );
    expect(scripts).toHaveLength(1);
    const before = lines[(scripts[0] ?? 0) - 1];
    expect(before).toMatchObject({ type: "tool", phase: "end", ok: true });
    expect(lines[scripts[0] ?? 0]?.script).toEqual(example());
  });

  test("a check that fails draws nothing", async () => {
    const { deps } = makeDeps({
      driver: fakeDriver([
        calls([use("check_scene", { script: broken() })]),
        says("Sorry."),
      ]),
    });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines.some((line) => line.type === "script")).toBe(false);
  });

  test("the model reads the check's first sentence, and never the link", async () => {
    const driver = fakeDriver([
      calls([use("check_scene", { script: example() })]),
      says("Who signs?"),
    ]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    const results = JSON.stringify(driver.sent[1]?.messages.at(-1));
    expect(results).toContain("The script is good.");
    expect(results).not.toContain("#scene=");
  });
});

// Direction/20, fix B: a change's caption on the stage is in the
// visitor's words. The model sends it with the change, and the page gets
// it with the script line.
describe("a change's caption", () => {
  const changes = [
    { op: "replace", path: "/beats/0/caption", value: "A customer writes in." },
  ];
  const changed = () => {
    const one = example() as { beats: Record<string, unknown>[] };
    if (one.beats[0] !== undefined)
      one.beats[0].caption = "A customer writes in.";
    return one;
  };

  test("goes to the server and on to the page with the script line", async () => {
    const caption = "Now a customer's email starts it";
    const driver = fakeDriver([
      calls([use("change_scene", { changes, caption })]),
      says("Done."),
    ]);
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat(
      {
        talk: talk(FIRST, "Who starts it?", "A customer's email."),
        script: example(),
      },
      deps,
    );
    expect(server.calls("change_scene")[0]?.params.arguments).toEqual({
      script: example(),
      changes,
      caption,
    });
    const script = changed();
    expect(lines).toContainEqual({
      type: "script",
      script,
      link: scene.playerLink(script),
      caption,
    });
  });

  test("a change with none, or a first sketch, has none on its script line", async () => {
    const driver = fakeDriver([
      calls([use("change_scene", { changes })]),
      says("Done."),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      {
        talk: talk(FIRST, "Who starts it?", "A customer's email."),
        script: example(),
      },
      deps,
    );
    const line = lines.find((one) => one.type === "script");
    expect(line).toBeDefined();
    expect(line).not.toHaveProperty("caption");
  });

  test("a caption the server refuses draws nothing, and is never sent on", async () => {
    const marked = ["sk-live", "0123456789abcdefABCDEF"].join("-");
    const driver = fakeDriver([
      calls([use("change_scene", { changes, caption: `Added ${marked}` })]),
      says("Done."),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      {
        talk: talk(FIRST, "Who starts it?", "A customer's email."),
        script: example(),
      },
      deps,
    );
    expect(lines.some((one) => one.type === "script")).toBe(false);
    expect(JSON.stringify(lines)).not.toContain(marked);
  });
});

describe("the model sends only changes", () => {
  test("change_scene reaches the server with the carried script filled in", async () => {
    const carried = example();
    const changes = [
      {
        op: "replace",
        path: "/beats/0/caption",
        value: "A customer writes in.",
      },
    ];
    const driver = fakeDriver([
      calls([use("change_scene", { changes })]),
      says("Done."),
    ]);
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: talk(FIRST, "Who signs?", "A shift lead."), script: carried },
      deps,
    );
    const sent = server.calls("change_scene");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.params.arguments).toEqual({ script: carried, changes });
    const changed = example() as { beats: Record<string, unknown>[] };
    if (changed.beats[0] !== undefined)
      changed.beats[0].caption = "A customer writes in.";
    expect(lines).toContainEqual({
      type: "script",
      script: changed,
      link: scene.playerLink(changed),
    });
  });

  test("the model's change_scene has no script in its schema, and check_scene keeps its own", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    const tools = driver.sent[0]?.tools ?? [];
    expect(tools.map((tool) => tool.name).slice(0, 2)).toEqual([
      "check_scene",
      "change_scene",
    ]);
    const change = tools[1]?.input_schema as {
      properties: Record<string, unknown>;
      required: string[];
    };
    // Direction/20, fix B: the change's caption, in the visitor's words.
    expect(Object.keys(change.properties)).toEqual(["caption", "changes"]);
    expect(change.required).toEqual(["changes"]);
    const check = tools[0]?.input_schema as {
      properties: Record<string, unknown>;
      required: string[];
    };
    expect(Object.keys(check.properties)).toEqual(["script"]);
  });

  test("a script the model sends anyway is replaced by the carried one", async () => {
    const carried = example();
    const changes = [{ op: "remove", path: "/ways" }];
    const driver = fakeDriver([
      calls([use("change_scene", { script: { cast: [] }, changes })]),
      says("Done."),
    ]);
    const { deps, server } = makeDeps({ driver });
    await runChat(
      { talk: talk(FIRST, "Who signs?", "Me."), script: carried },
      deps,
    );
    expect(server.calls("change_scene")[0]?.params.arguments).toEqual({
      script: carried,
      changes,
    });
  });

  test("a second change in one turn builds on the first", async () => {
    const driver = fakeDriver([
      calls([
        use("change_scene", {
          changes: [{ op: "replace", path: "/beats/0/caption", value: "One." }],
        }),
      ]),
      calls([
        use("change_scene", {
          changes: [{ op: "replace", path: "/beats/1/caption", value: "Two." }],
        }),
      ]),
      says("Done."),
    ]);
    const { deps, server } = makeDeps({ driver });
    await runChat(
      { talk: talk(FIRST, "Who signs?", "Me."), script: example() },
      deps,
    );
    const second = server.calls("change_scene")[1]?.params.arguments as {
      script: { beats: { caption: string }[] };
    };
    expect(second.script.beats[0]?.caption).toBe("One.");
  });

  test("the model never reads the changed script back, nor its link", async () => {
    const driver = fakeDriver([
      calls([
        use("change_scene", {
          changes: [
            { op: "replace", path: "/beats/0/caption", value: "Changed here." },
          ],
        }),
      ]),
      says("Done."),
    ]);
    const { deps } = makeDeps({ driver });
    await runChat(
      { talk: talk(FIRST, "Who signs?", "Me."), script: example() },
      deps,
    );
    const results = JSON.stringify(driver.sent[1]?.messages.at(-1));
    expect(results).toContain("The script is good, with 1 change.");
    expect(results).not.toContain("#scene=");
    expect(results).not.toContain("Changed here.");
  });

  test("a change with nothing drawn never reaches the server", async () => {
    const driver = fakeDriver([
      calls([
        use("change_scene", { changes: [{ op: "remove", path: "/ways" }] }),
      ]),
      says("Sorry."),
    ]);
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(server.calls("change_scene")).toHaveLength(0);
    expect(lines.some((line) => line.type === "tool")).toBe(false);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toContain(
      NOTHING_DRAWN,
    );
  });

  test("a tool it was not handed never reaches the server", async () => {
    const driver = fakeDriver([
      calls([use("about_this_server", {})]),
      says("Sorry."),
    ]);
    const { deps, server } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(server.calls("about_this_server")).toHaveLength(0);
  });
});

describe("what the model is sent", () => {
  test("the talk as messages, with the script beside the newest visitor message", async () => {
    const script = example();
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat(
      { talk: talk(FIRST, "Who signs?", "A shift lead."), script },
      deps,
    );
    expect(driver.sent[0]?.messages).toEqual([
      { role: "user", content: FIRST },
      { role: "assistant", content: "Who signs?" },
      {
        role: "user",
        content: [
          { type: "text", text: "A shift lead." },
          { type: "text", text: `${DRAWN_NOW}\n${JSON.stringify(script)}` },
        ],
      },
    ]);
  });

  test("with no script, the newest message is the visitor's words alone", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent[0]?.messages).toEqual([
      { role: "user", content: FIRST },
    ]);
  });

  test("the system prompt is the chat's rules, then the scene format's four parts", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    const system = driver.sent[0]?.system ?? [];
    expect(system[0]?.text).toBe(CHAT_RULES);
    // In the config's form: the short prompt since direction/29.
    expect(system[1]?.text).toBe(
      formatIn(await formatParts(), CONFIG.prompt).join("\n\n"),
    );
  });

  test("the last system block and the last tool are marked for the cache, and nothing else", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    const sent = driver.sent[0];
    expect(sent?.system.map((block) => block.cache_control)).toEqual([
      undefined,
      { type: "ephemeral" },
    ]);
    // Five server tools, get_kit (direction/29), then reply, last, with
    // the mark (direction/25).
    expect(sent?.tools.map((tool) => tool.cache_control)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { type: "ephemeral" },
    ]);
  });

  test("the system prompt and the tools are the same, byte for byte, on two turns", async () => {
    const driver = fakeDriver([says("One."), says("Two.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    await runChat(
      { talk: talk(FIRST, "One.", "More words."), script: example() },
      deps,
    );
    const [one, two] = driver.sent;
    expect(JSON.stringify(two?.system)).toBe(JSON.stringify(one?.system));
    expect(JSON.stringify(two?.tools)).toBe(JSON.stringify(one?.tools));
  });

  test("and the same from a new instance, with a new client", async () => {
    const first = fakeDriver([says("One.")]);
    const second = fakeDriver([says("Two.")]);
    await runChat(
      { talk: talk(FIRST), script: null },
      makeDeps({ driver: first }).deps,
    );
    await runChat(
      { talk: talk(FIRST), script: null },
      makeDeps({ driver: second }).deps,
    );
    expect(JSON.stringify(second.sent[0]?.system)).toBe(
      JSON.stringify(first.sent[0]?.system),
    );
    expect(JSON.stringify(second.sent[0]?.tools)).toBe(
      JSON.stringify(first.sent[0]?.tools),
    );
  });

  test("the tool list and the format are asked of the server once per instance", async () => {
    const driver = fakeDriver([says("One."), says("Two.")]);
    const { deps, server } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    await runChat({ talk: talk(FIRST, "One.", "More."), script: null }, deps);
    expect(
      server.sent.filter((one) => one.method === "tools/list"),
    ).toHaveLength(1);
    expect(server.calls("get_scene_format")).toHaveLength(1);
  });

  test("the model, and the reply's tokens, come from the config", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent[0]?.model).toBe("claude-sonnet-5-5");
    expect(driver.sent[0]?.maxTokens).toBe(1500);
  });
});

describe("the tool calls in a turn", () => {
  test("six run, and the seventh tells the model to answer in words", async () => {
    const driver = fakeDriver((_, index) =>
      index < 7
        ? calls([use("check_scene", { script: broken() })])
        : says("Here is what I have."),
    );
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(server.calls("check_scene")).toHaveLength(6);
    expect(
      lines.filter((line) => line.type === "tool" && line.phase === "start"),
    ).toHaveLength(6);
    expect(JSON.stringify(driver.sent[7]?.messages.at(-1))).toContain(
      TOOLS_SPENT,
    );
    expect(lines.at(-2)).toEqual({
      type: "text",
      text: "Here is what I have.",
    });
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("a model that asks for a tool again after that is ended, with no more calls", async () => {
    const driver = fakeDriver(() =>
      calls([use("check_scene", { script: broken() })]),
    );
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(server.calls("check_scene")).toHaveLength(6);
    expect(driver.sent).toHaveLength(8);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("six in one reply run, and a seventh in it does not", async () => {
    const seven = Array.from({ length: 7 }, () =>
      use("check_scene", { script: broken() }),
    );
    const driver = fakeDriver([calls(seven), says("Done.")]);
    const { deps, server } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(server.calls("check_scene")).toHaveLength(6);
  });
});

describe("the record of use", () => {
  test("a talk's first turn records talk-started, and each tool call its name and how it ended", async () => {
    const driver = fakeDriver([
      calls([use("check_scene", { script: broken() })]),
      calls([use("check_scene", { script: example() })]),
      says("Who signs?"),
    ]);
    const { deps, events } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(events).toEqual([
      { kind: "talk-started", source: "chat", outcome: "fine" },
      {
        kind: "tool-call",
        source: "chat",
        outcome: "refused",
        tool: "check_scene",
      },
      {
        kind: "tool-call",
        source: "chat",
        outcome: "fine",
        tool: "check_scene",
      },
    ]);
  });

  test("a later turn does not record talk-started again", async () => {
    const { deps, events } = makeDeps({ driver: fakeDriver([says("Hello.")]) });
    await runChat(
      { talk: talk(FIRST, "Who signs?", "Me."), script: null },
      deps,
    );
    expect(events).toEqual([]);
  });

  test("a recorder that throws breaks nothing", async () => {
    const { deps } = makeDeps({
      recorder: () => {
        throw new Error("The store is down.");
      },
      driver: fakeDriver([
        calls([use("check_scene", { script: example() })]),
        says("Who signs?"),
      ]),
    });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });
});
