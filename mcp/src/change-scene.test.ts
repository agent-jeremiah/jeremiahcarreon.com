import { describe, expect, test } from "vitest";
import * as scene from "./generated/scene.js";
import { handle } from "./server.ts";

// change_scene, for direction/17: after the first sketch, the model never
// writes a whole script again. It sends only what changes, as JSON Patch
// operations (RFC 6902: add, remove, replace, move). The chat Worker adds
// the script it carries. The server keeps nothing: the script and the
// changes ride with each call. It applies the changes, checks the result
// on the stage's engine, and gives the changed script back, or the
// problems and no script.

const URL_ = "https://mcp.jeremiahcarreon.com/mcp";
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

let id = 0;
async function rpc(method: string, params: unknown) {
  id += 1;
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as { result: unknown };
}

async function change(script: unknown, changes: unknown, caption?: unknown) {
  const body = await rpc("tools/call", {
    name: "change_scene",
    arguments: {
      script,
      changes,
      ...(caption === undefined ? {} : { caption }),
    },
  });
  const result = body.result as {
    isError?: boolean;
    content: { text: string }[];
  };
  return {
    isError: result.isError === true,
    parts: result.content.map((one) => one.text),
    text: result.content.map((one) => one.text).join("\n"),
  };
}

const example = () =>
  clone(scene.EXAMPLE_SCRIPT) as {
    cast: Record<string, unknown>[];
    beats: Record<string, unknown>[];
    troubles: Record<string, unknown>[];
  };

describe("the tool, as an agent sees it", () => {
  test("takes the script and a list of changes, and nothing else", async () => {
    const body = await rpc("tools/list", {});
    const tool = (
      body.result as { tools: { name: string; inputSchema: unknown }[] }
    ).tools.find((one) => one.name === "change_scene");
    expect(tool?.inputSchema).toMatchObject({
      type: "object",
      required: ["script", "changes"],
      additionalProperties: false,
      properties: {
        script: { type: "object" },
        changes: {
          type: "array",
          minItems: 1,
          maxItems: 24,
          items: {
            type: "object",
            required: ["op", "path"],
            properties: {
              op: { enum: ["add", "remove", "replace", "move"] },
            },
          },
        },
      },
    });
  });
});

// Direction/20, fix B: a change's caption on the page is in the visitor's
// own words, sent with the change. The server checks it, as it checks a
// script, and keeps nothing.
describe("a change's caption", () => {
  test("the tool takes one line of at most 80 characters, in the visitor's words", async () => {
    const body = await rpc("tools/list", {});
    const tool = (
      body.result as {
        tools: {
          name: string;
          inputSchema: {
            required: string[];
            properties: Record<string, { description?: string }>;
          };
        }[];
      }
    ).tools.find((one) => one.name === "change_scene");
    expect(tool?.inputSchema.required).toEqual(["script", "changes"]);
    expect(tool?.inputSchema.properties.caption).toMatchObject({
      type: "string",
      maxLength: 80,
    });
    expect(tool?.inputSchema.properties.caption?.description).toMatch(
      /visitor's own words/,
    );
  });

  test("a change with a caption is made as one without, and the caption is not in the script", async () => {
    const changes = [
      { op: "replace", path: "/beats/0/caption", value: "A patient asks." },
    ];
    const plain = await change(example(), changes);
    const told = await change(example(), changes, "Now a patient asks first");
    expect(told.isError).toBe(false);
    expect(told.parts).toEqual(plain.parts);
    expect(told.text).not.toContain("Now a patient asks first");
  });

  test.each([
    ["longer than 80 characters", "Added: ".padEnd(81, "a")],
    ["not words", 5],
    ["empty", " "],
  ])("a caption %s is refused", async (_, caption) => {
    const { isError, text } = await change(
      example(),
      [{ op: "replace", path: "/beats/0/caption", value: "A patient asks." }],
      caption,
    );
    expect(isError).toBe(true);
    expect(text).toMatch(/caption/);
  });

  test("a caption that holds a key is refused, and nothing in it is said back", async () => {
    const marked = ["sk-live", "0123456789abcdefABCDEF"].join("-");
    const { isError, text } = await change(
      example(),
      [{ op: "replace", path: "/beats/0/caption", value: "A patient asks." }],
      `Added ${marked}`,
    );
    expect(isError).toBe(true);
    expect(text).not.toContain(marked);
    expect(text).toMatch(/sample data/i);
  });
});

