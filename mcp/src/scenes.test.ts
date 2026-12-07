import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import * as scene from "./generated/scene.js";
import { handle } from "./server.ts";

// Scenes as scripts. From direction/07, redone for the job folders in
// direction/14, slice 0. get_scene_format gives the script's schema, the
// kits (the shared one, and each job folder's) with one line for each
// object, kind of job, and verb, and one small worked example. check_scene
// checks a visitor's script with the stage's own engine, and gives either
// what is wrong or a link to /create with the script after the #. A script
// that looks like it holds a key, a patient, or an address is refused, and
// nothing in it is said back.
//
// These tests run against src/generated/scene.js, the file the Worker
// imports. The build bundles it from the site's code, so the server reads
// the same rules, the same engine, and the same job folders as the site.

const URL_ = "https://mcp.jeremiahcarreon.com/mcp";
const GENERATED = new URL("./generated/scene.js", import.meta.url);
const DECLARED = new URL("./generated/scene.d.ts", import.meta.url);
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

describe("the generated file the Worker imports", () => {
  const text = readFileSync(GENERATED, "utf8");

  test("stands alone: it imports nothing, and no import.meta.glob is left in it", () => {
    expect(text).not.toMatch(/^\s*import\s/m);
    expect(text).not.toMatch(/\bimport\(/);
    expect(text).not.toContain("import.meta.glob");
  });

  test("holds every job folder that is on, as a kit", () => {
    const kits = scene.KITS.map((kit) => kit.kit);
    expect(kits[0]).toBe(scene.SHARED);
    expect(kits.length).toBeGreaterThan(1);
    for (const kit of kits.slice(1)) {
      expect(scene.checkScript(scene.visitorScript(kit))).toEqual({ ok: true });
    }
  });

  test("gives exactly what its declaration says, so the type check reads the truth", () => {
    const declared = [
      ...readFileSync(DECLARED, "utf8").matchAll(
        /^export declare (?:const|function) (\w+)/gm,
      ),
    ]
      .map((match) => match[1])
      .sort();
    expect(Object.keys(scene).sort()).toEqual(declared);
  });
});

// Direction/27, experiment A: the chat's prompt may hold the shared kit
// only, and the model reads a job's kit when it picks that job. An outside
// agent may use it the same way. Routine.
describe("get_kit", () => {
  test("gives one kit, exactly as get_scene_format lists it", async () => {
    for (const kit of scene.KITS as { kit: string }[]) {
      const { isError, parts } = await call("get_kit", { kit: kit.kit });
      expect(isError, kit.kit).toBe(false);
      expect(parts).toHaveLength(1);
      expect(JSON.parse(parts[0] ?? "")).toEqual(kit);
    }
  });

  test("a kit it doesn't have gets the names of the ones it does, and nothing said back", async () => {
    const { isError, text } = await call("get_kit", { kit: "no-such-kit" });
    expect(isError).toBe(true);
    expect(text).not.toContain("no-such-kit");
    for (const kit of scene.KITS as { kit: string }[]) {
      expect(text).toContain(kit.kit);
    }
  });

  test("anything but one kit's name is refused", async () => {
    for (const args of [{}, { kit: 3 }, { kit: "shared", more: true }]) {
      const { isError } = await call("get_kit", args);
      expect(isError, JSON.stringify(args)).toBe(true);
    }
  });
});

describe("get_scene_format", () => {
  test("gives a few words on how to use it, then the schema, the kits, and a worked example, each as JSON", async () => {
    const { isError, parts } = await call("get_scene_format");
    expect(isError).toBe(false);
    expect(parts).toHaveLength(4);
    expect(parts[0]).toMatch(/script/i);
    expect(JSON.parse(parts[1] ?? "")).toEqual(scene.SCRIPT_SCHEMA);
    expect(JSON.parse(parts[2] ?? "")).toEqual(scene.KITS);
    expect(JSON.parse(parts[3] ?? "")).toEqual(scene.EXAMPLE_SCRIPT);
  });

  test("the kits are the shared kit and each folder's, each object, kind, and verb with one line", async () => {
    const { parts } = await call("get_scene_format");
    const kits = JSON.parse(parts[2] ?? "") as {
      kit: string;
      objects: { object: string; line: string }[];
      kinds: { kind: string; line: string }[];
      verbs: { verb: string; line: string }[];
    }[];
    expect(kits[0]?.kit).toBe("shared");
    for (const kit of kits) {
      for (const one of [...kit.objects, ...kit.kinds, ...kit.verbs]) {
        expect(
          one.line.length,
          `${kit.kit}: ${JSON.stringify(one)}`,
        ).toBeGreaterThan(10);
      }
    }
  });

  test("says a script uses the shared kit and at most one job's kit", async () => {
    const { parts } = await call("get_scene_format");
    expect(parts[0]).toMatch(/shared kit/i);
    expect(parts[0]).toMatch(/at most one/i);
  });

  test("the schema has no poses and no pixels", async () => {
    const { parts } = await call("get_scene_format");
    for (const word of ["poses", '"dx"', '"duration"', '"code"']) {
      expect(parts[1]).not.toContain(word);
    }
  });

  test("its worked example passes check_scene", async () => {
    const { parts } = await call("get_scene_format");
    const { isError, text } = await call("check_scene", {
      script: JSON.parse(parts[3] ?? "") as unknown,
    });
    expect(isError).toBe(false);
    expect(text).toContain("https://jeremiahcarreon.com/create#scene=");
  });

  test("says how to use it, and that a key or a patient never goes in", async () => {
    const { parts } = await call("get_scene_format");
    expect(parts[0]).toMatch(/check_scene/);
    expect(parts[0]).toMatch(/never a key/i);
    expect(parts[0]).toMatch(/patient/i);
  });

  test("takes no arguments", async () => {
    const { isError } = await call("get_scene_format", { anything: 1 });
    expect(isError).toBe(true);
  });
});

describe("check_scene", () => {
  test("a good script gets a link to /create that carries it", async () => {
    const { isError, text } = await call("check_scene", {
      script: scene.EXAMPLE_SCRIPT,
    });
    expect(isError).toBe(false);
    const link =
      /https:\/\/jeremiahcarreon\.com\/create#scene=([A-Za-z0-9_-]+)/.exec(
        text,
      );
    expect(link).not.toBeNull();
    expect(scene.decodeScript(link?.[1] ?? "")).toEqual(scene.EXAMPLE_SCRIPT);
  });

  test("every job's own script, as a visitor's, passes", async () => {
    for (const kit of scene.KITS) {
      const job = kit.kit === scene.SHARED ? "prior-authorization" : kit.kit;
      const { isError, text } = await call("check_scene", {
        script: scene.visitorScript(job),
      });
      expect(isError, `${job}: ${text}`).toBe(false);
    }
  });

  test("a script with problems gets the list of them, and no link", async () => {
    const script = clone(scene.EXAMPLE_SCRIPT) as {
      beats: Record<string, unknown>[];
    };
    const first = script.beats[0];
    if (first !== undefined) first.at = "nowhere";
    const { isError, text } = await call("check_scene", { script });
    expect(isError).toBe(true);
    expect(text).toContain("/beats/0/at: names a station that is not in cast");
    expect(text).not.toContain("#scene=");
  });

  test("a script that mixes two job folders is told so, and what to use instead", async () => {
    const [, first, second] = scene.KITS;
    if (first === undefined || second === undefined) {
      throw new Error("This test needs two folders that are on.");
    }
    const script = clone(scene.visitorScript(first.kit)) as {
      cast: Record<string, unknown>[];
    };
    const station = script.cast[0];
    if (station !== undefined) station.object = second.objects[0]?.object;
    const { isError, text } = await call("check_scene", { script });
    expect(isError).toBe(true);
    expect(text).toContain(
      `is in the kit ${second.kit} (${second.title}). The script's kit is ${first.kit}.`,
    );
    expect(text).toMatch(/the shared kit has |The shared kit has nothing/);
  });

  test("a visitor's script with poses is refused, with no link", async () => {
    const script = clone(scene.EXAMPLE_SCRIPT) as {
      beats: Record<string, unknown>[];
    };
    const second = script.beats[1];
    if (second !== undefined) second.poses = [{ pose: {}, duration: 300 }];
    const { isError, text } = await call("check_scene", { script });
    expect(isError).toBe(true);
    expect(text).toContain("has poses, which is not allowed");
    expect(text).not.toContain("#scene=");
  });

  test("a script that holds a key is refused, and nothing in it is said back", async () => {
    const script = clone(scene.EXAMPLE_SCRIPT) as {
      beats: Record<string, unknown>[];
    };
    const marked = "sk-live-0123456789abcdefABCDEF";
    const first = script.beats[0];
    if (first !== undefined) first.caption = `It uses ${marked}.`;
    const { isError, text } = await call("check_scene", { script });
    expect(isError).toBe(true);
    expect(text).not.toContain(marked);
    expect(text).toMatch(/sample data/i);
  });

  test.each([
    ["nothing", {}],
    ["a script that is text", { script: "a script" }],
    ["a script and more", { script: {}, more: 1 }],
  ])("refuses %s, and says what it takes", async (_, args) => {
    const { isError, text } = await call("check_scene", args);
    expect(isError).toBe(true);
    expect(text).toMatch(/takes script/);
  });

  test("keeps nothing: the same script gives the same answer", async () => {
    const one = await call("check_scene", { script: scene.EXAMPLE_SCRIPT });
    const two = await call("check_scene", { script: scene.EXAMPLE_SCRIPT });
    expect(two).toEqual(one);
  });
});
