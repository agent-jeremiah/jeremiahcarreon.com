import { describe, expect, test } from "vitest";
import { script as priorAuthorization } from "../jobs/prior-authorization.script";
import { KIT } from "../kit/kit";
import { compile, VERBS } from "../kit/script";
import {
  checkScript,
  decodeScript,
  encodeScript,
  EXAMPLE_SCRIPT,
  KIT_LINES,
  MAX_SCRIPT_BYTES,
  PLAYER_URL,
  playerLink,
  SCRIPT_SCHEMA,
  VERB_LINES,
} from "./scene-schema";

// The format a visitor's agent writes a scene in. From direction/07: it is
// the script's, not the engine's. A cast from the kit's objects, beats with
// a fixed list of verbs, captions, troubles, and ways out. No poses and no
// pixels. The engine does the choreography.
//
// It is a JSON Schema, checked by a small checker in the same file, so the
// site and the MCP server read the same rules. On top of the schema it
// checks that names point at real things, that the engine can play the
// script as a visitor's, and that no word looks like a key, a patient's
// details, or an address. A script that does is refused, and nothing in it
// is said back.
//
// The shapes below are made up. The email, phone, and street are put
// together when the test runs, so no such value sits in the repo as text.

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

type Loose = Record<string, unknown> & {
  cast: Record<string, unknown>[];
  values: unknown[];
  beats: Record<string, unknown>[];
  troubles: (Record<string, unknown> & { beats: Record<string, unknown>[] })[];
  ways: Record<string, unknown>;
};
const example = () => clone(EXAMPLE_SCRIPT) as unknown as Loose;
const at = <T>(list: T[], index: number): T => {
  const one = list[index];
  if (one === undefined) throw new Error(`Nothing at ${String(index)}.`);
  return one;
};

/** Every rule in the schema, with where it is. */
function rules(
  rule: unknown,
  path = "",
  out: [string, Record<string, unknown>][] = [],
) {
  if (typeof rule !== "object" || rule === null) return out;
  const record = rule as Record<string, unknown>;
  if (typeof record.type === "string") out.push([path, record]);
  for (const [key, inner] of Object.entries(record)) {
    if (key === "enum") continue;
    rules(inner, `${path}/${key}`, out);
  }
  return out;
}

/** Every name the schema lets a script use. */
function propertyNames(rule: unknown, out = new Set<string>()) {
  if (typeof rule !== "object" || rule === null) return out;
  const record = rule as Record<string, unknown>;
  if (typeof record.properties === "object" && record.properties !== null) {
    for (const name of Object.keys(record.properties)) out.add(name);
  }
  for (const inner of Object.values(record)) propertyNames(inner, out);
  return out;
}

/** The site's own script, without its marks for the code view. */
function withoutCodeMarks(script: unknown): unknown {
  if (Array.isArray(script)) return script.map(withoutCodeMarks);
  if (typeof script !== "object" || script === null) return script;
  return Object.fromEntries(
    Object.entries(script)
      .filter(([key]) => key !== "code")
      .map(([key, value]) => [key, withoutCodeMarks(value)]),
  );
}

describe("the format is the script's", () => {
  test("is a JSON Schema of the 2020-12 draft, and plain JSON", () => {
    expect(SCRIPT_SCHEMA.$schema).toBe(
      "https://json-schema.org/draft/2020-12/schema",
    );
    expect(JSON.parse(JSON.stringify(SCRIPT_SCHEMA))).toEqual(SCRIPT_SCHEMA);
  });

  test("has a cast, beats, troubles, values, and ways out, and nothing else at the top", () => {
    expect(Object.keys(SCRIPT_SCHEMA.properties).sort()).toEqual(
      ["beats", "cast", "troubles", "values", "ways"].sort(),
    );
    expect(SCRIPT_SCHEMA.required).toEqual(["cast", "beats"]);
    expect(SCRIPT_SCHEMA.additionalProperties).toBe(false);
  });

  test("a station is one of the kit's objects, from the kit itself", () => {
    expect(SCRIPT_SCHEMA.$defs.member.properties.object.enum).toEqual(
      Object.keys(KIT),
    );
  });

  test("a beat's verb is one of the script's verbs, from the script itself", () => {
    expect(SCRIPT_SCHEMA.$defs.beat.properties.verb.enum).toEqual([...VERBS]);
    expect(SCRIPT_SCHEMA.$defs.step.properties.verb.enum).toEqual([...VERBS]);
  });

  test("has no poses and no pixels anywhere", () => {
    const names = propertyNames(SCRIPT_SCHEMA);
    for (const engine of [
      "poses",
      "pose",
      "parts",
      "delays",
      "opening",
      "frames",
      "camera",
      "dx",
      "dy",
      "x",
      "y",
      "duration",
    ]) {
      expect(names.has(engine), engine).toBe(false);
    }
    expect(
      rules(SCRIPT_SCHEMA).some(([, rule]) => rule.type === "number"),
    ).toBe(false);
  });

  test("every word has a length limit, and every list and map a size limit", () => {
    for (const [path, rule] of rules(SCRIPT_SCHEMA)) {
      if (rule.type === "string" && rule.enum === undefined) {
        expect(rule.maxLength, path).toBeTypeOf("number");
        expect(rule.maxLength as number, path).toBeLessThanOrEqual(120);
      }
      if (rule.type === "array") {
        expect(rule.maxItems, path).toBeTypeOf("number");
      }
      if (rule.type === "object" && rule.additionalProperties !== false) {
        expect(rule.maxProperties, path).toBeTypeOf("number");
      }
    }
  });
});

