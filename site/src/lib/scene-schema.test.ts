import { describe, expect, test } from "vitest";
import { scene as priorAuthorization } from "../jobs/prior-authorization";
import {
  checkScene,
  decodeScene,
  encodeScene,
  EXAMPLE_SCENE,
  MAX_SCENE_BYTES,
  PLAYER_URL,
  playerLink,
  SCENE_SCHEMA,
} from "./scene-schema";

// One format for a scene, used by the site's own jobs and by a visitor's.
// It is a JSON Schema, checked by a small checker in the same file, so
// the site and the MCP server read the same rules. On top of the schema
// it checks that names point at real things, and that no word in a scene
// looks like a key, a patient's details, or an address. A scene that does
// is refused, and nothing in it is said back.
//
// The shapes below are made up. The email, phone, and street are put
// together when the test runs, so no such value sits in the repo as text.

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("the format", () => {
  test("is a JSON Schema of the 2020-12 draft, and plain JSON", () => {
    expect(SCENE_SCHEMA.$schema).toBe(
      "https://json-schema.org/draft/2020-12/schema",
    );
    expect(JSON.parse(JSON.stringify(SCENE_SCHEMA))).toEqual(SCENE_SCHEMA);
  });

  test("the site's own prior authorization scene, with its failing run, passes", () => {
    expect(checkScene(priorAuthorization)).toEqual({ ok: true });
  });

  test("the worked example passes, and is small", () => {
    expect(checkScene(EXAMPLE_SCENE)).toEqual({ ok: true });
    expect(JSON.stringify(EXAMPLE_SCENE).length).toBeLessThan(2000);
  });
});

describe("what it finds wrong, by where it is", () => {
  test.each([
    [
      "no stations",
      (s: Record<string, unknown>) => {
        delete s.stations;
      },
      "(root): needs stations",
    ],
    [
      "a step at a station that is not there",
      (s: { steps: { station: string }[] }) => {
        if (s.steps[0]) s.steps[0].station = "nowhere";
      },
      "/steps/0/station: names a station that is not in stations",
    ],
    [
      "a failing run at a step that is not there",
      (s: { failure: { at: string } }) => {
        s.failure.at = "nowhere";
      },
      "/failure/at: names a step that is not in steps",
    ],
    [
      "a pose for a part that is not there",
      (s: { steps: { pose: Record<string, unknown> }[] }) => {
        if (s.steps[1]) s.steps[1].pose.ghost = { o: 1 };
      },
      "/steps/1/pose/ghost: names a part that is not in parts",
    ],
    [
      "a change it does not know",
      (s: { parts: Record<string, Record<string, unknown> | undefined> }) => {
        if (s.parts.robot) s.parts.robot.z = 3;
      },
      "/parts/robot: has z, which is not allowed",
    ],
    [
      "a part more than solid",
      (s: { parts: Record<string, Record<string, unknown> | undefined> }) => {
        if (s.parts.robot) s.parts.robot.o = 2;
      },
      "/parts/robot/o: must be at most 1",
    ],
    [
      "a delay as text",
      (s: { steps: { delays?: Record<string, unknown> }[] }) => {
        if (s.steps[0]) s.steps[0].delays = { robot: "soon" };
      },
      "/steps/0/delays/robot: must be a number",
    ],
    [
      "a caption too long",
      (s: { failure: { beats: { caption: string }[] } }) => {
        if (s.failure.beats[0]) s.failure.beats[0].caption = "a".repeat(200);
      },
      "/failure/beats/0/caption: must be at most 120 characters",
    ],
    [
      "no steps",
      (s: { steps: unknown[] }) => {
        s.steps = [];
      },
      "/steps: needs at least 1 item",
    ],
    [
      "a part named with capitals",
      (s: { parts: Record<string, unknown> }) => {
        s.parts.Robot = {};
      },
      "/parts: has a name that is not lower case letters, digits, and dashes",
    ],
  ])("%s", (_, change, problem) => {
    const scene = clone(EXAMPLE_SCENE) as never;
    (change as (s: never) => void)(scene);
    const result = checkScene(scene);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems).toContain(problem);
  });

  test("lists every problem, not only the first", () => {
    const scene = clone(EXAMPLE_SCENE) as unknown as {
      steps: { station: string }[];
      failure: { at: string };
    };
    if (scene.steps[0]) scene.steps[0].station = "nowhere";
    scene.failure.at = "nowhere";
    const result = checkScene(scene);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.length).toBeGreaterThanOrEqual(2);
  });

  test("a scene that is not an object at all", () => {
    expect(checkScene("a scene")).toEqual({
      ok: false,
      problems: ["(root): must be an object"],
    });
  });
});

