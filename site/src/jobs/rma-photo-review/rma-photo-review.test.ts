import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildItems } from "../../data/build-items";
import { FOLDERS, stillOf } from "../../kit/folders";
import { FLOOR, KIT as SHARED } from "../../kit/kit";
import { compileJob, kitFor, layout, VERBS } from "../../kit/script";
import { pictureFor } from "../../lib/link-preview";
import {
  durationOf,
  HOLD,
  poseAt,
  poseInTrouble,
  troubleOf,
  type Frame,
  type Pose,
} from "../../lib/stage";
import { SWITCHES } from "../../switches";
import job from "./job";
import { CARDS as ITEMS, KINDS, OBJECTS, PHOTO_PARTS } from "./objects";
import { JOB_ID, script } from "./script";

// RMA photo review, as a script: the storyboard in direction/02, section
// "03. RMA photo review". A suggested scene. He has not described this
// job yet. A customer's phone sends three photos of a returned part. The
// agent looks at each with its glass and rings a mark on one. It checks
// them against the return rules, and the stack drops down the "Approve"
// chute. The printer feeds out a note, and the phone shows a tick.
// "Break it" has a blurry photo, and a stack the agent is not sure of.

const scene = compileJob(job);
/** The full kit for its script: the shared kit, and its own objects. */
const KIT = { ...SHARED, ...OBJECTS };
const ids = scene.steps.map((step) => step.id);
const index = (id: string) => ids.indexOf(id);
const pose = (id: string) => poseAt(scene, index(id));
const before = (id: string) => poseAt(scene, index(id) - 1);
const part = (poses: Record<string, Pose>, name: string): Pose => {
  if (!Object.hasOwn(poses, name)) {
    throw new Error(`The scene has no ${name}.`);
  }
  return poses[name];
};
const framesOf = (id: string): Frame[] =>
  scene.steps.find((step) => step.id === id)?.frames ?? [];
const places = layout(script.cast, kitFor(job));
const placeOf = (id: string) => {
  const place = places.find((one) => one.id === id);
  if (place === undefined) throw new Error(`No station ${id}.`);
  return place;
};
/** Where the job and the message are drawn: the phone's screen. */
const born = {
  x: placeOf("phone").x + KIT["customer-phone"].points.in.x,
  y: KIT["customer-phone"].points.in.y,
};
/** Where a part that moves with the job's offsets is, along the floor. */
const worldX = (poses: Record<string, Pose>, name = "job") =>
  born.x + part(poses, name).dx;
const worldY = (poses: Record<string, Pose>, name = "job") =>
  born.y + part(poses, name).dy;
const CARDS = ["card1", "card2", "card3"] as const;
/** The parts each frame of a run of frames leaves, in turn. */
const walk = (start: Record<string, Pose>, frames: Frame[]) => {
  const out: Record<string, Pose>[] = [];
  let now = start;
  for (const frame of frames) {
    now = { ...now };
    for (const [name, change] of Object.entries(frame.pose)) {
      now[name] = { ...part(now, name), ...change };
    }
    out.push(now);
  }
  return out;
};
/** Every beat of the run and of each trouble: its frames, and the poses around it. */
const everyBeat = () => [
  ...scene.steps.map((step, at) => ({
    name: step.id,
    station: step.station,
    start: poseAt(scene, at - 1),
    pose: step.pose,
    frames: step.frames ?? [],
    end: poseAt(scene, at),
  })),
  ...(scene.troubles ?? []).flatMap((trouble) =>
    trouble.beats.map((beat, at) => {
      const start =
        at === 0
          ? poseAt(scene, index(trouble.from) - 1)
          : poseInTrouble(scene, trouble.id, at - 1);
      return {
        name: `${trouble.id} ${String(at + 1)}`,
        station: beat.station ?? "",
        start,
        pose: beat.pose,
        frames: beat.frames ?? [],
        end: poseInTrouble(scene, trouble.id, at),
      };
    }),
  ),
];
/** Every caption the visitor reads in this scene. */
const captions = [
  ...script.beats.map((beat) => beat.caption),
  ...script.troubles.flatMap((trouble) =>
    trouble.beats.map((beat) => beat.caption),
  ),
];

