import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildItems } from "../../data/build-items";
import { FOLDERS, stillOf } from "../../kit/folders";
import { FLOOR, KIT as SHARED, type KitObject } from "../../kit/kit";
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
import { JOB_ID, script } from "./script";

// The eBay store agent, as a script: the storyboard in direction/02,
// section "02. eBay store agent". A suggested scene. He has not described
// this job yet. The store's bell rings, the agent takes a box off the
// shelf, the printer labels it, the belt takes it out, the window's stock
// drops by one, a buyer's question gets a reply, and a refund waits for a
// person. "Break it" sells the last box twice.

const scene = compileJob(job);
/** The full kit for its script: the shared kit, and its own objects. */
const KIT = kitFor(job);
const objectOf = (name: string): KitObject => {
  if (!Object.hasOwn(KIT, name)) throw new Error(`The kit has no ${name}.`);
  return KIT[name];
};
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
const places = layout(script.cast, KIT);
const placeOf = (id: string) => {
  const place = places.find((one) => one.id === id);
  if (place === undefined) throw new Error(`No station ${id}.`);
  return place;
};
/** Where the job is along the floor. It is drawn at the store's door. */
const worldX = (poses: Record<string, Pose>) =>
  placeOf("store").x +
  objectOf("storefront").points.in.x +
  part(poses, "job").dx;
/** How many of a station's stock items show. */
const stockLeft = (poses: Record<string, Pose>, object: string) => {
  const stock = objectOf(object).stock ?? [];
  return stock.filter((item) => part(poses, item.part).o > 0).length;
};
/** Every beat of the run and of the trouble: its frames, and the poses before it. */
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
        station: script.troubles.at(0)?.beats.at(at)?.at ?? "",
        start,
        pose: beat.pose,
        frames: beat.frames ?? [],
        end: poseInTrouble(scene, trouble.id, at),
      };
    }),
  ),
];

// Each object it added, and its drawing. The four only it uses are in its
// own folder. The two another job uses too stay in the shared kit.
const NEW_OBJECTS = {
  storefront: "Storefront",
  shelf: "Shelf",
  "robot-counter": "../../kit/RobotCounter",
  "label-printer": "../../kit/LabelPrinter",
  conveyor: "Conveyor",
  "person-desk": "PersonDesk",
} as const;

describe("the job", () => {
  test("uses the id the site already has for it, and its title stays as the site has it", () => {
    expect(JOB_ID).toBe("ebay-store-agent");
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.title).toBe("eBay store agent");
    expect(job.id).toBe(JOB_ID);
    expect(job.script).toBe(script);
    // The build finds it in its own folder.
    expect(FOLDERS).toContain(job);
  });

  test("its switch is on, and it is in its own folder, not in src/switches.ts", () => {
    expect(job.on).toBe(true);
    expect(Object.hasOwn(SWITCHES, "ebayStoreScene")).toBe(false);
  });

  test("compiles to the scene it was before it moved into its own folder, value for value", () => {
    // Frozen from the scene-ebay branch at 7a45721, before the job folders.
    const before = JSON.parse(
      readFileSync(join(import.meta.dirname, "scene.before.json"), "utf8"),
    ) as unknown;
    expect(JSON.parse(JSON.stringify(scene)) as unknown).toEqual(before);
  });

  test("its folder holds the objects, the job kind, and the verbs only it uses", () => {
    expect(Object.keys(job.objects ?? {}).sort()).toEqual(
      ["conveyor", "person-desk", "shelf", "storefront"].sort(),
    );
    // The robot at its counter and the label printer stay shared: the
    // data warehouse job and RMA photo review use them too.
    expect(Object.keys(SHARED)).toContain("robot-counter");
    expect(Object.keys(SHARED)).toContain("label-printer");
    for (const name of Object.keys(job.objects ?? {})) {
      expect(Object.keys(SHARED), name).not.toContain(name);
    }
    expect(Object.keys(job.kinds ?? {})).toEqual(["ticket"]);
    expect(script.job).toBe("ticket");
    // Reply is its own verb. It changes four shared verbs for its own
    // objects: pick from a shelf, send on a belt, ask a person at their
    // desk, and refuse the second order.
    expect(Object.keys(job.verbs ?? {}).sort()).toEqual(
      ["ask", "pick", "refuse", "reply", "send"].sort(),
    );
    expect(VERBS).not.toContain("reply");
  });

  test("its link preview picture stops at the shelf, step 2", () => {
    expect(job.preview).toBe("shelf");
    expect(pictureFor(JOB_ID)).toMatchObject({
      path: "/link-preview/ebay-store-agent.png",
      from: "/job/ebay-store-agent",
      step: { number: 2, caption: "The agent checks the shelf." },
    });
  });

  test("its still is the one in its folder", () => {
    expect(stillOf(JOB_ID)).toMatch(/ebay-store-agent\/still\.webp$/);
  });

  test("says it is a scripted demo with sample data, and how it ends", () => {
    expect(script.notice).toBe(
      "Scripted demo with sample data. Not a real store.",
    );
    expect(script.end).toBe("Done. This is a demo, so nothing was sold.");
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
      expect(one, one).not.toMatch(/ebay|amazon|etsy|shopify|paypal|[0-9]/i);
    }
  });
});

