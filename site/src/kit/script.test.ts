import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { demo } from "../lib/prior-auth-demo";
import { STATIONS } from "../jobs/prior-authorization";
import { script } from "../jobs/prior-authorization.script";
import type { Frame } from "../lib/stage";
import { KIT, STATES, type KitObject } from "./kit";
import {
  compile,
  layout,
  VERBS,
  type JobVerb,
  type Script,
  type VerbContext,
} from "./script";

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

  // Direction/18, fix 4: every beat of a visitor's workflow prints a line
  // on the tape. A beat that names none prints a short form of its
  // caption. The site's own jobs print only the lines they name.
  const bare: Script = {
    ...script,
    beats: script.beats.map((one) => ({ ...one, tape: undefined })),
    troubles: script.troubles.map((trouble) => ({
      ...trouble,
      beats: trouble.beats.map((one) => ({ ...one, tape: undefined })),
    })),
  };

  test("prints a line on the tape for every beat, step and trouble alike", () => {
    const scene = compile(bare, { visitor: true });
    for (const step of scene.steps) {
      expect(step.tape?.length, step.id).toBe(1);
    }
    for (const trouble of scene.troubles ?? []) {
      for (const [at, beat] of trouble.beats.entries()) {
        expect(beat.tape?.length, `${trouble.id} ${String(at)}`).toBe(1);
      }
    }
  });

  test("the line is the caption, short: at most 60 characters, cut at a word", () => {
    const long =
      "The agent reads every line of the record and picks the four values the letter needs.";
    const one = {
      ...bare,
      beats: bare.beats.map((beat, index) =>
        index === 0 ? { ...beat, caption: long } : beat,
      ),
    };
    const scene = compile(one, { visitor: true });
    const line = scene.steps[0]?.tape?.[0] ?? "";
    expect(line.length).toBeLessThanOrEqual(60);
    expect(line).toMatch(/^The agent reads every line of the record/);
    expect(line).toMatch(/\.\.\.$/);
    expect(long.startsWith(line.slice(0, -3))).toBe(true);
    const short = compile(bare, { visitor: true }).steps[1];
    expect(short.tape).toEqual([script.beats[1].caption]);
  });

  test("a beat that names its own line keeps it", () => {
    const scene = compile(script, { visitor: true });
    // Every step of prior authorization names its own line.
    expect(scene.steps[0]?.tape).toEqual(script.beats[0].tape);
  });

  test("the site's own jobs print only the lines they name", () => {
    const scene = compile(bare);
    for (const step of scene.steps) expect(step.tape, step.id).toEqual([]);
  });
});

// Each job drawn from the kit lives in its own folder, src/jobs/<id>/.
// Its folder can add verbs of its own, change a shared verb for its own
// objects, and add objects and a job kind of its own, all without a
// change to this engine. Decision record 48 says why.

/** Prior authorization's script, with one beat changed. */
const withBeat = (at: number, beat: Record<string, unknown>): Script => ({
  ...script,
  beats: script.beats.map((one, index) =>
    index === at ? { ...one, ...beat } : one,
  ),
});
const stepAt = (id: string) => script.beats.findIndex((one) => one.id === id);

// Direction/32: in a rule's fork, "The manager reads it and signs" played
// while the camera stayed on the agent. In a visitor's script the camera
// goes where the caption is: a signature at another station turns the
// camera there first. Prior authorization's own frames don't change.
describe("the camera goes where a signature is", () => {
  const fork: Script = {
    ...script,
    troubles: [
      {
        id: "big",
        label: "A big one",
        from: "request",
        beats: [
          {
            caption: "The agent reads the big one.",
            verb: "pick",
            at: "agent",
          },
          { caption: "The manager signs it.", verb: "sign", at: "letter" },
        ],
      },
    ],
  };
  const visitorFork: Script = {
    ...fork,
    beats: fork.beats.map((one) => ({ ...one, tape: undefined })),
    troubles: (fork.troubles ?? []).map((trouble) => ({
      ...trouble,
      beats: trouble.beats.map((one) => ({ ...one, tape: undefined })),
    })),
  };

  test("in a visitor's fork, a signature at another station turns the camera there first", () => {
    const scene = compile(visitorFork, { visitor: true });
    const sign = scene.troubles?.[0]?.beats[1];
    expect(sign?.frames?.[0]?.pose.camera).toBeDefined();
  });

  test("a signature where the camera already is adds nothing", () => {
    const scene = compile(visitorFork, { visitor: true });
    const signStep = scene.steps.find((one) => one.id === "sign");
    const plain = compile(fork).steps.find((one) => one.id === "sign");
    expect(signStep?.frames).toEqual(plain?.frames);
  });

  test("prior authorization's own signature has no camera move of its own", () => {
    const plain = compile(fork);
    const sign = plain.troubles?.[0]?.beats[1];
    expect(sign?.frames?.[0]?.pose.camera).toBeUndefined();
  });
});