// Each object it added, and its drawing. All four are in its own folder.
const NEW_OBJECTS = {
  "customer-phone": "CustomerPhone",
  "robot-bench": "RobotBench",
  "rule-book": "RuleBook",
  chutes: "Chutes",
} as const;

describe("the job", () => {
  test("uses the id the site already has for it, and its title stays as the site has it", () => {
    expect(JOB_ID).toBe("rma-photo-review");
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.title).toBe("RMA photo review");
    expect(job.id).toBe(JOB_ID);
    expect(job.script).toBe(script);
    // The build finds it in its own folder.
    expect(FOLDERS).toContain(job);
  });

  test("its switch is on, and it is in its own folder, not in src/switches.ts", () => {
    expect(job.on).toBe(true);
    expect(Object.hasOwn(SWITCHES, "rmaPhotoScene")).toBe(false);
  });

  test("compiles to the scene it was before it moved into its own folder, value for value", () => {
    // Frozen from the scene-rma branch at 33d4b5b, before the job folders.
    const before = JSON.parse(
      readFileSync(join(import.meta.dirname, "scene.before.json"), "utf8"),
    ) as unknown;
    expect(JSON.parse(JSON.stringify(scene)) as unknown).toEqual(before);
  });

  test("its folder holds the objects, the job kind, and the verbs only it uses", () => {
    expect(Object.keys(job.objects ?? {}).sort()).toEqual(
      Object.keys(NEW_OBJECTS).sort(),
    );
    // The label printer stays shared: the eBay store agent uses it too.
    expect(Object.keys(SHARED)).toContain("label-printer");
    for (const name of Object.keys(job.objects ?? {})) {
      expect(Object.keys(SHARED), name).not.toContain(name);
    }
    expect(Object.keys(job.kinds ?? {})).toEqual(["photos"]);
    // Arrive, inspect, consult, and notify are its own verbs. It changes
    // one shared verb for its own objects: send, down a chute.
    expect(Object.keys(job.verbs ?? {}).sort()).toEqual(
      ["arrive", "consult", "inspect", "notify", "send"].sort(),
    );
    for (const verb of ["arrive", "inspect", "consult", "notify"]) {
      expect(VERBS, verb).not.toContain(verb);
    }
  });

  test("its link preview picture stops as the agent looks at each photo, step 2", () => {
    expect(job.preview).toBe("look");
    expect(pictureFor(JOB_ID)).toMatchObject({
      path: "/link-preview/rma-photo-review.png",
      from: "/job/rma-photo-review",
      step: { number: 2, caption: "The agent looks at each photo." },
    });
  });

  test("its still is the one in its folder", () => {
    expect(stillOf(JOB_ID)).toMatch(/rma-photo-review\/still\.webp$/);
  });

  test("says it is a scripted demo with sample data, and how it ends", () => {
    expect(script.notice).toBe(
      "Scripted demo with sample data. Not a real return.",
    );
    expect(script.end).toBe(
      "Done. This is a demo, so no real return was checked.",
    );
  });

  test("names no real brand, and no number that was not measured", () => {
    const words = [
      script.notice,
      script.end,
      ...script.cast.map((one) => one.label),
      ...script.beats.flatMap((beat) => [
        beat.title,
        beat.caption,
        ...beat.tape,
      ]),
      ...script.troubles.flatMap((trouble) => [
        trouble.label,
        ...trouble.beats.flatMap((beat) => [beat.caption, ...beat.tape]),
      ]),
      ...Object.values(script.words),
    ];
    for (const one of words) {
      expect(one, one).not.toMatch(
        /ebay|amazon|apple|iphone|android|samsung|google|ups|fedex|usps|dhl|paypal|[0-9]/i,
      );
    }
  });

  test("no caption says the same thing twice", () => {
    // No run of three words shows up twice in one caption.
    for (const caption of captions) {
      const words = caption
        .toLowerCase()
        .replaceAll(/[^a-z ]/g, "")
        .split(" ");
      const runs = words
        .slice(2)
        .map((_, at) => words.slice(at, at + 3).join(" "));
      expect(new Set(runs).size, caption).toBe(runs.length);
    }
    expect(new Set(captions).size).toBe(captions.length);
  });
});

