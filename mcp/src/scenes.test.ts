import { describe, expect, test } from "vitest";
import { KIT } from "../../site/src/kit/kit.ts";
import { VERBS } from "../../site/src/kit/script.ts";
import {
  decodeScript,
  EXAMPLE_SCRIPT,
  KIT_LINES,
  PLAYER_URL,
  SCRIPT_SCHEMA,
  VERB_LINES,
} from "../../site/src/lib/scene-schema.ts";
import { handle } from "./server.ts";

// Scenes as scripts, for "animate your own workflow". From direction/07.
// get_scene_format gives the script's schema, the kit's objects each with
// one line on what it is, the verbs, and one small worked example.
// check_scene checks a visitor's script, and gives either what is wrong or
// a link to the site's player with the script after the #. A script that
// looks like it holds a key, a patient, or an address is refused, and
// nothing in it is said back. A visitor's script may not carry poses.

const URL_ = "https://mcp.jeremiahcarreon.com/mcp";
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

let id = 0;
async function call(name: string, args: unknown = {}) {
  id += 1;
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  return {
    isError: body.result.isError === true,
    parts: body.result.content.map((one) => one.text),
    text: body.result.content.map((one) => one.text).join("\n"),
  };
}

describe("get_scene_format", () => {
  test("gives the script's schema, the kit, the verbs, and a worked example, each as JSON", async () => {
    const { isError, parts } = await call("get_scene_format");
    expect(isError).toBe(false);
    expect(parts).toHaveLength(5);
    expect(parts[0]).toMatch(/script/i);
    expect(JSON.parse(parts[1] ?? "")).toEqual(SCRIPT_SCHEMA);
    expect(JSON.parse(parts[2] ?? "")).toEqual(KIT_LINES);
    expect(JSON.parse(parts[3] ?? "")).toEqual(VERB_LINES);
    expect(JSON.parse(parts[4] ?? "")).toEqual(EXAMPLE_SCRIPT);
  });

  test("the kit is every object in the kit, each with its one line", async () => {
    const { parts } = await call("get_scene_format");
    const kit = JSON.parse(parts[2] ?? "") as {
      object: string;
      line: string;
    }[];
    expect(kit.map((one) => one.object)).toEqual(Object.keys(KIT));
    for (const one of kit) {
      expect(one.line).toBe(KIT[one.object as keyof typeof KIT].line);
    }
  });

  test("the verbs are the script's verbs, in order", async () => {
    const { parts } = await call("get_scene_format");
    const verbs = JSON.parse(parts[3] ?? "") as { verb: string }[];
    expect(verbs.map((one) => one.verb)).toEqual([...VERBS]);
  });

  test("the schema has no poses and no pixels", async () => {
    const { parts } = await call("get_scene_format");
    for (const engine of ['"poses"', '"pose"', '"parts"', '"dx"', '"camera"']) {
      expect(parts[1], engine).not.toContain(engine);
    }
  });

  test("its worked example passes check_scene", async () => {
    const { parts } = await call("get_scene_format");
    const { isError, text } = await call("check_scene", {
      script: JSON.parse(parts[4] ?? "") as unknown,
    });
    expect(isError).toBe(false);
    expect(text).toContain(`${PLAYER_URL}#scene=`);
  });

  test("says how to use it, and that a key or a patient never goes in", async () => {
    const { parts } = await call("get_scene_format");
    expect(parts[0]).toMatch(/check_scene/);
    expect(parts[0]).toMatch(/no key|never a key/i);
    expect(parts[0]).toMatch(/sample data/i);
    expect(parts[0]).toMatch(/no poses/i);
  });

  test("takes no arguments", async () => {
    expect((await call("get_scene_format", { x: 1 })).isError).toBe(true);
  });
});

describe("check_scene", () => {
  test("a good script gets a link to the player that carries it", async () => {
    const { isError, text } = await call("check_scene", {
      script: EXAMPLE_SCRIPT,
    });
    expect(isError).toBe(false);
    const link = /https:\/\/\S+#scene=([A-Za-z0-9_-]+)/.exec(text);
    expect(link?.[0].startsWith(`${PLAYER_URL}#scene=`)).toBe(true);
    expect(decodeScript(link?.[1] ?? "")).toEqual(EXAMPLE_SCRIPT);
  });

  test("a script with problems gets the list of them, and no link", async () => {
    const script = clone(EXAMPLE_SCRIPT) as unknown as {
      beats: { at: string }[];
    };
    if (script.beats[0]) script.beats[0].at = "nowhere";
    const { isError, text } = await call("check_scene", { script });
    expect(isError).toBe(true);
    expect(text).toContain("/beats/0/at: names a station that is not in cast");
    expect(text).not.toContain("#scene=");
  });

  test("a visitor's script with poses is refused, with no link", async () => {
    const script = clone(EXAMPLE_SCRIPT) as unknown as {
      beats: Record<string, unknown>[];
    };
    if (script.beats[1]) script.beats[1].poses = [{ pose: {}, duration: 300 }];
    const { isError, text } = await call("check_scene", { script });
    expect(isError).toBe(true);
    expect(text).toContain("/beats/1: has poses, which is not allowed");
    expect(text).not.toContain("#scene=");
  });

  test("a script that holds a key is refused, and nothing in it is said back", async () => {
    const script = clone(EXAMPLE_SCRIPT) as unknown as {
      cast: { label: string }[];
    };
    if (script.cast[0]) {
      script.cast[0].label = "Key sk-live-0123456789abcdefABCDEF";
    }
    const { isError, text } = await call("check_scene", { script });
    expect(isError).toBe(true);
    expect(text).not.toContain("sk-live");
    expect(text).toMatch(/not into this chat/i);
  });

  test.each([
    ["no script", {}],
    ["more than it asks for", { script: EXAMPLE_SCRIPT, extra: true }],
    ["a script that is not an object", { script: "a script" }],
    ["the old name for it", { scene: EXAMPLE_SCRIPT }],
  ])("refuses %s", async (_, args) => {
    expect((await call("check_scene", args)).isError).toBe(true);
  });

  test("keeps nothing: the same script gives the same answer", async () => {
    const first = await call("check_scene", { script: EXAMPLE_SCRIPT });
    await call("check_scene", { script: { cast: [] } });
    expect(await call("check_scene", { script: EXAMPLE_SCRIPT })).toEqual(
      first,
    );
  });
});
