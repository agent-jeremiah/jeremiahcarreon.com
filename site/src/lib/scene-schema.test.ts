import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { script as priorAuthorization } from "../jobs/prior-authorization.script";
import { FOLDERS } from "../kit/job-folders";
import { JOBS, KIT } from "../kit/kit";
import { compile, VERBS } from "../kit/script";
import {
  checkScript,
  decodeScript,
  encodeScript,
  EXAMPLE_SCRIPT,
  KITS,
  MAX_SCRIPT_BYTES,
  PLAYER_URL,
  playerLink,
  SCRIPT_SCHEMA,
  SHARED,
  visitorScript,
} from "./scene-schema";

// The format a visitor's agent writes a scene in. From direction/07: it is
// the script's, not the engine's. A cast from the kit's objects, beats with
// the kit's verbs, captions, troubles, and ways out. No poses and no
// pixels. The engine does the choreography.
//
// Redone for the job folders (direction/14, slice 0). A script draws from
// the shared kit, and from at most one job's folder, which it names as its
// kit. A folder's verbs are made for its own objects and its own kind of
// job, so a script can't mix two folders and still play.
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
const problemsOf = (script: unknown) => {
  const result = checkScript(script);
  return result.ok ? [] : result.problems;
};
/** The one problem a script has at a place. It fails if there are more or none. */
const onlyProblemAt = (script: unknown, path: string) => {
  const found = problemsOf(script).filter((one) => one.startsWith(`${path}: `));
  expect(found, path).toHaveLength(1);
  return found[0] ?? "";
};

/** The job folders that are switched on. Only they are kits. */
const ON = FOLDERS.filter((job) => job.on);
/** A job's script as a visitor's, as a loose value to change. */
const visitor = (id: string) => clone(visitorScript(id)) as unknown as Loose;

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

/** Each item once, in the order first seen. */
const unique = <T>(items: readonly T[]) => [...new Set(items)];

/** Every object, verb, and kind of job a script may use, shared first. */
const ALL_OBJECTS = unique([
  ...Object.keys(KIT),
  ...ON.flatMap((job) => Object.keys(job.objects ?? {})),
]);
const ALL_VERBS = unique([
  ...VERBS,
  ...ON.flatMap((job) => Object.keys(job.verbs ?? {})),
]);
/** What a station is, for the failure plan and for what the check offers instead. */
const ROLE_NAMES = ["start", "system", "agent", "person", "out", "other"];

/** Items as plain words: a, b, and c. */
const and = (items: readonly string[]) =>
  items.length < 3
    ? items.join(" and ")
    : `${items.slice(0, -1).join(", ")}, and ${items.at(-1) ?? ""}`;

const ALL_KINDS = unique([
  ...Object.keys(JOBS),
  ...ON.flatMap((job) => Object.keys(job.kinds ?? {})),
]);