describe("words it refuses, and never says back", () => {
  test.each([
    ["an API key in a caption", "Uses sk-live-0123456789abcdefABCDEF here."],
    ["a cloud key", "AKIAABCDEFGHIJKLMNOP"],
    ["a bearer token", "Bearer abcdefghijklmnopqrstuvwx"],
    ["an email address", `Mail it to ${["someone", "example.com"].join("@")}`],
    ["a phone number", `Call ${["555", "010", "0199"].join("-")} now`],
    ["a street address", `Goes to ${["12", "Sample", "Street"].join(" ")}`],
    ["a date of birth", "Born 1970-01-01"],
    ["a record number", "Patient 1234567"],
    ["a patient marker", "Check the MRN first"],
    ["a word for a secret", "The password is checked"],
  ])("%s", (_, words) => {
    for (const where of ["caption", "label", "part"] as const) {
      const scene = clone(EXAMPLE_SCENE) as unknown as {
        stations: { label: string }[];
        parts: Record<string, unknown>;
        failure: { beats: { caption: string }[] };
      };
      if (where === "caption" && scene.failure.beats[0]) {
        scene.failure.beats[0].caption = words;
      }
      if (where === "label" && scene.stations[0]) {
        scene.stations[0].label = words;
      }
      if (where === "part") {
        scene.parts[words.toLowerCase().replace(/[^a-z0-9]+/g, "-")] = {};
      }
      const result = checkScene(scene);
      if (where === "part" && result.ok) continue;
      expect(result.ok, `${where}: ${words}`).toBe(false);
      if (!result.ok) {
        expect(result.refused, `${where}: ${words}`).toBe(true);
        expect(result.problems.join(" ")).not.toContain(words);
        expect(result.problems.join(" ").toLowerCase()).not.toContain(
          words.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        );
      }
    }
  });

  test("a key used as a part's name is refused too", () => {
    const scene = clone(EXAMPLE_SCENE) as unknown as {
      parts: Record<string, unknown>;
    };
    scene.parts["sk-live-0123456789abcdef0123"] = {};
    const result = checkScene(scene);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.refused).toBe(true);
      expect(result.problems.join(" ")).not.toContain("sk-live");
    }
  });

  test("the site's own captions and labels pass", () => {
    expect(checkScene(priorAuthorization).ok).toBe(true);
  });
});

describe("the link to the player", () => {
  test("carries the scene after the #, and reads back the same", () => {
    const link = playerLink(EXAMPLE_SCENE);
    expect(link.startsWith(`${PLAYER_URL}#scene=`)).toBe(true);
    const carried = link.slice(link.indexOf("#scene=") + "#scene=".length);
    expect(carried).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeScene(carried)).toEqual(EXAMPLE_SCENE);
  });

  test("reads back words outside plain ASCII", () => {
    const scene = clone(EXAMPLE_SCENE);
    if (scene.stations[0]) scene.stations[0].label = "Café desk";
    expect(decodeScene(encodeScene(scene))).toEqual(scene);
  });

  test("gives nothing for a carried scene that is not one", () => {
    expect(decodeScene("not base64 at all!")).toBeNull();
    expect(decodeScene(encodeScene("text"))).toBeNull();
  });

  test("a scene over the size limit is a problem", () => {
    const scene = clone(EXAMPLE_SCENE) as unknown as {
      parts: Record<string, unknown>;
    };
    for (let at = 0; at < 900; at++) {
      scene.parts[`p-${String(at)}`] = { o: 1, dx: 10, dy: 10 };
    }
    const result = checkScene(scene, { forLink: true });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problems.join(" ")).toContain(
        `larger than ${String(MAX_SCENE_BYTES)} bytes`,
      );
    }
  });
});
