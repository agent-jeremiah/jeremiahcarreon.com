import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { demo } from "../lib/prior-auth-demo";
import { STATIONS } from "../jobs/prior-authorization";
import { script } from "../jobs/prior-authorization.script";
import { KIT, STATES, type KitObject } from "./kit";
import { compile, layout, VERBS, type Script } from "./script";

// The kit and the script, from direction/07. Scenes are made from a kit
// of drawn objects that know how to behave, and a script of beats with a
// fixed list of verbs. The engine does the choreography.
//
// The test that matters most: prior authorization plays the same before
// and after. Its scene was frozen from the second pass, with its fixes,
// before the kit was taken out of it. Compiled from its script through
// the kit, it must be that scene, value for value. When a change to the
// scene is meant, the frozen copy is made again in the same commit, and
// the commit says exactly what changed.

const BEFORE = JSON.parse(
  readFileSync(
    join(import.meta.dirname, "fixtures", "prior-authorization.before.json"),
    "utf8",
  ),
) as unknown;

describe("prior authorization, as a script", () => {
  test("compiles to the scene it was before the kit, value for value", () => {
    const after = JSON.parse(JSON.stringify(compile(script))) as unknown;
    expect(after).toEqual(BEFORE);
  });

  test("its beats are the job's seven steps, with their captions", () => {
    expect(script.beats.map((beat) => [beat.id, beat.caption])).toEqual(
      demo.steps.map((step) => [step.id, step.caption]),
    );
  });

  test("says nothing about pixels: no beat carries poses", () => {
    for (const beat of script.beats) {
      expect(Object.hasOwn(beat, "poses"), beat.id).toBe(false);
    }
    for (const trouble of script.troubles) {
      for (const beat of trouble.beats) {
        expect(Object.hasOwn(beat, "poses"), trouble.id).toBe(false);
      }
    }
  });
});

describe("the cast", () => {
  test("stands along the floor from each object's own width, where the stations stood", () => {
    const places = layout(script.cast);
    expect(Object.fromEntries(places.map((one) => [one.id, one.x]))).toEqual(
      STATIONS,
    );
  });

  test("names only objects the kit has", () => {
    expect(() =>
      compile({
        ...script,
        cast: [{ id: "x", object: "no-such-thing", label: "X" }],
      }),
    ).toThrow(/no-such-thing/);
  });
});

describe("the verbs", () => {
  test("are a fixed list", () => {
    expect(VERBS).toEqual([
      "press",
      "deliver",
      "work",
      "produce",
      "pick",
      "fill",
      "sign",
      "send",
      "alert",
      "retry",
      "refuse",
      "stamp",
      "wait",
      "ask",
      "look",
      "reply",
      "flow",
      "clean",
      "shelve",
      "index",
      "chat",
      "cite",
    ]);
  });

  test("a beat with a verb not on the list is refused", () => {
    const broken = {
      ...script,
      beats: [{ ...script.beats[0], verb: "dance" }],
    } as unknown as Script;
    expect(() => compile(broken)).toThrow(/dance/);
  });

  test("every beat of prior authorization uses one of them", () => {
    const used = [
      ...script.beats.map((beat) => beat.verb),
      ...script.troubles.flatMap((trouble) =>
        trouble.beats.map((beat) => beat.verb),
      ),
    ];
    for (const verb of used) expect(VERBS).toContain(verb);
  });
});

describe("the kit", () => {
  test("each object keeps the contract: a place to stand, two points, its states, a line on what it is", () => {
    for (const [id, object] of Object.entries(KIT)) {
      expect(object.width, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeGreaterThanOrEqual(0);
      expect(object.anchor, id).toBeLessThanOrEqual(object.width);
      expect(Object.keys(object.points).sort(), id).toEqual(["in", "out"]);
      expect(Object.keys(object.states).sort(), id).toEqual([...STATES].sort());
      expect(object.line.length, id).toBeGreaterThan(10);
    }
  });

  test("holds the objects taken out of prior authorization", () => {
    for (const id of [
      "front-desk",
      "cabinet",
      "robot",
      "writing-desk",
      "way-out",
    ]) {
      expect(Object.keys(KIT), id).toContain(id);
    }
  });
});

// From the workstation, 6 December: in a close shot, the station fills at
// least half the height of the picture. Each object says how tall the
// thing the eye reads stands above the floor. Its close shot may be at
// most twice that tall. On a wide screen the shot's height is what fills
// the picture, so the object fills half of it or more.
describe("a close shot", () => {
  test("each object says how tall it stands", () => {
    for (const [name, object] of Object.entries<KitObject>(KIT)) {
      expect(object.height, name).toBeGreaterThan(0);
    }
  });

  test("is at most twice as tall as its object, so the object fills half the picture", () => {
    for (const [name, object] of Object.entries<KitObject>(KIT)) {
      const tall = object.shot?.sx ?? 460;
      expect(tall, name).toBeLessThanOrEqual(2 * (object.height ?? 0));
    }
  });
});

describe("a visitor's script", () => {
  test("may not use the escape hatch of its own poses", () => {
    const withPoses = {
      ...script,
      beats: [{ ...script.beats[0], poses: [{ pose: {}, duration: 300 }] }],
    } as unknown as Script;
    expect(() => compile(withPoses, { visitor: true })).toThrow(/poses/);
    expect(() => compile(withPoses)).not.toThrow();
  });
});