describe("the format is the script's", () => {
  test("is a JSON Schema of the 2020-12 draft, and plain JSON", () => {
    expect(SCRIPT_SCHEMA.$schema).toBe(
      "https://json-schema.org/draft/2020-12/schema",
    );
    expect(JSON.parse(JSON.stringify(SCRIPT_SCHEMA))).toEqual(SCRIPT_SCHEMA);
  });

  test("has the script's own fields at the top, and nothing that is the site's", () => {
    expect(Object.keys(SCRIPT_SCHEMA.properties).sort()).toEqual(
      [
        "kit",
        "job",
        "cast",
        "values",
        "words",
        "alert",
        "end",
        "lightEachBeat",
        "timer",
        "thing",
        "beats",
        "troubles",
        "rules",
        "ways",
      ].sort(),
    );
    expect(SCRIPT_SCHEMA.required).toEqual(["cast", "beats"]);
    expect(SCRIPT_SCHEMA.additionalProperties).toBe(false);
  });

  test("a kit is the shared one or a job folder that is on, and nothing else", () => {
    expect(SCRIPT_SCHEMA.properties.kit.enum).toEqual(ON.map((job) => job.id));
    expect(ON.length).toBeGreaterThan(0);
  });

  // Direction/29: the schema had $defs that nothing referenced, 12,656
  // characters of copies of the rules in its properties. Outside agents
  // were sent them. Now it says each rule once.
  test("says each rule once: no $defs, and no $ref", () => {
    const text = JSON.stringify(SCRIPT_SCHEMA);
    expect(text).not.toContain('"$defs"');
    expect(text).not.toContain('"$ref"');
    // Minified: 11,938 without the copies, and 16,631 with rules, whose
    // beats are written out as a trouble's are (slice 3a). This was 15,000
    // before rules. It is here to catch the dead copies coming back.
    expect(text.length).toBeLessThan(17_000);
  });

  test("a station is an object of the shared kit or of a folder that is on", () => {
    expect(SCRIPT_SCHEMA.properties.cast.items.properties.object.enum).toEqual(
      ALL_OBJECTS,
    );
  });

  test("a beat's verb is a shared verb or one of a folder's own", () => {
    expect(
      SCRIPT_SCHEMA.properties.troubles.items.properties.beats.items.properties
        .verb.enum,
    ).toEqual(ALL_VERBS);
    expect(SCRIPT_SCHEMA.properties.beats.items.properties.verb.enum).toEqual(
      ALL_VERBS,
    );
  });

  test("a kind of job is the shared sheet or one of a folder's own", () => {
    expect(SCRIPT_SCHEMA.properties.job.enum).toEqual(ALL_KINDS);
  });

  test("has no poses, no pixels, and no marks for the code view anywhere", () => {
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
      "code",
      "notice",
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
      if (rule.type === "integer") {
        expect(rule.minimum, path).toBeTypeOf("number");
        expect(rule.maximum, path).toBeTypeOf("number");
      }
    }
  });

  // Direction/19: a timed start is the most common start there is, and the
  // failure plan asks about missed runs only where the work starts on a
  // timer. The script says so in its own words.
  test("says when the work starts by itself, on a timer, in plain words of its own", () => {
    const timed = { ...example(), timer: "Every Monday at 9" };
    expect(checkScript(timed)).toEqual({ ok: true });
    const long = { ...example(), timer: "every ".repeat(20) };
    expect(problemsOf(long)).toContain("/timer: must be at most 60 characters");
    const empty = { ...example(), timer: "" };
    expect(problemsOf(empty)).toContain("/timer: must not be empty");
  });

  // Direction/21: the thing the work is about, in the visitor's own word,
  // such as referral, order, or invoice. The failure plan's questions use it.
  test("says what the work is about, in one or two words of the visitor's own", () => {
    expect(checkScript({ ...example(), thing: "referral" })).toEqual({
      ok: true,
    });
    expect(checkScript({ ...example(), thing: "purchase order" })).toEqual({
      ok: true,
    });
    expect(problemsOf({ ...example(), thing: "" })).toContain(
      "/thing: must not be empty",
    );
    expect(problemsOf({ ...example(), thing: "x".repeat(31) })).toContain(
      "/thing: must be at most 30 characters",
    );
  });

  // Direction/24, fix 3: the step where someone signs can say who, as a
  // role. The failure plan's questions and captions use it.
  test("a signing step may say who signs, as a role in a few words", () => {
    const signed = example();
    at(signed.beats, 5).signer = "the doctor";
    expect(checkScript(signed)).toEqual({ ok: true });
    const empty = example();
    at(empty.beats, 5).signer = "";
    expect(problemsOf(empty)).toContain("/beats/5/signer: must not be empty");
    const long = example();
    at(long.beats, 5).signer = "the doctor who made the referral, or a nurse";
    expect(problemsOf(long)).toContain(
      "/beats/5/signer: must be at most 40 characters",
    );
  });

  // Raised from 24 in slice 1d: with no cap on questions (direction/16),
  // prior authorization's own workflow already needs 30.
  test("a failure plan has room: up to 64 troubles", () => {
    expect(SCRIPT_SCHEMA.properties.troubles.maxItems).toBe(64);
  });
});