describe("the cast", () => {
  test("stands left to right: the store, the shelf, the agent at its counter, the printer, the belt to Out, and a person's desk", () => {
    expect(script.cast.map((one) => [one.id, one.object])).toEqual([
      ["store", "storefront"],
      ["shelf", "shelf"],
      ["agent", "robot-counter"],
      ["printer", "label-printer"],
      ["out", "conveyor"],
      ["person", "person-desk"],
    ]);
    const xs = places.map((one) => one.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  test("each object it adds is in the kit with the whole contract, and has its own drawing", () => {
    for (const [id, file] of Object.entries(NEW_OBJECTS)) {
      const object = objectOf(id);
      expect(object, id).toBeDefined();
      expect(object.width, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeLessThan(object.width);
      expect(object.height ?? 0, id).toBeGreaterThan(0);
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
      }
      expect(object.line.length, id).toBeGreaterThan(20);
      expect(Array.isArray(object.slots), id).toBe(true);
      expect(existsSync(join(import.meta.dirname, `${file}.astro`)), file).toBe(
        true,
      );
    }
  });

  test("the store's window and the shelf each show four boxes of stock at the start", () => {
    const start = poseAt(scene, -1);
    expect(stockLeft(start, "storefront")).toBe(4);
    expect(stockLeft(start, "shelf")).toBe(4);
  });
});

describe("the main run", () => {
  test("has the six beats of the storyboard, with its captions", () => {
    expect(script.beats.map((beat) => [beat.id, beat.caption])).toEqual([
      ["order", "An order comes in."],
      ["shelf", "The agent checks the shelf."],
      ["pack", "It prints the label and packs the box."],
      ["listing", "It updates the listing."],
      ["question", "A buyer asks a question. It drafts the reply."],
      // A caption never says the same thing twice (the workstation, 6
      // December).
      ["refund", "A refund comes in. Money decisions wait for a person."],
    ]);
    expect(ids).toEqual(script.beats.map((beat) => beat.id));
  });

  test("each beat happens at its station", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "store",
      "agent",
      "printer",
      "store",
      "agent",
      "person",
    ]);
  });

  test("prints one short line on the tape at each beat, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Order in."],
      ["Took a box off the shelf."],
      ["Label printed. Box packed."],
      ["Listing updated."],
      ["Reply drafted."],
      ["Refund sent to a person."],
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

  test("1. the bell rings, and a ticket pops out of the door", () => {
    const rung = framesOf("order").filter(
      (one) => Object.hasOwn(one.pose, "bell") && (one.pose.bell.r ?? 0) !== 0,
    );
    expect(rung.length).toBeGreaterThanOrEqual(3);
    expect(part(pose("order"), "bell").r).toBe(0);
    expect(part(pose("order"), "job").o).toBe(1);
    expect(part(pose("order"), "ticket").o).toBe(1);
    const door = part(poseAt(scene, -1), "job");
    const out = part(pose("order"), "job");
    expect(Math.hypot(out.dx - door.dx, out.dy - door.dy)).toBeGreaterThan(40);
  });

  test("2. the robot looks at the shelf, one box leaves it, and the job becomes that box", () => {
    expect(
      framesOf("shelf").some(
        (one) =>
          Object.hasOwn(one.pose, "pupils") && (one.pose.pupils.dx ?? 0) < 0,
      ),
    ).toBe(true);
    expect(stockLeft(before("shelf"), "shelf")).toBe(4);
    expect(stockLeft(pose("shelf"), "shelf")).toBe(3);
    expect(part(pose("shelf"), "parcel").o).toBe(1);
    expect(part(pose("shelf"), "ticket").o).toBe(0);
    // The box lands in the agent's hands.
    const agent = placeOf("agent");
    expect(worldX(pose("shelf"))).toBe(
      agent.x + objectOf("robot-counter").points.out.x,
    );
  });

  test("3. the printer feeds out a label, it sticks to the box, and the box rides the belt to Out", () => {
    expect(
      framesOf("pack").some(
        (one) =>
          Object.hasOwn(one.pose, "label") && (one.pose.label.dy ?? 1) === 0,
      ),
    ).toBe(true);
    expect(part(pose("pack"), "parcel-label").o).toBe(1);
    expect(
      framesOf("pack").some(
        (one) => Object.hasOwn(one.pose, "job") && one.ease === "linear",
      ),
    ).toBe(true);
    // It ends in the Out bay, and goes out of sight there.
    const out = placeOf("out");
    expect(worldX(pose("pack"))).toBe(
      out.x + objectOf("conveyor").points.out.x,
    );
    expect(part(pose("pack"), "job").o).toBe(0);
  });

  test("4. the window's row of stock loses one box", () => {
    expect(stockLeft(before("listing"), "storefront")).toBe(4);
    expect(stockLeft(pose("listing"), "storefront")).toBe(3);
  });

  test("5. a question leaves the store, and a reply goes back", () => {
    const frames = framesOf("question");
    const asked = frames.findIndex(
      (one) => Object.hasOwn(one.pose, "bubble") && one.pose.bubble.o === 1,
    );
    const replied = frames.findIndex(
      (one) => Object.hasOwn(one.pose, "reply") && one.pose.reply.o === 1,
    );
    expect(asked).toBeGreaterThanOrEqual(0);
    expect(replied).toBeGreaterThan(asked);
    // The reply ends back at the store, where the question came from.
    const store = placeOf("store");
    expect(worldX(pose("question"))).toBeGreaterThan(store.left);
    expect(worldX(pose("question"))).toBeLessThan(store.left + store.width);
  });

  test("6. a refund with a coin goes to the person's desk, and a hand stamps it", () => {
    expect(part(pose("refund"), "refund").o).toBe(1);
    expect(
      framesOf("refund").some(
        (one) =>
          Object.hasOwn(one.pose, "stamp-hand") &&
          one.pose["stamp-hand"].dy === 0,
      ),
    ).toBe(true);
    expect(part(pose("refund"), "stamped").o).toBe(1);
    const person = placeOf("person");
    expect(worldX(pose("refund"))).toBe(
      person.x + objectOf("person-desk").points.in.x,
    );
  });
});