describe("a good change", () => {
  test("gives back the changed script, checked, with a link that carries it", async () => {
    const script = example();
    const { isError, parts } = await change(script, [
      { op: "replace", path: "/beats/0/caption", value: "A patient asks." },
    ]);
    expect(isError).toBe(false);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatch(/^The script is good, with 1 change\./);
    const changed = JSON.parse(parts[1] ?? "") as ReturnType<typeof example>;
    const expected = example();
    const first = expected.beats[0];
    if (first !== undefined) first.caption = "A patient asks.";
    expect(changed).toEqual(expected);
    const link = /#scene=([A-Za-z0-9_-]+)/.exec(parts[0] ?? "");
    expect(scene.decodeScript(link?.[1] ?? "")).toEqual(expected);
  });

  test("adds a station and a step, with - for the end of a list", async () => {
    const { isError, parts } = await change(example(), [
      {
        op: "add",
        path: "/cast/-",
        value: { id: "printer", object: "label-printer", label: "Labels" },
      },
      {
        op: "add",
        path: "/beats/-",
        value: {
          id: "label",
          title: "Label it",
          caption: "The reply gets its label.",
          verb: "work",
          at: "printer",
        },
      },
    ]);
    expect(isError, parts.join("\n")).toBe(false);
    expect(parts[0]).toMatch(/with 2 changes\./);
    const changed = JSON.parse(parts[1] ?? "") as ReturnType<typeof example>;
    expect(changed.cast.at(-1)?.id).toBe("printer");
    expect(changed.beats.at(-1)?.id).toBe("label");
  });

  test("moves a step, and removes one", async () => {
    const { isError, parts } = await change(example(), [
      { op: "move", from: "/beats/5", path: "/beats/4" },
      { op: "remove", path: "/ways" },
    ]);
    expect(isError, parts.join("\n")).toBe(false);
    const changed = JSON.parse(parts[1] ?? "") as Record<string, unknown> & {
      beats: { id: string }[];
    };
    expect(changed.beats.map((one) => one.id)).toEqual([
      "ask",
      "find",
      "order",
      "pick",
      "approve",
      "draft",
      "send",
    ]);
    expect("ways" in changed).toBe(false);
  });

  test("keeps nothing: the script it was given is not changed", async () => {
    const script = example();
    const before = JSON.stringify(script);
    await change(script, [
      { op: "replace", path: "/beats/0/caption", value: "Changed." },
    ]);
    expect(JSON.stringify(script)).toBe(before);
    const again = await change(script, [
      { op: "replace", path: "/beats/0/caption", value: "Changed." },
    ]);
    expect(again.isError).toBe(false);
  });
});

describe("a change that can't be made", () => {
  test("a result the check finds wrong gets the problems, and no script", async () => {
    const { isError, parts, text } = await change(example(), [
      { op: "replace", path: "/beats/0/at", value: "nowhere" },
    ]);
    expect(isError).toBe(true);
    expect(parts).toHaveLength(1);
    expect(text).toContain("/beats/0/at: names a station that is not in cast");
    expect(text).not.toContain("#scene=");
  });

  test.each([
    [
      "a path that is not in the script",
      [{ op: "replace", path: "/beats/40/caption", value: "x" }],
      "/changes/0: its path is not in the script",
    ],
    [
      "a path that does not start with /",
      [{ op: "remove", path: "beats" }],
      "/changes/0: its path is not in the script",
    ],
    [
      "a move from a place that is not there",
      [{ op: "move", from: "/beats/40", path: "/beats/0" }],
      "/changes/0: its from is not in the script",
    ],
    [
      "an add or replace with no value",
      [{ op: "add", path: "/cast/-" }],
      "/changes/0: needs a value",
    ],
    [
      "an op it does not take",
      [{ op: "copy", from: "/beats/0", path: "/beats/-" }],
      "/changes/0: op must be add, remove, replace, or move",
    ],
    [
      "the second change, when the first is fine",
      [
        { op: "replace", path: "/beats/0/caption", value: "Fine." },
        { op: "remove", path: "/nowhere" },
      ],
      "/changes/1: its path is not in the script",
    ],
  ])("%s is told where, and changes nothing", async (_, changes, problem) => {
    const { isError, text } = await change(example(), changes);
    expect(isError).toBe(true);
    expect(text).toContain(problem);
    expect(text).not.toContain("#scene=");
  });

  test("more than 24 changes are refused", async () => {
    const many = Array.from({ length: 25 }, () => ({
      op: "replace",
      path: "/beats/0/caption",
      value: "Again.",
    }));
    const { isError, text } = await change(example(), many);
    expect(isError).toBe(true);
    expect(text).toMatch(/takes script and changes/);
  });

  test("a change that holds a key is refused, and nothing in it is said back", async () => {
    const marked = ["sk-live", "0123456789abcdefABCDEF"].join("-");
    const { isError, text } = await change(example(), [
      { op: "replace", path: "/beats/0/caption", value: `Uses ${marked}.` },
    ]);
    expect(isError).toBe(true);
    expect(text).not.toContain(marked);
    expect(text).toMatch(/sample data/i);
  });

  test.each([
    ["nothing", {}],
    ["no changes", { script: {} }],
    ["changes that are not a list", { script: {}, changes: "all of it" }],
    ["a script that is text", { script: "a script", changes: [] }],
    ["more", { script: {}, changes: [], more: 1 }],
  ])("refuses %s, and says what it takes", async (_, args) => {
    const body = await rpc("tools/call", {
      name: "change_scene",
      arguments: args,
    });
    const result = body.result as {
      isError?: boolean;
      content: { text: string }[];
    };
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toMatch(/takes script and changes/);
  });
});