describe("the kits, as a visitor's agent reads them", () => {
  test("the shared kit comes first, then each folder that is on, in the folders' order", () => {
    expect(KITS.map((kit) => kit.kit)).toEqual([
      SHARED,
      ...ON.map((job) => job.id),
    ]);
  });

  test("the shared kit is every object in kit.ts, each with its own line", () => {
    const shared = at(KITS, 0);
    expect(shared.objects.map((one) => [one.object, one.line])).toEqual(
      Object.entries(KIT).map(([object, one]) => [object, one.line]),
    );
    expect(shared.verbs.map((one) => one.verb)).toEqual([...VERBS]);
    expect(shared.kinds.map((one) => one.kind)).toEqual(Object.keys(JOBS));
  });

  test("a folder's kit is its own objects, kinds, and verbs, each with its own line", () => {
    for (const job of ON) {
      const kit = KITS.find((one) => one.kit === job.id);
      expect(kit, job.id).toBeDefined();
      if (kit === undefined) continue;
      expect(kit.objects.map((one) => [one.object, one.line])).toEqual(
        Object.entries(job.objects ?? {}).map(([object, one]) => [
          object,
          one.line,
        ]),
      );
      expect(kit.kinds.map((one) => [one.kind, one.line])).toEqual(
        Object.entries(job.kinds ?? {}).map(([kind, one]) => [kind, one.line]),
      );
      expect(kit.verbs.map((one) => one.verb)).toEqual(
        Object.keys(job.verbs ?? {}),
      );
    }
  });

  test("every verb, shared or a folder's, has one line of its own, in plain words", () => {
    for (const kit of KITS) {
      for (const one of kit.verbs) {
        const where = `${kit.kit}: ${one.verb}`;
        expect(one.line.length, where).toBeGreaterThan(10);
        expect(one.line.length, where).toBeLessThanOrEqual(160);
        expect(one.line, where).not.toMatch(/[—;]/);
      }
    }
  });

  test("a folder's kit names the job it comes from", () => {
    for (const kit of KITS.slice(1)) {
      expect(kit.title.length, kit.kit).toBeGreaterThan(3);
    }
  });

  test("each kind of job lists its forms, in order", () => {
    for (const kit of KITS) {
      for (const one of kit.kinds) {
        expect(one.forms.length, `${kit.kit}: ${one.kind}`).toBeGreaterThan(0);
      }
    }
    expect(at(at(KITS, 0).kinds, 0).forms).toEqual([...JOBS.sheet.forms]);
  });

  test("says each object may stand once, and marks no object apart", () => {
    for (const kit of KITS) {
      for (const one of kit.objects) {
        expect(Object.keys(one).sort(), `${kit.kit}: ${one.object}`).toEqual([
          "line",
          "name",
          "object",
          "role",
        ]);
      }
    }
    expect(
      SCRIPT_SCHEMA.properties.cast.items.properties.object.description,
    ).toMatch(/once in a scene/);
  });

  // The failure plan reads each station's role, and the check names an
  // object by its plain name when it refuses one.
  test("every object, in every kit, has a plain name and a role", () => {
    for (const kit of KITS) {
      for (const one of kit.objects) {
        const where = `${kit.kit}: ${one.object}`;
        expect(ROLE_NAMES, where).toContain(one.role);
        expect(one.name.length, where).toBeGreaterThan(2);
        expect(one.name.length, where).toBeLessThanOrEqual(30);
        expect(one.name, where).toBe(one.name.trim());
        expect(one.name, where).not.toMatch(/[—;.]/);
      }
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

  test("uses the shared kit, at least one trouble, a person who signs, and no escape hatch", () => {
    expect("kit" in EXAMPLE_SCRIPT).toBe(false);
    expect(EXAMPLE_SCRIPT.troubles.length).toBeGreaterThanOrEqual(1);
    expect(EXAMPLE_SCRIPT.beats.some((beat) => beat.verb === "sign")).toBe(
      true,
    );
    expect(JSON.stringify(EXAMPLE_SCRIPT)).not.toContain("poses");
  });
});

// Starting points (direction/14) load a job's script into the chat, and
// the chat's changes must pass. So every job's own script must pass as a
// visitor's.
describe("every job's own script, as a visitor's", () => {
  test.each(["prior-authorization", ...ON.map((job) => job.id)])(
    "%s passes",
    (id) => {
      expect(checkScript(visitorScript(id))).toEqual({ ok: true });
      expect(checkScript(visitorScript(id), { forLink: true })).toEqual({
        ok: true,
      });
    },
  );

  test("prior authorization uses the shared kit, and is its script less the marks for the code view", () => {
    const script = visitorScript("prior-authorization");
    expect("kit" in script).toBe(false);
    expect(JSON.stringify(script)).not.toContain('"code"');
    const marks = JSON.stringify(priorAuthorization).match(/"code":/g);
    expect(marks?.length ?? 0).toBeGreaterThan(0);
  });

  test("a folder's script names its folder as its kit, and leaves out its notice", () => {
    for (const job of ON) {
      const script = visitorScript(job.id);
      expect(script.kit, job.id).toBe(job.id);
      expect("notice" in script, job.id).toBe(false);
      expect(script.cast, job.id).toEqual(job.script.cast);
      expect((script.beats as unknown[]).length, job.id).toBe(
        job.script.beats.length,
      );
    }
  });

  test("a job that is not on the site, or not drawn, has no visitor's script", () => {
    expect(() => visitorScript("no-such-job")).toThrow();
  });

  test("a mark for the code view is not part of a visitor's script", () => {
    expect(problemsOf(priorAuthorization)).toContain(
      "/troubles/0/beats/0: has code, which is not allowed",
    );
  });

  test("a notice is the site's to say, not the script's", () => {
    const script = visitor(at(ON, 0).id);
    script.notice = "Anything at all.";
    expect(problemsOf(script)).toContain(
      "(root): has notice, which is not allowed",
    );
  });
});

describe("one folder per script", () => {
  // Two folders that are on, each with objects, verbs, and a kind.
  const drawn = ON.filter(
    (job) =>
      Object.keys(job.objects ?? {}).length > 0 &&
      Object.keys(job.kinds ?? {}).length > 0,
  );
  const first = at(drawn, 0);
  const second = at(drawn, 1);
  const objectOf = (job: typeof first) => at(Object.keys(job.objects ?? {}), 0);
  const ownVerbOf = (job: typeof first) => {
    const own = Object.keys(job.verbs ?? {}).find(
      (verb) => !(VERBS as readonly string[]).includes(verb),
    );
    if (own === undefined) throw new Error(`${job.id} has no verb of its own.`);
    return own;
  };

  const kitOf = (job: typeof first) => {
    const kit = KITS.find((one) => one.kit === job.id);
    if (kit === undefined) throw new Error(`${job.id} is not a kit.`);
    return kit;
  };
  const nameOf = (job: typeof first, object: string) =>
    at(
      kitOf(job).objects.filter((one) => one.object === object),
      0,
    ).name;

  test("an object from a folder the script does not name is a problem", () => {
    const script = example();
    const object = objectOf(second);
    at(script.cast, 1).object = object;
    expect(onlyProblemAt(script, "/cast/1/object")).toContain(
      `/cast/1/object: ${nameOf(second, object)} is in the kit ${second.id} (${kitOf(second).title}). The script names no kit.`,
    );
    const other = visitor(first.id);
    at(other.cast, 0).object = object;
    expect(onlyProblemAt(other, "/cast/0/object")).toContain(
      `/cast/0/object: ${nameOf(second, object)} is in the kit ${second.id} (${kitOf(second).title}). The script's kit is ${first.id}.`,
    );
  });

  test("a verb only a folder the script does not name has is a problem, and it says what the shared kit and the script's kit offer", () => {
    const script = visitor(first.id);
    const verb = ownVerbOf(second);
    at(script.beats, 0).verb = verb;
    const own = Object.keys(first.verbs ?? {}).filter(
      (one) => !(VERBS as readonly string[]).includes(one),
    );
    expect(problemsOf(script)).toContain(
      `/beats/0/verb: ${verb} is in the kit ${second.id} (${kitOf(second).title}). The script's kit is ${first.id}. The shared kit has ${and(VERBS)}.${own.length > 0 ? ` The kit ${first.id} also has ${and(own)}.` : ""}`,
    );
  });

  test("a verb from a folder, in a script on the shared kit, says what the shared kit offers", () => {
    const script = example();
    const verb = ownVerbOf(second);
    at(script.beats, 0).verb = verb;
    expect(problemsOf(script)).toContain(
      `/beats/0/verb: ${verb} is in the kit ${second.id} (${kitOf(second).title}). The script names no kit. The shared kit has ${and(VERBS)}.`,
    );
  });

  test("a kind of job from a folder the script does not name is a problem", () => {
    const script = example();
    script.job = at(Object.keys(second.kinds ?? {}), 0);
    expect(problemsOf(script)).toContain(
      `/job: comes from the kit ${second.id}, and the script names no kit`,
    );
  });

  test("a shared verb that a folder makes its own plays the folder's way, and still passes", () => {
    const overriding = ON.find((job) =>
      Object.keys(job.verbs ?? {}).some((verb) =>
        (VERBS as readonly string[]).includes(verb),
      ),
    );
    expect(overriding).toBeDefined();
    if (overriding !== undefined) {
      expect(checkScript(visitorScript(overriding.id))).toEqual({ ok: true });
    }
  });

  test("a kit that is not a folder that is on is a problem", () => {
    const script = example();
    script.kit = "no-such-job";
    expect(problemsOf(script)).toContain(
      `/kit: must be one of ${ON.map((job) => job.id).join(", ")}`,
    );
  });

  // Direction/29: the PM said the price comes from a price sheet, and the
  // chat named one station "Calendar, prices". Two systems are two things
  // to a visitor. A system's station names one system.
  test.each(["Calendar, prices", "Calendar and prices", "Orders, stock"])(
    "a system's station that names two systems is a problem: %s",
    (label) => {
      const script = example();
      const records = script.cast.findIndex((one) => one.object === "cabinet");
      at(script.cast, records).label = label;
      expect(problemsOf(script)).toContain(
        `/cast/${String(records)}/label: names two systems. Give each system its own station.`,
      );
    },
  );

  test("one system's name, or a way out's list of ways, is fine", () => {
    for (const label of ["Order records", "Bookings calendar"]) {
      const script = example();
      const records = script.cast.findIndex((one) => one.object === "cabinet");
      at(script.cast, records).label = label;
      expect(problemsOf(script), label).toEqual([]);
    }
    // The example's way out is "Mail, fax, or email": not a system.
    expect(problemsOf(example())).toEqual([]);
  });

  // The player finds each part by its name alone, and two of one object
  // would share every name. So no object may stand twice.
  test("every object, in every kit, may stand once in a scene", () => {
    for (const kit of KITS) {
      const base = kit.kit === SHARED ? example() : visitor(kit.kit);
      for (const one of kit.objects) {
        const script = clone(base);
        script.kit = kit.kit === SHARED ? undefined : kit.kit;
        if (script.kit === undefined) delete script.kit;
        script.cast = [
          ...script.cast.filter((member) => member.object !== one.object),
          { id: "first-one", object: one.object, label: "One" },
          { id: "second-one", object: one.object, label: "Two" },
        ];
        const second = script.cast.length - 1;
        expect(problemsOf(script), `${kit.kit}: ${one.object}`).toContain(
          `/cast/${String(second)}/object: ${one.object} may stand once in a scene`,
        );
      }
    }
  });
});

// A visitor with two systems, such as a calendar and a price sheet, needs
// a second system object, since an object may stand once in a scene. The
// shared kit has four more systems beside the records cabinet. Each must
// pass the check in a visitor's script, with a trouble standing at it,
// next to the cabinet. Serious: the server hands out a link only for a
// script that passes.
describe("the shared kit's systems, in a visitor's script", () => {
  const SYSTEMS = ["wall-calendar", "sheet-board", "ledger", "card-index"];
  const shared = () => at(KITS, 0);

  test("the agent reads four more systems in the shared kit, each with its plain name and line", () => {
    const systems = shared().objects.filter((one) => one.role === "system");
    expect(systems.map((one) => one.object)).toEqual(["cabinet", ...SYSTEMS]);
    for (const one of systems) {
      expect(one.line.length, one.object).toBeGreaterThan(30);
      expect(one.line, one.object).not.toMatch(/[—;]/);
    }
  });

  /** The worked example, with one more system after its records, and a trouble at it. */
  const withSystem = (object: string, verbs: string[]) => {
    const script = example();
    const records = script.cast.findIndex((one) => one.object === "cabinet");
    script.cast.splice(records + 1, 0, {
      id: "sys",
      object,
      label: "Dates",
    });
    script.beats.splice(2, 0, {
      id: "check",
      title: "Check it",
      caption: "It checks the second system.",
      verb: "deliver",
      at: "sys",
    });
    script.troubles.push({
      id: "sys-trouble",
      label: "The second system fails",
      from: "check",
      beats: verbs.map((verb) => ({
        caption: `The second system: ${verb}.`,
        verb,
        at: "sys",
      })),
    });
    return script;
  };

  test.each(SYSTEMS)(
    "%s passes, with the cabinet, and a trouble at it that waits, alerts, and tries again",
    (object) => {
      expect(
        checkScript(withSystem(object, ["wait", "alert", "retry"])),
      ).toEqual({ ok: true });
    },
  );

  test.each(SYSTEMS)(
    "%s passes with a request that comes twice, and with work at it",
    (object) => {
      expect(checkScript(withSystem(object, ["stamp", "work"]))).toEqual({
        ok: true,
      });
    },
  );

  test("all four, and the cabinet, pass in one scene, each with a trouble at it", () => {
    const script = example();
    const records = script.cast.findIndex((one) => one.object === "cabinet");
    const labels = ["Dates", "Prices", "Money", "Contacts"];
    // A cast has at most eight stations, so the way out makes room.
    script.cast = script.cast.filter((one) => one.object !== "way-out");
    script.beats = script.beats.filter((one) => one.verb !== "send");
    delete (script as Record<string, unknown>).ways;
    script.cast.splice(
      records + 1,
      0,
      ...SYSTEMS.map((object, index) => ({
        id: `sys${String(index)}`,
        object,
        label: labels[index] ?? "",
      })),
    );
    expect(script.cast.length).toBeLessThanOrEqual(
      SCRIPT_SCHEMA.properties.cast.maxItems,
    );
    script.troubles.push(
      ...["orders", ...SYSTEMS.map((_, index) => `sys${String(index)}`)].map(
        (station) => ({
          id: `${station}-slow`,
          label: "It is slow",
          from: "find",
          beats: [
            { caption: "No answer.", verb: "wait", at: station },
            { caption: "It tries again.", verb: "retry", at: station },
          ],
        }),
      ),
    );
    expect(checkScript(script)).toEqual({ ok: true });
  });

  test("an object in no kit that shows it holds records is offered every shared system", () => {
    const script = example();
    at(script.cast, 1).object = "spaceship";
    const problem = onlyProblemAt(script, "/cast/1/object");
    for (const object of ["cabinet", ...SYSTEMS]) {
      expect(problem, object).toContain(`${object} (`);
    }
  });
});

// Direction/28 and 29, slice 3a: a chore has rules, the ifs in it. A rule
// is one "if" in the visitor's own words: when, then, the step it sits at,
// and the other way the run goes from there. The script holds them, so the
// stage can fork, the plan can read them, and the build sheet can give
// each one a test. It is built like a trouble, and checked like one.
// Serious: the script is what every later part reads.
describe("rules, the ifs in a chore", () => {
  const BOOKED = {
    id: "booked",
    when: "The date is already booked",
    then: "It says no, and offers the next free date.",
    from: "find",
    beats: [
      { caption: "The date is booked.", verb: "refuse", at: "desk" },
      {
        caption: "It offers the next free date.",
        verb: "send",
        at: "out",
        way: "email",
      },
    ],
  };
  const withRules = (...rules: Record<string, unknown>[]) => {
    const script = example() as Loose & { rules?: unknown[] };
    script.rules = rules;
    return script;
  };

  test("a script with a rule passes, and the schema says what a rule is", () => {
    expect(problemsOf(withRules(BOOKED))).toEqual([]);
    const rules = SCRIPT_SCHEMA.properties.rules;
    expect(rules.maxItems).toBe(8);
    expect(Object.keys(rules.items.properties)).toEqual([
      "id",
      "when",
      "then",
      "from",
      "goOn",
      "beats",
    ]);
    expect(rules.items.required).toEqual([
      "id",
      "when",
      "then",
      "from",
      "beats",
    ]);
    expect(rules.description).toMatch(/visitor's own words/);
  });

  test("a rule that goes on from a later step passes", () => {
    expect(problemsOf(withRules({ ...BOOKED, goOn: "send" }))).toEqual([]);
  });

  test("a rule sits at a step the run has, and goes on from one", () => {
    expect(
      problemsOf(withRules({ ...BOOKED, from: "no-such-step" })),
    ).toContain("/rules/0/from: names a beat that is not in beats");
    expect(
      problemsOf(withRules({ ...BOOKED, goOn: "no-such-step" })),
    ).toContain("/rules/0/goOn: names a beat that is not in beats");
  });

  test("a rule's beats name stations the cast has", () => {
    const beats = [{ caption: "It waits.", verb: "wait", at: "nowhere" }];
    expect(problemsOf(withRules({ ...BOOKED, beats }))).toContain(
      "/rules/0/beats/0/at: names a station that is not in cast",
    );
  });

  test("when and then are short, in the visitor's words, and a rule's id is used once", () => {
    expect(
      problemsOf(withRules({ ...BOOKED, when: "x".repeat(81) })).join(" "),
    ).toMatch(/\/rules\/0\/when/);
    expect(
      problemsOf(withRules({ ...BOOKED, then: "x".repeat(121) })).join(" "),
    ).toMatch(/\/rules\/0\/then/);
    expect(problemsOf(withRules(BOOKED, BOOKED))).toContain(
      "/rules/1/id: is used twice",
    );
  });

  test("no more than eight rules, and each has a beat", () => {
    const many = Array.from({ length: 9 }, (_, at) => ({
      ...BOOKED,
      id: `rule-${String(at)}`,
    }));
    expect(problemsOf(withRules(...many)).join(" ")).toMatch(/\/rules/);
    expect(problemsOf(withRules({ ...BOOKED, beats: [] })).join(" ")).toMatch(
      /\/rules\/0\/beats/,
    );
  });

  test("a rule's beats must play on the stage, as a trouble's must", () => {
    const beats = [{ caption: "It looks.", verb: "look", at: "agent" }];
    expect(problemsOf(withRules({ ...BOOKED, beats }))).toContain(
      "/rules/0/beats/0: needs from, for look",
    );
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
    expect(problemsOf(script)).toContain(problem);
  });
});

describe("a refused object says what to use instead", () => {
  // From the PM, after a live run where the model kept reaching for
  // objects from a kit its script did not use: "When the check refuses an
  // object, it says what to use instead."
  const shared = at(KITS, 0);
  const named = (one: { object: string; name: string }) =>
    `${one.object} (${one.name})`;
  const sharedFor = (role: string) =>
    shared.objects.filter((one) => one.role === role);
  const kitNamed = (id: string) => {
    const kit = KITS.find((one) => one.kit === id);
    if (kit === undefined) throw new Error(`${id} is not a kit.`);
    return kit;
  };

  test("the PM's own case: the manager's desk, in a script on the shared kit", () => {
    const script = example();
    at(script.cast, 1).object = "person-desk";
    expect(onlyProblemAt(script, "/cast/1/object")).toBe(
      "/cast/1/object: the manager's desk is in the kit ebay-store-agent (eBay store agent). The script names no kit. For a person who looks or signs, the shared kit has writing-desk (the writing desk).",
    );
  });

  test("an object from a job's kit, in a script on the shared kit, names that kit and the shared objects for its role", () => {
    for (const kit of KITS.slice(1)) {
      for (const one of kit.objects) {
        const script = example();
        at(script.cast, 1).object = one.object;
        const problem = onlyProblemAt(script, "/cast/1/object");
        expect(problem, one.object).toContain(
          `/cast/1/object: ${one.name} is in the kit ${kit.kit} (${kit.title}). The script names no kit. `,
        );
        const instead = sharedFor(one.role);
        expect(problem, one.object).toContain(
          instead.length > 0
            ? `, the shared kit has ${and(instead.map(named))}.`
            : `The shared kit has nothing in its place. It has ${and(shared.objects.map(named))}.`,
        );
      }
    }
  });

  test("in a script on another job's kit, it also names what the script's kit has for the role", () => {
    const script = visitor("sql-reporting");
    at(script.cast, 0).object = "card-catalog";
    expect(onlyProblemAt(script, "/cast/0/object")).toBe(
      "/cast/0/object: the card catalog is in the kit data-warehouse-chat-bot (Data warehouse pipelines and a company chat bot). The script's kit is sql-reporting. For a system that holds records, the shared kit has cabinet (the records cabinet), wall-calendar (the wall calendar), sheet-board (the spreadsheet board), ledger (the ledger), and card-index (the card index). The kit sql-reporting has database (the database).",
    );
  });

  test("an object in no kit says so, and names the shared kit's objects for the role its name or label shows", () => {
    const script = example();
    at(script.cast, 1).object = "manager-desk";
    at(script.cast, 1).label = "The manager";
    expect(onlyProblemAt(script, "/cast/1/object")).toBe(
      "/cast/1/object: manager-desk is in no kit. For a person who looks or signs, the shared kit has writing-desk (the writing desk).",
    );
  });

  test("an object in no kit, whose role can't be told, lists every object in the shared kit", () => {
    const script = example();
    at(script.cast, 1).object = "spaceship";
    at(script.cast, 1).label = "Spaceship";
    expect(onlyProblemAt(script, "/cast/1/object")).toBe(
      `/cast/1/object: spaceship is in no kit. The shared kit has ${and(shared.objects.map(named))}.`,
    );
  });

  test("an object in no kit, in a script on a job's kit, also names what that kit has", () => {
    const script = visitor("ebay-store-agent");
    at(script.cast, 0).object = "manager-desk";
    at(script.cast, 0).label = "The manager";
    expect(onlyProblemAt(script, "/cast/0/object")).toBe(
      "/cast/0/object: manager-desk is in no kit. For a person who looks or signs, the shared kit has writing-desk (the writing desk). The kit ebay-store-agent has person-desk (the manager's desk).",
    );
    at(script.cast, 0).label = "Spaceship";
    at(script.cast, 0).object = "spaceship";
    expect(onlyProblemAt(script, "/cast/0/object")).toBe(
      `/cast/0/object: spaceship is in no kit. The shared kit has ${and(shared.objects.map(named))}. The kit ebay-store-agent has ${and(kitNamed("ebay-store-agent").objects.map(named))}.`,
    );
  });

  test("a script on a job's kit may still use every object of that kit, and the shared kit's", () => {
    for (const kit of KITS) {
      const base = kit.kit === SHARED ? example() : visitor(kit.kit);
      const objects =
        kit.kit === SHARED ? kit.objects : [...kit.objects, ...shared.objects];
      for (const one of objects) {
        const script = clone(base);
        script.cast = [
          ...script.cast.filter((member) => member.object !== one.object),
          { id: "this-one", object: one.object, label: "One" },
        ];
        const last = `/cast/${String(script.cast.length - 1)}/object`;
        expect(
          problemsOf(script).filter((problem) => problem.startsWith(last)),
          `${kit.kit}: ${one.object}`,
        ).toEqual([]);
      }
    }
    for (const kit of KITS.slice(1)) {
      expect(checkScript(visitorScript(kit.kit)), kit.kit).toEqual({
        ok: true,
      });
    }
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
      "an object no kit has",
      (s: Loose) => {
        at(s.cast, 1).object = "spaceship";
      },
      // Its label is Order records, so it is a system that holds records.
      "/cast/1/object: spaceship is in no kit. For a system that holds records, the shared kit has cabinet (the records cabinet), wall-calendar (the wall calendar), sheet-board (the spreadsheet board), ledger (the ledger), and card-index (the card index).",
    ],
    [
      "a verb no kit has",
      (s: Loose) => {
        at(s.beats, 2).verb = "dance";
      },
      `/beats/2/verb: must be one of ${ALL_VERBS.join(", ")}`,
    ],
    [
      "a beat at a station not in the cast",
      (s: Loose) => {
        at(s.beats, 0).at = "nowhere";
      },
      "/beats/0/at: names a station that is not in cast",
    ],
    [
      "a beat that passes a station not in the cast",
      (s: Loose) => {
        at(s.beats, 6).via = "nowhere";
      },
      "/beats/6/via: names a station that is not in cast",
    ],
    [
      "a beat that sends word to a station not in the cast",
      (s: Loose) => {
        at(s.beats, 1).to = ["orders", "nowhere"];
      },
      "/beats/1/to/1: names a station that is not in cast",
    ],
    [
      "a trouble from a beat that is not there",
      (s: Loose) => {
        at(s.troubles, 0).from = "nowhere";
      },
      "/troubles/0/from: names a beat that is not in beats",
    ],
    [
      "a trouble's beat that starts at a beat that is not there",
      (s: Loose) => {
        at(at(s.troubles, 0).beats, 0).starts = "nowhere";
      },
      "/troubles/0/beats/0/starts: names a beat that is not in beats",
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
      "a way out that is neither a way nor a station",
      (s: Loose) => {
        at(s.beats, 6).way = "pigeon";
      },
      "/beats/6/way: names neither a way out (mail, fax, email) nor a station in cast",
    ],
    [
      "a form no kind of job has",
      (s: Loose) => {
        at(s.beats, 2).form = "balloon";
      },
      "/beats/2/form: is not a form of the job's kind, sheet",
    ],
  ])("%s", (_, change, problem) => {
    const script = example();
    change(script);
    expect(problemsOf(script)).toContain(problem);
  });

  test("a name a kit's own verb reads must be something that kit draws", () => {
    for (const job of ON) {
      const script = visitor(job.id);
      for (const key of ["way", "says", "back"]) {
        const changed = clone(script);
        at(changed.beats, 0)[key] = "pigeon";
        expect(problemsOf(changed), `${job.id}: ${key}`).toContain(
          `/beats/0/${key}: names nothing the kit ${job.id} draws`,
        );
      }
    }
  });

  test("a script the schema allows but the stage can't play is a problem, in the stage's words", () => {
    // Inventory's own wait picks up from the start of the step its beat
    // names in starts. That is for a trouble. In the main run, a later
    // step has not been played yet, and the stage says so.
    const script = visitor("inventory-sync");
    const last = at(script.beats, script.beats.length - 1);
    const first = at(script.beats, 0);
    first.verb = "wait";
    first.starts = last.id;
    expect(problemsOf(script)).toEqual([
      `(root): the stage can't play it. No step ${String(last.id)} yet.`,
    ]);
  });

  test("lists every problem, not only the first", () => {
    const script = example();
    at(script.beats, 0).at = "nowhere";
    at(script.troubles, 0).from = "nowhere";
    expect(problemsOf(script).length).toBeGreaterThanOrEqual(2);
  });

  test("a script that is not an object at all", () => {
    expect(checkScript("a script")).toEqual({
      ok: false,
      problems: ["(root): must be an object"],
    });
  });
});

// A check that a caller can make slow is a fault. The refusals look at
// every word before anything else, so a long one must not cost more than
// a long read. One of them once took seconds on a long run of letters.
// Direction/20, fix H: "Referral letter" ran into "Mail" on the wide
// shot. Names never overlap, and the check says so before the stage does.
// A name's plate is as wide as the stage draws it: 19 units a letter and
// 36 more. The way out's names are its ways: Mail, Fax, and Email, or
// only the ones the script sends by.
describe("names on the stage", () => {
  /** The clinic's first sketch, as recorded: Front desk to the way out. */
  const clinic = (): Loose => {
    const recording = JSON.parse(
      readFileSync(
        new URL(
          "../../../chat/recorded/clinic-referrals.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ) as {
      turns: {
        replies: {
          content: { name?: string; input?: { script?: unknown } }[];
        }[];
      }[];
    };
    const sketch = recording.turns[0]?.replies
      .flatMap((one) => one.content)
      .find((one) => one.name === "check_scene")?.input?.script;
    return clone(sketch) as Loose;
  };
  const letterAt = (script: Loose) =>
    script.cast.findIndex((one) => one.object === "writing-desk");

  test("the clinic's sketch has room for every name", () => {
    expect(checkScript(clinic())).toEqual({ ok: true });
  });

  test("a name that runs into its neighbour's is refused, by where it is", () => {
    const script = clinic();
    const letter = letterAt(script);
    at(script.cast, letter).label =
      "The letter that goes to the specialist today";
    const problems = problemsOf(script);
    expect(problems).toContainEqual(
      expect.stringMatching(
        new RegExp(`^/cast/${String(letter)}/label: .*runs into`),
      ),
    );
    expect(problems.join(" ")).toMatch(/fewer words/);
  });

  test("the way out's names are the ways it sends by", () => {
    // 30 letters: room beside Fax, but not beside Mail.
    const long = "Referral letter for the doctor";
    expect(long).toHaveLength(30);
    const faxOnly = clinic();
    at(faxOnly.cast, letterAt(faxOnly)).label = long;
    expect(Object.keys(faxOnly.ways)).toEqual(["fax"]);
    expect(checkScript(faxOnly)).toEqual({ ok: true });
    const withMail = clinic();
    at(withMail.cast, letterAt(withMail)).label = long;
    withMail.ways = { mail: "Sent by mail.", fax: "Sent by fax." };
    expect(problemsOf(withMail).join(" ")).toMatch(/runs into Mail/);
  });
});

describe("a long word", () => {
  test.each([
    ["one letter, again and again", "x".repeat(60_000)],
    ["letters and digits, again and again", "a1".repeat(30_000)],
    ["words with spaces", "word ".repeat(12_000)],
  ])("of %s is checked in a fraction of a second", (_, long) => {
    const script = { ...example(), end: long };
    const started = performance.now();
    checkScript(script);
    expect(performance.now() - started).toBeLessThan(250);
  });

  test("a long run of letters and digits mixed is still refused", () => {
    const script = example();
    at(script.beats, 0).caption = `It uses ${"a1".repeat(20)}.`;
    expect(checkScript(script)).toMatchObject({ ok: false, refused: true });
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
    ["the words", (s, w) => void (s.words = { note: w })],
    ["the end", (s, w) => void (s.end = w)],
    ["the alert", (s, w) => void (s.alert = [w])],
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

describe("the link that carries a script", () => {
  test("goes to /create, the page that will play a visitor's workflow", () => {
    expect(PLAYER_URL).toBe("https://jeremiahcarreon.com/create");
  });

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
    // Grow it until it is past the limit, whatever the limit is.
    for (let n = 0; JSON.stringify(script).length <= MAX_SCRIPT_BYTES; n++) {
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

  // Raised from 12 KB in slice 1d, for a whole failure plan of 64 troubles.
  test("the size limit is 32 KB", () => {
    expect(MAX_SCRIPT_BYTES).toBe(32 * 1024);
  });
});