describe("the cast", () => {
  test("stands left to right: the customer's phone, the agent at its table, the rule book, the three chutes, and the note printer", () => {
    expect(script.cast.map((one) => [one.id, one.object])).toEqual([
      ["phone", "customer-phone"],
      ["agent", "robot-bench"],
      ["rules", "rule-book"],
      ["chutes", "chutes"],
      ["printer", "label-printer"],
    ]);
    const xs = places.map((one) => one.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  test("each object it adds is in its folder with the whole contract, and has its own drawing", () => {
    for (const [id, file] of Object.entries(NEW_OBJECTS)) {
      const object = KIT[id as keyof typeof KIT];
      expect(object, id).toBeDefined();
      expect(object.width, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeLessThan(object.width);
      expect("height" in object && object.height > 0, id).toBe(true);
      expect(Object.keys(object.points).sort(), id).toEqual(["in", "out"]);
      expect(Object.keys(object.states).sort(), id).toEqual(
        ["dimmed", "failed", "receiving", "rest", "sending", "working"].sort(),
      );
      // Each state but rest changes something it draws.
      for (const state of [
        "receiving",
        "working",
        "sending",
        "failed",
        "dimmed",
      ] as const) {
        expect(
          Object.keys(object.states[state]).length,
          `${id} ${state}`,
        ).toBeGreaterThan(0);
        // And only parts it has.
        for (const name of Object.keys(object.states[state])) {
          expect(Object.keys(object.parts), `${id} ${state}`).toContain(name);
        }
      }
      expect(object.line.length, id).toBeGreaterThan(20);
      expect(Array.isArray(object.slots), id).toBe(true);
      expect(existsSync(join(import.meta.dirname, `${file}.astro`)), file).toBe(
        true,
      );
    }
  });

  test("the job is a stack of three photos, a kind of job in its folder with its own drawing", () => {
    expect(script.job).toBe("photos");
    expect(KINDS.photos.forms).toEqual(["photos", "note", "reply"]);
    expect(KINDS.photos.parts).toBe(PHOTO_PARTS);
    expect(ITEMS).toEqual(CARDS);
    for (const card of CARDS) {
      expect(Object.keys(PHOTO_PARTS)).toContain(card);
      expect(Object.keys(PHOTO_PARTS)).toContain(`${card}-blur`);
      expect(Object.keys(PHOTO_PARTS)).toContain(`${card}-ring`);
    }
    expect(existsSync(join(import.meta.dirname, "PhotoJob.astro"))).toBe(true);
  });

  test("the chutes say Approve, Deny, and Ask a person", () => {
    expect(Object.keys(KIT.chutes.exits)).toEqual([
      "approve",
      "deny",
      "person",
    ]);
    expect(script.words.approve).toBe("Approve");
    expect(script.words.deny).toBe("Deny");
    expect(script.words.person).toBe("Ask a person");
  });
});

describe("the main run", () => {
  test("has the five beats of the storyboard, with its captions", () => {
    expect(script.beats.map((beat) => [beat.id, beat.caption])).toEqual([
      ["photos", "A customer sends photos of a returned part."],
      ["look", "The agent looks at each photo."],
      ["rules", "It checks them against the return rules."],
      ["decide", "It decides."],
      ["tell", "It writes the note and tells the customer."],
    ]);
    expect(ids).toEqual(script.beats.map((beat) => beat.id));
  });

  test("each beat happens at its station", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "agent",
      "agent",
      "rules",
      "chutes",
      "phone",
    ]);
  });

  test("prints one short line on the tape at each beat, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Photos in."],
      ["Mark found on one photo."],
      ["Return rules met."],
      ["Approved."],
      ["Note printed. Customer told."],
    ]);
  });

  test("each beat moves for about 2.5 to 3 seconds", () => {
    for (const step of scene.steps) {
      const time = durationOf(step.frames ?? []);
      expect(time, step.id).toBeGreaterThanOrEqual(2400);
      expect(time, step.id).toBeLessThanOrEqual(3100);
    }
  });

  test("holds for 0.9 seconds at most after a beat", () => {
    expect(HOLD).toBeLessThanOrEqual(900);
  });

  test("takes 18 to 24 seconds in all", () => {
    const total = scene.steps.reduce(
      (sum, step) => sum + durationOf(step.frames ?? []) + HOLD,
      0,
    );
    expect(total).toBeGreaterThanOrEqual(18000);
    expect(total).toBeLessThanOrEqual(24000);
  });

  test("1. the phone flashes three times, and three photo cards fly to the table and fan out", () => {
    const flashes = framesOf("photos").filter(
      (one) =>
        Object.hasOwn(one.pose, "phone-flash") &&
        one.pose["phone-flash"].o === 1,
    );
    expect(flashes).toHaveLength(3);
    expect(part(pose("photos"), "phone-flash").o).toBe(0);
    expect(part(before("photos"), "job").o).toBe(0);
    expect(part(pose("photos"), "job").o).toBe(1);
    expect(part(pose("photos"), "photos").o).toBe(1);
    // It lands on the agent's table.
    const agent = placeOf("agent");
    expect(worldX(pose("photos"))).toBe(
      agent.x + KIT["robot-bench"].points.in.x,
    );
    // Fanned out: left to right, and well apart.
    const xs = CARDS.map((card) => part(pose("photos"), card).dx);
    expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(100);
    expect(xs[2] - xs[1]).toBeGreaterThanOrEqual(100);
    // Before, they were a stack.
    const stack = CARDS.map((card) => part(before("photos"), card).dx);
    expect(Math.max(...stack) - Math.min(...stack)).toBeLessThan(30);
  });

  test("2. the glass passes over each card, and a ring is drawn around a mark on one", () => {
    const agent = placeOf("agent");
    const tool = KIT["robot-bench"].tool;
    const start = before("look");
    const job = worldX(start);
    // Where the glass lands: the end of each of its moves, not the top of
    // an arc on the way.
    const frames = framesOf("look");
    const stops = walk(start, frames)
      .filter((_, at) => {
        const frame = frames[at];
        return Object.hasOwn(frame.pose, tool.part) && frame.ease !== "out";
      })
      .map((one) => agent.x + tool.x + part(one, tool.part).dx);
    for (const card of CARDS) {
      const x = job + part(start, card).dx;
      expect(
        stops.some((at) => Math.abs(at - x) < 20),
        card,
      ).toBe(true);
    }
    // In order, left to right.
    const firsts = CARDS.map((card) =>
      stops.findIndex((at) => Math.abs(at - (job + part(start, card).dx)) < 20),
    );
    expect([...firsts].sort((a, b) => a - b)).toEqual(firsts);
    // One ring, drawn whole. The others stay undrawn.
    const rings = CARDS.map((card) => part(pose("look"), `${card}-ring`).d);
    expect(rings.filter((one) => one === 1)).toHaveLength(1);
    expect(rings.filter((one) => one === 0)).toHaveLength(2);
    // The glass is back in the robot's hand.
    expect(part(pose("look"), tool.part).dx).toBe(0);
    expect(part(pose("look"), tool.part).dy).toBe(0);
  });

  test("3. the rule book opens, and three lines get ticks, one by one", () => {
    expect(part(before("rules"), "book-open").o).toBe(0);
    expect(part(pose("rules"), "book-open").o).toBe(1);
    const ticks = KIT["rule-book"].ticks.map((one) => one.tick);
    expect(ticks).toHaveLength(3);
    const firsts = ticks.map((tick) =>
      framesOf("rules").findIndex(
        (one) => Object.hasOwn(one.pose, tick) && one.pose[tick].o === 1,
      ),
    );
    for (const at of firsts) expect(at).toBeGreaterThanOrEqual(0);
    expect(firsts[0]).toBeLessThan(firsts[1] ?? 0);
    expect(firsts[1]).toBeLessThan(firsts[2] ?? 0);
    for (const tick of ticks) expect(part(pose("rules"), tick).o).toBe(1);
    // The agent turns to read them.
    expect(
      framesOf("rules").some(
        (one) =>
          Object.hasOwn(one.pose, "pupils") && (one.pose.pupils.dx ?? 0) > 0,
      ),
    ).toBe(true);
  });

  test("4. the cards square up into a stack and drop down the Approve chute, and the other two dim", () => {
    // Squared up before they leave the table.
    const frames = framesOf("decide");
    const states = walk(before("decide"), frames);
    const leaves = states.findIndex(
      (one) => Math.abs(worldX(one) - worldX(before("decide"))) > 100,
    );
    expect(leaves).toBeGreaterThan(0);
    const squared = states[leaves - 1];
    for (const card of CARDS) {
      expect(part(squared, card).dx, card).toBe(PHOTO_PARTS[card].dx ?? 0);
    }
    // Down the Approve chute, and out of sight.
    const chutes = placeOf("chutes");
    expect(worldX(pose("decide"))).toBe(chutes.x + KIT.chutes.exits.approve.x);
    expect(worldY(pose("decide"))).toBeGreaterThan(KIT.chutes.exits.approve.y);
    expect(part(pose("decide"), "job").o).toBe(0);
    expect(part(pose("decide"), "light-approve").o).toBe(1);
    expect(part(pose("decide"), "chute-approve").o).toBe(1);
    for (const other of ["deny", "person"]) {
      expect(part(pose("decide"), `chute-${other}`).o, other).toBeLessThan(0.5);
      expect(part(pose("decide"), `light-${other}`).o, other).toBe(0);
    }
  });

  test("5. the printer feeds out a note, a message crosses back to the phone, and the phone shows a tick", () => {
    const frames = framesOf("tell");
    const fed = frames.findIndex(
      (one) => Object.hasOwn(one.pose, "label") && one.pose.label.dy === 0,
    );
    const note = frames.findIndex(
      (one) => Object.hasOwn(one.pose, "note") && one.pose.note.o === 1,
    );
    const reply = frames.findIndex(
      (one) => Object.hasOwn(one.pose, "reply") && one.pose.reply.o === 1,
    );
    expect(fed).toBeGreaterThanOrEqual(0);
    expect(note).toBeGreaterThan(fed);
    expect(reply).toBeGreaterThan(note);
    // The note comes out where the printer's own paper was.
    const printer = placeOf("printer");
    const states = walk(before("tell"), frames);
    expect(worldX(states[note] ?? {})).toBe(
      printer.x + KIT["label-printer"].points.out.x,
    );
    // The message goes into the phone, and the phone shows a tick.
    const phone = placeOf("phone");
    expect(worldX(pose("tell"))).toBe(
      phone.x + KIT["customer-phone"].points.in.x,
    );
    expect(part(pose("tell"), "job").o).toBe(0);
    expect(part(before("tell"), "phone-tick").o).toBe(0);
    expect(part(pose("tell"), "phone-tick").o).toBe(1);
  });
});

