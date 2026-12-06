import { describe, expect, test } from "vitest";
import {
  decodeScene,
  EXAMPLE_SCENE,
  PLAYER_URL,
  SCENE_SCHEMA,
} from "../../site/src/lib/scene-schema.ts";
import { handle } from "./server.ts";

// Scenes as data, for "animate your own workflow". get_scene_format gives
// the schema the site's own jobs use, and one small worked example.
// check_scene checks a visitor's scene, and gives either what is wrong or
// a link to the site's player with the scene after the #. A scene that
// looks like it holds a key, a patient, or an address is refused, and
// nothing in it is said back.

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
  test("gives the site's own schema and a worked example, each as JSON", async () => {
    const { isError, parts } = await call("get_scene_format");
    expect(isError).toBe(false);
    expect(parts).toHaveLength(3);
    expect(parts[0]).toMatch(/schema/i);
    expect(JSON.parse(parts[1] ?? "")).toEqual(SCENE_SCHEMA);
    expect(JSON.parse(parts[2] ?? "")).toEqual(EXAMPLE_SCENE);
  });

  test("says how to use it, and that a key or a patient never goes in", async () => {
    const { parts } = await call("get_scene_format");
    expect(parts[0]).toMatch(/check_scene/);
    expect(parts[0]).toMatch(/no key|never a key/i);
    expect(parts[0]).toMatch(/sample data/i);
  });

  test("takes no arguments", async () => {
    expect((await call("get_scene_format", { x: 1 })).isError).toBe(true);
  });
});

describe("check_scene", () => {
  test("a good scene gets a link to the player that carries it", async () => {
    const { isError, text } = await call("check_scene", {
      scene: EXAMPLE_SCENE,
    });
    expect(isError).toBe(false);
    const link = /https:\/\/\S+#scene=([A-Za-z0-9_-]+)/.exec(text);
    expect(link?.[0].startsWith(`${PLAYER_URL}#scene=`)).toBe(true);
    expect(decodeScene(link?.[1] ?? "")).toEqual(EXAMPLE_SCENE);
  });

  test("a scene with problems gets the list of them, and no link", async () => {
    const scene = clone(EXAMPLE_SCENE) as unknown as {
      steps: { station: string }[];
    };
    if (scene.steps[0]) scene.steps[0].station = "nowhere";
    const { isError, text } = await call("check_scene", { scene });
    expect(isError).toBe(true);
    expect(text).toContain(
      "/steps/0/station: names a station that is not in stations",
    );
    expect(text).not.toContain("#scene=");
  });

  test("a scene that holds a key is refused, and nothing in it is said back", async () => {
    const scene = clone(EXAMPLE_SCENE) as unknown as {
      stations: { label: string }[];
    };
    if (scene.stations[0]) {
      scene.stations[0].label = "Key sk-live-0123456789abcdefABCDEF";
    }
    const { isError, text } = await call("check_scene", { scene });
    expect(isError).toBe(true);
    expect(text).not.toContain("sk-live");
    expect(text).toMatch(/not into this chat/i);
  });

  test.each([
    ["no scene", {}],
    ["more than it asks for", { scene: EXAMPLE_SCENE, extra: true }],
    ["a scene that is not an object", { scene: "a scene" }],
  ])("refuses %s", async (_, args) => {
    expect((await call("check_scene", args)).isError).toBe(true);
  });

  test("keeps nothing: the same scene gives the same answer", async () => {
    const first = await call("check_scene", { scene: EXAMPLE_SCENE });
    await call("check_scene", { scene: { stations: [] } });
    expect(await call("check_scene", { scene: EXAMPLE_SCENE })).toEqual(first);
  });
});