describe("the motion", () => {
  test("the job and the box travel on an arc: whenever one crosses, it lifts above both ends, but on the belt", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", "job2", "box1", "box2", "box3", "box4"]) {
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

  test("nothing appears from nowhere: the job is out of sight before it changes form at a new place", () => {
    for (const beat of everyBeat()) {
      let now = part(beat.start, "job");
      for (const frame of beat.frames) {
        const next = { ...now, ...frame.pose.job };
        const jump = Math.hypot(next.dx - now.dx, next.dy - now.dy);
        if (jump > 260 && (frame.duration ?? 600) < 200) {
          // A jump this far, this fast, is only allowed while out of sight.
          expect(Math.min(now.o, next.o), beat.name).toBe(0);
        }
        now = next;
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
      const height = objectOf(place.object).height ?? 0;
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
    // In the main run, the job is in the shot whenever it shows.
    for (const [at, step] of scene.steps.entries()) {
      const end = poseAt(scene, at);
      if (part(end, "job").o === 0) continue;
      const camera = part(end, "camera");
      const x = worldX(end);
      expect(x, step.id).toBeGreaterThan(camera.dx - camera.s / 2);
      expect(x, step.id).toBeLessThan(camera.dx + camera.s / 2);
    }
  });

  test("the working station lights in each beat: the bell rings, the robot works, the printer prints, the window glows, the stamp comes down", () => {
    const touches = (id: string, names: string[]) =>
      framesOf(id).some((one) =>
        names.some((name) => Object.hasOwn(one.pose, name)),
      );
    expect(touches("order", ["bell", "door"])).toBe(true);
    expect(touches("shelf", ["arm", "box2-glow"])).toBe(true);
    expect(touches("pack", ["label", "printer-light"])).toBe(true);
    expect(touches("pack", ["out-light", "belt"])).toBe(true);
    expect(touches("listing", ["store-glow"])).toBe(true);
    expect(touches("question", ["pupils", "arm"])).toBe(true);
    expect(touches("refund", ["stamp-hand"])).toBe(true);
  });
});

describe("the light", () => {
  test("a beat that works two stations lights both: the shelf as its box goes, the belt as the box rides, the agent as the refund stops there", () => {
    expect(scene.steps.map((step) => [step.id, step.also ?? []])).toEqual([
      ["order", []],
      ["shelf", ["shelf"]],
      ["pack", ["out"]],
      ["listing", ["agent"]],
      ["question", ["store"]],
      ["refund", ["agent"]],
    ]);
  });

  test("in Break it, each beat lights its own station", () => {
    expect(
      troubleOf(scene, "two-buyers").beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["store", []],
      ["agent", ["shelf"]],
      ["store", []],
    ]);
  });
});

describe("Break it: two buyers, one box", () => {
  test("is the one trouble, a button that plays from the first beat and stops", () => {
    expect(
      (scene.troubles ?? []).map((one) => [
        one.id,
        one.label,
        one.from,
        one.goOn,
      ]),
    ).toEqual([["two-buyers", "Two buyers, one box", "order", undefined]]);
  });

  test("says what happens, beat by beat, and ends on the storyboard's line", () => {
    expect(
      troubleOf(scene, "two-buyers").beats.map((beat) => beat.caption),
    ).toEqual([
      "Two buyers order the last box.",
      "One order gets it.",
      "The last one sells once.",
    ]);
  });

  test("prints on the tape, adding lines and never changing one", () => {
    expect(
      troubleOf(scene, "two-buyers").beats.flatMap((beat) => beat.tape ?? []),
    ).toEqual([
      "Two orders, one box.",
      "Sold to the first order.",
      "Second order: sold out.",
    ]);
  });

  test("starts with one box on the shelf and one in the window, and two tickets come out", () => {
    const first = poseInTrouble(scene, "two-buyers", 0);
    expect(stockLeft(first, "shelf")).toBe(1);
    expect(stockLeft(first, "storefront")).toBe(1);
    expect(part(first, "job").o).toBe(1);
    expect(part(first, "job2").o).toBe(1);
    expect(part(first, "ticket").o).toBe(1);
  });

  test("one order gets the box, and the other is told it is sold out", () => {
    const second = poseInTrouble(scene, "two-buyers", 1);
    expect(stockLeft(second, "shelf")).toBe(0);
    expect(part(second, "parcel").o).toBe(1);
    expect(part(second, "sold-out").o).toBe(0);
    const end = poseInTrouble(scene, "two-buyers", 2);
    expect(part(end, "sold-out").o).toBe(1);
    expect(part(end, "job2").o).toBe(1);
    expect(stockLeft(end, "storefront")).toBe(0);
    expect(part(end, "sold-out-sign").o).toBe(1);
    expect(script.words["sold-out"]).toBe("Sold out");
  });

  test("each of its beats moves for 3.1 seconds at most", () => {
    for (const beat of troubleOf(scene, "two-buyers").beats) {
      expect(durationOf(beat.frames ?? []), beat.caption).toBeLessThanOrEqual(
        3100,
      );
      expect(
        durationOf(beat.frames ?? []),
        beat.caption,
      ).toBeGreaterThanOrEqual(2000);
    }
  });
});