describe("the motion", () => {
  test("the job, the cards, the glass, and the message travel on an arc: whenever one crosses, it lifts above both ends", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", "ask", "glass", ...CARDS]) {
        let now = part(beat.start, name);
        now = { ...now, ...beat.pose?.[name] };
        const start = now;
        let lifted = false;
        let crossed = 0;
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          if (frame.ease !== "linear") {
            crossed += next.dx - now.dx;
            if (Math.abs(next.dx - now.dx) >= 40) {
              lifted = lifted || next.dy < Math.min(now.dy, start.dy);
            }
          }
          now = next;
        }
        if (Math.abs(crossed) >= 100) {
          expect(lifted, `${beat.name}: ${name}`).toBe(true);
        }
      }
    }
  });

  test("nothing appears from nowhere: the job and the message are out of sight before they jump", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", "ask"]) {
        let now = part(beat.start, name);
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          const jump = Math.hypot(next.dx - now.dx, next.dy - now.dy);
          if (jump > 260 && (frame.duration ?? 600) < 200) {
            expect(Math.min(now.o, next.o), `${beat.name}: ${name}`).toBe(0);
          }
          now = next;
        }
      }
    }
  });

  test("the camera holds the working station whole at the end of every beat, and the job if it shows", () => {
    for (const beat of everyBeat()) {
      const camera = part(beat.end, "camera");
      const box = {
        left: camera.dx - camera.s / 2,
        right: camera.dx + camera.s / 2,
        top: camera.dy - camera.sx / 2,
        bottom: camera.dy + camera.sx / 2,
      };
      const place = placeOf(beat.station);
      const height = kitFor(job)[place.object].height ?? 0;
      expect(box.left, beat.name).toBeLessThanOrEqual(place.left + 10);
      expect(box.right, beat.name).toBeGreaterThanOrEqual(
        place.left + place.width - 10,
      );
      expect(box.top, beat.name).toBeLessThanOrEqual(FLOOR - height);
      // The plate with its name sits under it, on the floor.
      expect(box.bottom, beat.name).toBeGreaterThanOrEqual(FLOOR + 56);
      // A close shot, so words stay big on a phone.
      expect(camera.s, beat.name).toBeLessThanOrEqual(700);
    }
    // In the main run, the job is in the shot whenever it shows. At the
    // rule book it waits on the table, out of the book's shot.
    for (const [at, step] of scene.steps.entries()) {
      const end = poseAt(scene, at);
      if (part(end, "job").o === 0 || step.id === "rules") continue;
      const camera = part(end, "camera");
      const x = worldX(end);
      expect(x, step.id).toBeGreaterThan(camera.dx - camera.s / 2);
      expect(x, step.id).toBeLessThan(camera.dx + camera.s / 2);
    }
  });

  test("the message to the customer stays in the shot as it lands", () => {
    const end = poseInTrouble(scene, "blurry-photo", 2);
    const camera = part(end, "camera");
    const x = worldX(end, "ask");
    expect(x).toBeGreaterThan(camera.dx - camera.s / 2 + 100);
    expect(x).toBeLessThan(camera.dx + camera.s / 2 - 100);
    expect(worldY(end, "ask")).toBeGreaterThan(camera.dy - camera.sx / 2 + 40);
  });

  test("the working station reacts in each beat: the phone flashes, the glass moves, the book opens, a chute lights, the printer prints", () => {
    const touches = (id: string, names: string[]) =>
      framesOf(id).some((one) =>
        names.some((name) => Object.hasOwn(one.pose, name)),
      );
    expect(touches("photos", ["phone-flash"])).toBe(true);
    expect(touches("look", ["glass", "pupils"])).toBe(true);
    expect(touches("rules", ["book-open", "book-closed"])).toBe(true);
    expect(touches("decide", ["light-approve"])).toBe(true);
    expect(touches("tell", ["label", "printer-light"])).toBe(true);
    expect(touches("tell", ["phone-glow"])).toBe(true);
  });
});