describe("the kit and the verbs, as a visitor's agent reads them", () => {
  test("each kit object, with its one line, from the kit itself", () => {
    expect(KIT_LINES).toEqual(
      Object.entries(KIT).map(([object, one]) => ({ object, line: one.line })),
    );
  });

  test("each verb, in order, with one line on what the stage does", () => {
    expect(VERB_LINES.map((one) => one.verb)).toEqual([...VERBS]);
    for (const one of VERB_LINES) {
      expect(one.line.length, one.verb).toBeGreaterThan(10);
      expect(one.line.length, one.verb).toBeLessThanOrEqual(160);
    }
  });
});

describe("the worked example", () => {
  test("passes, plays as a visitor's script, and is small", () => {
    expect(checkScript(EXAMPLE_SCRIPT)).toEqual({ ok: true });
    expect(checkScript(EXAMPLE_SCRIPT, { forLink: true })).toEqual({
      ok: true,
    });
    const scene = compile(EXAMPLE_SCRIPT, { visitor: true });
    expect(scene.steps).toHaveLength(EXAMPLE_SCRIPT.beats.length);
    expect(JSON.stringify(EXAMPLE_SCRIPT).length).toBeLessThan(2000);
  });

  test("uses at least one trouble, and no escape hatch", () => {
    expect(EXAMPLE_SCRIPT.troubles.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(EXAMPLE_SCRIPT)).not.toContain("poses");
  });
});

describe("the site's own script", () => {
  test("prior authorization passes, once its marks for the code view are out", () => {
    expect(checkScript(withoutCodeMarks(priorAuthorization))).toEqual({
      ok: true,
    });
  });

  test("a mark for the code view is not part of a visitor's script", () => {
    const result = checkScript(priorAuthorization);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problems).toContain(
        "/troubles/0/beats/0: has code, which is not allowed",
      );
    }
  });
});

describe("a visitor's script may not carry poses", () => {
  test.each([
    [
      "in a beat",
      (s: Loose) => {
        at(s.beats, 1).poses = [{ pose: {}, duration: 300 }];
      },
      "/beats/1: has poses, which is not allowed",
    ],
    [
      "in a trouble's beat",
      (s: Loose) => {
        at(at(s.troubles, 0).beats, 0).poses = [{ pose: {}, duration: 300 }];
      },
      "/troubles/0/beats/0: has poses, which is not allowed",
    ],
  ])("%s", (_, change, problem) => {
    const script = example();
    change(script);
    const result = checkScript(script);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems).toContain(problem);
  });
});

describe("what it finds wrong, by where it is", () => {
  test.each([
    [
      "no cast",
      (s: Loose) => {
        delete (s as Record<string, unknown>).cast;
      },
      "(root): needs cast",
    ],
    [
      "an object the kit does not have",
      (s: Loose) => {
        at(s.cast, 1).object = "spaceship";
      },
      `/cast/1/object: must be one of ${Object.keys(KIT).join(", ")}`,
    ],
    [
      "a verb not on the list",
      (s: Loose) => {
        at(s.beats, 2).verb = "dance";
      },
      `/beats/2/verb: must be one of ${VERBS.join(", ")}`,
    ],
    [
      "a beat at a station not in the cast",
      (s: Loose) => {
        at(s.beats, 0).at = "nowhere";
      },
      "/beats/0/at: names a station that is not in cast",
    ],
    [
      "a trouble from a beat that is not there",
      (s: Loose) => {
        at(s.troubles, 0).from = "nowhere";
      },
      "/troubles/0/from: names a beat that is not in beats",
    ],
    [
      "two stations with one id",
      (s: Loose) => {
        at(s.cast, 1).id = at(s.cast, 0).id;
      },
      "/cast/1/id: is used twice",
    ],
    [
      "a missing value past the last value",
      (s: Loose) => {
        at(at(s.troubles, 0).beats, 0).missing = 5;
      },
      "/troubles/0/beats/0/missing: must be less than the number of values",
    ],
    [
      "a look with nothing to look at",
      (s: Loose) => {
        at(s.troubles, 0).beats.push({
          caption: "It looks back.",
          verb: "look",
          at: "agent",
        });
      },
      "/troubles/0/beats/2: needs from, for look",
    ],
    [
      "twice as text",
      (s: Loose) => {
        at(s.beats, 0).twice = "yes";
      },
      "/beats/0/twice: must be true or false",
    ],
    [
      "a caption too long",
      (s: Loose) => {
        at(s.beats, 0).caption = "word ".repeat(30);
      },
      "/beats/0/caption: must be at most 120 characters",
    ],
    [
      "a beat with no title",
      (s: Loose) => {
        delete at(s.beats, 0).title;
      },
      "/beats/0: needs title",
    ],
    [
      "no beats",
      (s: Loose) => {
        s.beats = [];
      },
      "/beats: needs at least 1 item",
    ],
    [
      "a station named with capitals",
      (s: Loose) => {
        at(s.cast, 0).id = "Desk";
      },
      "/cast/0/id: is not in the allowed form",
    ],
    [
      "a way out the stage does not have",
      (s: Loose) => {
        at(s.beats, 6).way = "pigeon";
      },
      "/beats/6/way: must be one of mail, fax, email",
    ],
    [
      "a cast the stage can't play: no front desk to start from",
      (s: Loose) => {
        s.cast = s.cast.filter((one) => one.object !== "front-desk");
        s.beats = s.beats.filter((one) => one.verb !== "press");
        s.troubles = [];
      },
      "(root): the stage can't play it. The cast has no front-desk.",
    ],
  ])("%s", (_, change, problem) => {
    const script = example();
    change(script);
    const result = checkScript(script);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems).toContain(problem);
  });

  test("lists every problem, not only the first", () => {
    const script = example();
    at(script.beats, 0).at = "nowhere";
    at(script.troubles, 0).from = "nowhere";
    const result = checkScript(script);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.length).toBeGreaterThanOrEqual(2);
  });

  test("a script that is not an object at all", () => {
    expect(checkScript("a script")).toEqual({
      ok: false,
      problems: ["(root): must be an object"],
    });
  });
});