describe("a job's own verbs", () => {
  test("a verb that is neither shared nor the job's own is refused", () => {
    const dance = withBeat(0, { verb: "dance" });
    expect(() => compile(dance)).toThrow(/dance/);
    expect(() =>
      compile(dance, { verbs: { dance: (_beat, _now, ctx) => [ctx.hold(1)] } }),
    ).not.toThrow();
  });

  test("a job's own verb plays the frames it returns, from where the beats before left everything", () => {
    const seen: { station: string; job: number }[] = [];
    const dance: JobVerb = (_beat, now, ctx) => {
      seen.push({ station: now.station, job: now.poses.job.o });
      return [ctx.f({ job: { dx: 5 } }, 300, "out")];
    };
    const scene = compile(withBeat(stepAt("request"), { verb: "dance" }), {
      verbs: { dance },
    });
    expect(scene.steps[stepAt("request")]?.frames).toEqual([
      { pose: { job: { dx: 5 } }, duration: 300, ease: "out" },
    ]);
    // The press before it left the job showing, at the front desk.
    expect(seen).toEqual([{ station: "desk", job: 1 }]);
  });

  test("base is the shared verb, so a job can wrap one for its own objects", () => {
    const plain = compile(script);
    const wrapped = compile(script, {
      verbs: {
        deliver: (beat, now, ctx) => [...ctx.base(beat, now), ctx.hold(100)],
      },
    });
    const at = stepAt("request");
    expect(wrapped.steps[at]?.frames).toEqual([
      ...(plain.steps[at]?.frames ?? []),
      { pose: {}, duration: 100 },
    ]);
    // The other beats are as they were.
    expect(wrapped.steps.filter((_, index) => index !== at)).toEqual(
      plain.steps.filter((_, index) => index !== at),
    );
  });

  test("a job's verb can give its beat a pose, and the stations it also lights, or keep the shared ones", () => {
    const at = stepAt("request");
    const own = compile(withBeat(at, { verb: "dance" }), {
      verbs: {
        dance: {
          frames: (_beat, _now, ctx) => [ctx.hold(1)],
          pose: () => ({ camera: { dx: 1 } }),
          also: () => ["ehr", "agent"],
        },
      },
    });
    expect(own.steps[at]).toMatchObject({
      pose: { camera: { dx: 1 } },
      also: ["ehr", "agent"],
    });
    // A wrap with no pose or also of its own keeps the shared verb's.
    const press = stepAt("press");
    const kept = compile(script, {
      verbs: { press: { frames: (beat, now, ctx) => ctx.base(beat, now) } },
    });
    expect(kept.steps[press]).toEqual(compile(script).steps[press]);
  });

  test("a job's verb's pose sees where everything is before its beat, so it can cut to a later step", () => {
    const at = stepAt("sign");
    const scene = compile(withBeat(at, { verb: "dance" }), {
      verbs: {
        dance: {
          frames: () => [],
          // The pose takes the job to where it is at the end of the run.
          pose: (_beat, now, ctx) => ({
            job: { dx: now.poses.job.dx + ctx.born.x },
          }),
        },
      },
    });
    const plain = compile(script);
    const before = plain.steps
      .slice(0, at)
      .flatMap((step) => [
        step.pose ?? {},
        ...(step.frames ?? []).map((one) => one.pose),
      ])
      .reduce<number>(
        (dx, pose) => (Object.hasOwn(pose, "job") ? (pose.job.dx ?? dx) : dx),
        0,
      );
    expect(scene.steps[at]?.pose).toEqual({
      job: { dx: before + STATIONS.desk - 65 },
    });
  });

  test("ctx holds the helpers inside compile, and base, so a job's verb needs no change to the engine", () => {
    let ctx: VerbContext | undefined;
    compile(withBeat(0, { verb: "dance" }), {
      verbs: {
        dance: (_beat, _now, given) => {
          ctx = given;
          return [];
        },
      },
    });
    expect(Object.keys(ctx ?? {}).sort()).toEqual(
      [
        "arc",
        "base",
        "baseAlso",
        "basePose",
        "before",
        "born",
        "CLOSE",
        "close",
        "each",
        "f",
        "first",
        "formOf",
        "forms",
        "hold",
        "jobOf",
        "kind",
        "kit",
        "kitOf",
        "pairShot",
        "placeOf",
        "places",
        "point",
        "remaining",
        "REST",
        "restFrom",
        "script",
        "sendFrom",
        "shotAt",
        "span",
        "to",
        "travel",
        "TWIN",
        "twoShot",
        "WIDE",
      ].sort(),
    );
  });

  test("the helpers on ctx are the engine's own: where the cast stands, its kit, and the job's form", () => {
    let ctx: VerbContext | undefined;
    const scene = compile(withBeat(stepAt("letter"), { verb: "dance" }), {
      verbs: {
        dance: (_beat, now, given) => {
          ctx = given;
          expect(given.formOf(now)).toBe("record");
          return [];
        },
      },
    });
    if (ctx === undefined) throw new Error("The verb was never played.");
    expect(ctx.placeOf("agent").x).toBe(STATIONS.agent);
    expect(ctx.kitOf(ctx.placeOf("agent"))).toBe(KIT.robot);
    expect(ctx.kind).toBe("sheet");
    expect(ctx.forms[0]).toBe("slip");
    expect(ctx.places.map((one) => one.id)).toEqual(
      script.cast.map((one) => one.id),
    );
    expect(ctx.WIDE).toEqual(scene.opening?.camera);
    expect(ctx.shotAt(ctx.placeOf("letter"))).toEqual({
      ...KIT["writing-desk"].shot,
      dx: STATIONS.letter + KIT["writing-desk"].shot.dx,
    });
    // The job is drawn at the first station's way in.
    expect(ctx.point(ctx.placeOf("desk"), "in")).toEqual({ dx: 0, dy: 0 });
    // Where everything was before a step of the main run.
    expect(ctx.before("press").poses.job.o).toBe(0);
    expect(ctx.before("letter").poses.record.o).toBe(1);
  });

  test("the shared verbs keep the same list for every job: reply is the eBay store agent's own", () => {
    expect(VERBS).not.toContain("reply");
  });
});