describe("the light", () => {
  test("a beat that works two stations lights both: the phone as it sends, the agent as it reads the rules, the printer as it prints", () => {
    expect(scene.steps.map((step) => [step.id, step.also ?? []])).toEqual([
      ["photos", ["phone"]],
      ["look", []],
      ["rules", ["agent"]],
      ["decide", ["agent"]],
      ["tell", ["printer"]],
    ]);
  });

  test("in Break it, each beat lights its own station", () => {
    expect(
      troubleOf(scene, "blurry-photo").beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["agent", ["phone"]],
      ["agent", []],
      ["phone", ["agent"]],
    ]);
    expect(
      troubleOf(scene, "not-sure").beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["rules", ["agent"]],
      ["chutes", ["agent"]],
    ]);
  });
});

describe("Break it", () => {
  test("has two troubles: a blurry photo, and not sure. Each plays and stops", () => {
    expect(
      (scene.troubles ?? []).map((one) => [
        one.id,
        one.label,
        one.from,
        one.goOn,
      ]),
    ).toEqual([
      ["blurry-photo", "A blurry photo", "photos", undefined],
      ["not-sure", "Not sure", "rules", undefined],
    ]);
  });

  test("a blurry photo: says what happens, beat by beat, and ends on the storyboard's line", () => {
    expect(
      troubleOf(scene, "blurry-photo").beats.map((beat) => beat.caption),
    ).toEqual([
      "One of the photos comes in blurry.",
      "The agent holds it up and shakes its head.",
      "It asks for a better photo. It does not guess.",
    ]);
    expect(
      troubleOf(scene, "blurry-photo").beats.flatMap((beat) => beat.tape ?? []),
    ).toEqual([
      "Photos in. One is blurry.",
      "Blurry photo. Not used.",
      "Asked for a new photo.",
    ]);
  });

  test("a blurry photo: one card is a blur, the robot holds it up and shakes its head, and the phone is asked again", () => {
    const first = poseInTrouble(scene, "blurry-photo", 0);
    expect(part(first, "card2-blur").o).toBe(1);
    expect(part(first, "card2-sharp").o).toBe(0);
    expect(part(first, "card1-blur").o).toBe(0);
    // Held up to the robot's face.
    const second = poseInTrouble(scene, "blurry-photo", 1);
    const agent = placeOf("agent");
    const held = {
      x: worldX(second) + part(second, "card2").dx,
      y: worldY(second) + part(second, "card2").dy,
    };
    const holds = KIT["robot-bench"].holds;
    expect(held.x).toBe(agent.x + holds.x);
    expect(held.y).toBe(holds.y);
    // It shakes its head: it sways side to side.
    const sways = troubleOf(scene, "blurry-photo")
      .beats[1]?.frames?.filter(
        (one) => Object.hasOwn(one.pose, "bot") && (one.pose.bot.r ?? 0) !== 0,
      )
      .map((one) => Math.sign(one.pose.bot.r ?? 0));
    expect(sways?.length).toBeGreaterThanOrEqual(2);
    expect(new Set(sways)).toEqual(new Set([-1, 1]));
    // No ring is drawn: it does not guess.
    for (const card of CARDS) {
      expect(part(second, `${card}-ring`).d, card).toBe(0);
    }
    // The ask goes to the phone, and stays there to be read. The photos
    // stay on the table, and the phone shows no tick.
    const end = poseInTrouble(scene, "blurry-photo", 2);
    const phone = placeOf("phone");
    expect(part(end, "ask").o).toBe(1);
    expect(worldX(end, "ask")).toBe(
      phone.x + KIT["customer-phone"].points.out.x,
    );
    expect(worldY(end, "ask")).toBe(KIT["customer-phone"].points.out.y);
    expect(script.words.ask).toBe("Please send that one again.");
    expect(part(end, "photos").o).toBe(1);
    expect(worldX(end)).toBe(agent.x + KIT["robot-bench"].points.in.x);
    expect(part(end, "card2").dx).toBe(part(poseAt(scene, 0), "card2").dx);
    expect(part(end, "phone-tick").o).toBe(0);
  });

  test("not sure: one rule gets a question mark, and the stack goes down Ask a person", () => {
    expect(
      troubleOf(scene, "not-sure").beats.map((beat) => beat.caption),
    ).toEqual([
      "One rule does not fit these photos.",
      "When it is not sure, a person decides.",
    ]);
    expect(
      troubleOf(scene, "not-sure").beats.flatMap((beat) => beat.tape ?? []),
    ).toEqual(["One rule is unclear.", "Sent to a person."]);
    const first = poseInTrouble(scene, "not-sure", 0);
    const [one, two, three] = KIT["rule-book"].ticks;
    expect(part(first, one.tick).o).toBe(1);
    expect(part(first, two.tick).o).toBe(1);
    expect(part(first, three.tick).o).toBe(0);
    expect(part(first, three.doubt).o).toBe(1);
    const end = poseInTrouble(scene, "not-sure", 1);
    const chutes = placeOf("chutes");
    expect(worldX(end)).toBe(chutes.x + KIT.chutes.exits.person.x);
    expect(part(end, "job").o).toBe(0);
    expect(part(end, "light-person").o).toBe(1);
    expect(part(end, "light-approve").o).toBe(0);
    expect(part(end, "chute-approve").o).toBeLessThan(0.5);
  });

  test("each of their beats moves for 2 to 3.1 seconds", () => {
    for (const trouble of scene.troubles ?? []) {
      for (const beat of trouble.beats) {
        const time = durationOf(beat.frames ?? []);
        expect(time, beat.caption).toBeLessThanOrEqual(3100);
        expect(time, beat.caption).toBeGreaterThanOrEqual(2000);
      }
    }
  });
});