describe("words it refuses, wherever they are, and never says back", () => {
  const places: [string, (s: Loose, words: string) => void][] = [
    ["a caption", (s, w) => void (at(s.beats, 0).caption = w)],
    ["a title", (s, w) => void (at(s.beats, 0).title = w)],
    ["a station's label", (s, w) => void (at(s.cast, 0).label = w)],
    ["a value", (s, w) => void (s.values[0] = w)],
    ["a line on the tape", (s, w) => void (at(s.beats, 0).tape = [w])],
    ["a trouble's label", (s, w) => void (at(s.troubles, 0).label = w)],
    [
      "a trouble's caption",
      (s, w) => void (at(at(s.troubles, 0).beats, 0).caption = w),
    ],
    ["a way out's line", (s, w) => void (s.ways.mail = w)],
  ];

  test.each([
    ["an API key", "Uses sk-live-0123456789abcdefABCDEF here."],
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
    for (const [where, put] of places) {
      const script = example();
      put(script, words);
      const result = checkScript(script);
      expect(result.ok, `${where}: ${words}`).toBe(false);
      if (!result.ok) {
        expect(result.refused, `${where}: ${words}`).toBe(true);
        expect(result.problems.join(" ")).not.toContain(words);
      }
    }
  });

  test("a key used as a station's id is refused too", () => {
    const script = example();
    at(script.cast, 0).id = "sk-live-0123456789abcdef0123";
    const result = checkScript(script);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.refused).toBe(true);
      expect(result.problems.join(" ")).not.toContain("sk-live");
    }
  });

  test("a refused word is refused before anything else is checked", () => {
    const script = example();
    at(script.beats, 0).caption = "The password is checked";
    at(script.beats, 1).poses = [{ pose: {}, duration: 300 }];
    const result = checkScript(script);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.refused).toBe(true);
      expect(result.problems).toHaveLength(1);
    }
  });
});

describe("the link to the player", () => {
  test("carries the script after the #, and reads back the same", () => {
    const link = playerLink(EXAMPLE_SCRIPT);
    expect(link.startsWith(`${PLAYER_URL}#scene=`)).toBe(true);
    const carried = link.slice(link.indexOf("#scene=") + "#scene=".length);
    expect(carried).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeScript(carried)).toEqual(EXAMPLE_SCRIPT);
  });

  test("reads back words outside plain ASCII", () => {
    const script = example();
    at(script.cast, 0).label = "Café desk";
    expect(decodeScript(encodeScript(script))).toEqual(script);
  });

  test("gives nothing for a carried script that is not one", () => {
    expect(decodeScript("not base64 at all!")).toBeNull();
    expect(decodeScript(encodeScript("text"))).toBeNull();
  });

  test("a script over the size limit is a problem", () => {
    const script = example();
    const beat = at(script.beats, 0);
    for (let n = 0; n < 120; n++) {
      script.beats.push({
        ...beat,
        id: `beat-${String(n)}`,
        caption: "A long caption that says the same thing again and again.",
      });
    }
    expect(JSON.stringify(script).length).toBeGreaterThan(MAX_SCRIPT_BYTES);
    const result = checkScript(script, { forLink: true });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problems.join(" ")).toContain(
        `larger than ${String(MAX_SCRIPT_BYTES)} bytes`,
      );
    }
  });

  test("the size limit is still 12 KB", () => {
    expect(MAX_SCRIPT_BYTES).toBe(12 * 1024);
  });
});