describe("a job's own objects and job kind", () => {
  const box: KitObject = {
    line: "A plain box, for this test.",
    name: "the box",
    role: "other",
    width: 200,
    anchor: 100,
    height: 200,
    points: { in: { x: 0, y: 400 }, out: { x: 0, y: 400 } },
    parts: { lid: { o: 0 } },
    states: {
      rest: {},
      receiving: { lid: { o: 1 } },
      working: {},
      sending: {},
      failed: {},
      dimmed: {},
    },
    slots: [],
  };
  const boxes: Script = {
    ...script,
    cast: [...script.cast, { id: "box", object: "test-box", label: "Box" }],
  };

  test("join the shared kit for that job's script only", () => {
    expect(() => compile(boxes)).toThrow(/test-box/);
    const scene = compile(boxes, { objects: { "test-box": box } });
    expect(scene.parts.lid).toEqual({ o: 0 });
    const places = layout(boxes.cast, { ...KIT, "test-box": box });
    expect(places.at(-1)).toMatchObject({ id: "box", width: 200 });
    expect(() => layout(boxes.cast)).toThrow(/test-box/);
  });

  test("a job kind of its own gives the job its forms, and where its parts start, from what the engine knows", () => {
    const crates: Script = { ...script, job: "crate" };
    expect(() => compile(crates)).toThrow(/crate/);
    const kinds = {
      crate: {
        line: "A crate, for this test.",
        forms: ["crate", "lid-off"],
        parts: (ctx: VerbContext) => ({
          job: { o: 0 },
          crate: { o: 0, dx: ctx.born.x },
          "lid-off": { o: 0 },
        }),
      },
    };
    const scene = compile(crates, { kinds });
    expect(scene.parts.crate).toEqual({ o: 0, dx: STATIONS.desk - 65 });
    expect(scene.parts["lid-off"]).toEqual({ o: 0 });
    // A kind of its own has none of the sheet's chips.
    expect(Object.hasOwn(scene.parts, "chip1")).toBe(false);
    let forms: readonly string[] = [];
    compile(
      { ...crates, beats: [{ ...script.beats[0], verb: "dance" }] },
      {
        kinds,
        verbs: {
          dance: (_beat, _now, ctx): Frame[] => {
            forms = ctx.forms;
            return [];
          },
        },
      },
    );
    expect(forms).toEqual(["crate", "lid-off"]);
  });
});
