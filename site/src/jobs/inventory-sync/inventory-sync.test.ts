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
import { OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";

// Real-time inventory sync across marketplaces, as a script: the
// storyboard in direction/02, section "07. Real-time inventory sync across
// marketplaces". A suggested scene. He has not described this job yet.
// It has no robot, on purpose: a hub of gears does the work. A sale rings
// on marketplace A, the count drops once on the shelf, the new count goes
// out to every channel, one channel is down and its update waits and is
// tried again, and the last box sells once. "Break it" is beats 4 to 6,
// played on their own.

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
const kitAt = (id: string): KitObject => objectOf(placeOf(id).object);
/** Where the job is along the floor. It is drawn at the shelf's way in. */
const born = placeOf("shelf").x + OBJECTS["count-shelf"].points.in.x;
const worldX = (poses: Record<string, Pose>, name = "job") =>
  born + part(poses, name).dx;
/** How many of a station's stock items show. */
const stockLeft = (poses: Record<string, Pose>, id: string) =>
  (kitAt(id).stock ?? []).filter((item) => part(poses, item.part).o > 0).length;
const touches = (frames: Frame[], name: string, test: (one: Pose) => boolean) =>
  frames.some(
    (one) =>
      Object.hasOwn(one.pose, name) && test({ ...REST, ...one.pose[name] }),
  );
const REST: Pose = { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 1, d: 1 };

const TROUBLE = "channel-down";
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

const NEW_OBJECTS = {
  "count-shelf": "CountShelf",
  "gear-hub": "GearHub",
  "marketplace-a": "MarketplaceA",
  "marketplace-b": "MarketplaceB",
  "marketplace-c": "MarketplaceC",
  "waiting-tray": "WaitingTray",
} as const;

const CAPTIONS = [
  "Something sells on one marketplace.",
  "The count drops once, in one place.",
  "The new count goes out to every channel.",
  "One channel is down.",
  "Its update waits and is tried again.",
  "Nothing sells twice.",
];

describe("the job", () => {
  test("uses the id the site already has for it, and its title stays as the site has it", () => {
    expect(JOB_ID).toBe("inventory-sync");
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.title).toBe("Real-time inventory sync across marketplaces");
    expect(item?.text).toBe("Automation with no AI in it.");
    expect(job.id).toBe(JOB_ID);
    expect(job.script).toBe(script);
    // The build finds it in its own folder.
    expect(FOLDERS).toContain(job);
  });

  test("its switch is on, and it is in its own folder, not in src/switches.ts", () => {
    expect(job.on).toBe(true);
    expect(Object.hasOwn(SWITCHES, "inventorySyncScene")).toBe(false);
  });

  test("compiles to the scene it was before it moved into its own folder, value for value", () => {
    // Frozen from the scene-inventory branch at b6e0ee6, before the job
    // folders.
    const before = JSON.parse(
      readFileSync(join(import.meta.dirname, "scene.before.json"), "utf8"),
    ) as unknown;
    expect(JSON.parse(JSON.stringify(scene)) as unknown).toEqual(before);
  });

  test("its folder holds the objects, the job kind, and the verbs only it uses", () => {
    expect(Object.keys(job.objects ?? {}).sort()).toEqual(
      Object.keys(NEW_OBJECTS).sort(),
    );
    for (const name of Object.keys(job.objects ?? {})) {
      expect(Object.keys(SHARED), name).not.toContain(name);
    }
    expect(Object.keys(job.kinds ?? {})).toEqual(["sale"]);
    expect(script.job).toBe("sale");
    // Sell, count, sync, and race are its own verbs. It changes two shared
    // verbs for its own objects: wait in a tray with a clock, and retry
    // from it.
    expect(Object.keys(job.verbs ?? {}).sort()).toEqual(
      ["count", "race", "retry", "sell", "sync", "wait"].sort(),
    );
    for (const verb of ["sell", "count", "sync", "race"]) {
      expect(VERBS, verb).not.toContain(verb);
    }
  });

  test("its link preview picture stops as the new count goes out, step 3", () => {
    expect(job.preview).toBe("sync");
    expect(pictureFor(JOB_ID)).toMatchObject({
      path: "/link-preview/inventory-sync.png",
      from: "/job/inventory-sync",
      step: { number: 3, caption: "The new count goes out to every channel." },
    });
  });

  test("its still is the one in its folder", () => {
    expect(stillOf(JOB_ID)).toMatch(/inventory-sync\/still\.webp$/);
  });

  test("says it is a scripted demo with sample data, and how it ends", () => {
    expect(script.notice).toBe(
      "Scripted demo with sample data. No real marketplace.",
    );
    expect(script.end).toBe("Done. This is a demo, so no real stock moved.");
  });

  test("names no real brand or marketplace, and no number that was not measured", () => {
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
        /ebay|amazon|etsy|walmart|shopify|target|wayfair|newegg|mercado|tiktok|paypal|[0-9]/i,
      );
    }
  });

  test("has no robot: it is automation with no AI in it", () => {
    for (const one of script.cast) {
      expect(one.object, one.id).not.toMatch(/robot/);
      expect(one.label, one.id).not.toMatch(/agent|robot|AI/);
    }
    for (const beat of [
      ...script.beats,
      ...script.troubles.flatMap((one) => one.beats),
    ]) {
      expect(beat.caption, beat.caption).not.toMatch(/agent|robot|AI\b/);
    }
  });

  test("no caption says the same thing twice", () => {
    // No run of three words shows up twice in one caption.
    for (const caption of CAPTIONS) {
      const words = caption
        .toLowerCase()
        .replaceAll(/[^a-z ]/g, "")
        .split(" ");
      const runs = words
        .slice(2)
        .map((_, at) => words.slice(at, at + 3).join(" "));
      expect(new Set(runs).size, caption).toBe(runs.length);
    }
    expect(new Set(CAPTIONS).size).toBe(CAPTIONS.length);
  });
});

describe("the cast", () => {
  test("stands left to right: the shelf, the hub of gears, marketplaces A, B, and C, and the waiting tray", () => {
    expect(script.cast.map((one) => [one.id, one.object, one.label])).toEqual([
      ["shelf", "count-shelf", "The shelf"],
      ["hub", "gear-hub", "The hub"],
      ["a", "marketplace-a", "Marketplace A"],
      ["b", "marketplace-b", "Marketplace B"],
      ["c", "marketplace-c", "Marketplace C"],
      ["tray", "waiting-tray", "Waiting tray"],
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

  test("the three marketplaces are one drawing with three sets of parts, so no part is drawn twice", () => {
    const names = ["marketplace-a", "marketplace-b", "marketplace-c"].map(
      (id) => Object.keys(objectOf(id).parts),
    );
    const all = names.flat();
    expect(new Set(all).size).toBe(all.length);
    for (const [at, letter] of ["a", "b", "c"].entries()) {
      for (const name of names[at] ?? []) {
        expect(name.startsWith(`${letter}-`), name).toBe(true);
      }
    }
  });

  test("the shelf shows five boxes at the start, and each marketplace's window shows five", () => {
    const start = poseAt(scene, -1);
    for (const id of ["shelf", "a", "b", "c"]) {
      expect(stockLeft(start, id), id).toBe(5);
    }
  });
});

describe("the main run", () => {
  test("has the six beats of the storyboard, with its captions", () => {
    expect(script.beats.map((beat) => beat.caption)).toEqual(CAPTIONS);
    expect(ids).toEqual(["sale", "count", "sync", "down", "retry", "last"]);
  });

  test("each beat happens at its station", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "hub",
      "hub",
      "c",
      "tray",
      "c",
      "a",
    ]);
  });

  test("prints one short line on the tape at each beat, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Sold on Marketplace A."],
      ["Count dropped on the shelf."],
      ["New count sent to A, B, and C."],
      ["C is down. Its update waits."],
      ["Tried again. C is up to date."],
      ["Last box sold once. B shows sold out."],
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

  test("1. the bell rings on A, and a ticket goes from its door into the hub", () => {
    const frames = framesOf("sale");
    const rung = frames.filter(
      (one) =>
        Object.hasOwn(one.pose, "a-bell") && (one.pose["a-bell"].r ?? 0) !== 0,
    );
    expect(rung.length).toBeGreaterThanOrEqual(3);
    expect(part(pose("sale"), "a-bell").r).toBe(0);
    // The ticket shows on the way, and only B and C's bells stay still.
    expect(touches(frames, "ticket", (one) => one.o === 1)).toBe(true);
    expect(touches(frames, "b-bell", () => true)).toBe(false);
    expect(touches(frames, "c-bell", () => true)).toBe(false);
    // It starts at A's door, and ends in the hub, out of sight.
    const a = placeOf("a");
    const first = frames.find(
      (one) => Object.hasOwn(one.pose, "job") && one.pose.job.o === 1,
    );
    expect(born + (first?.pose.job.dx ?? 0)).toBeGreaterThan(a.left);
    const hub = placeOf("hub");
    expect(worldX(pose("sale"))).toBeGreaterThan(hub.left);
    expect(worldX(pose("sale"))).toBeLessThan(hub.left + hub.width);
    expect(part(pose("sale"), "job").o).toBe(0);
  });

  test("2. the gears turn a notch, and one box leaves the shelf. The windows wait", () => {
    for (const gear of Object.keys(OBJECTS["gear-hub"].notch)) {
      expect(part(pose("count"), gear).r, gear).not.toBe(
        part(before("count"), gear).r,
      );
    }
    expect(stockLeft(before("count"), "shelf")).toBe(5);
    expect(stockLeft(pose("count"), "shelf")).toBe(4);
    for (const id of ["a", "b", "c"]) {
      expect(stockLeft(pose("count"), id), id).toBe(5);
    }
  });

  test("3. three pulses leave the hub. A and B's windows lose one, and C's pulse is still at its door", () => {
    const frames = framesOf("sync");
    for (const name of ["job", "pulse2", "pulse3"]) {
      expect(
        touches(frames, name, (one) => one.o === 1),
        name,
      ).toBe(true);
    }
    expect(touches(frames, "pulse", (one) => one.o === 1)).toBe(true);
    // They all start at the hub.
    const hub = placeOf("hub");
    for (const name of ["job", "pulse2", "pulse3"]) {
      const out = frames.find(
        (one) => Object.hasOwn(one.pose, name) && one.pose[name].o === 1,
      );
      const x = born + (out?.pose[name]?.dx ?? 0);
      expect(x, name).toBeGreaterThan(hub.left);
      expect(x, name).toBeLessThan(hub.left + hub.width);
    }
    expect(stockLeft(pose("sync"), "a")).toBe(4);
    expect(stockLeft(pose("sync"), "b")).toBe(4);
    expect(stockLeft(pose("sync"), "c")).toBe(5);
    expect(stockLeft(pose("sync"), "shelf")).toBe(4);
    // The job is the pulse for C, and it waits at C's door, in sight.
    const c = placeOf("c");
    expect(part(pose("sync"), "job").o).toBe(1);
    expect(part(pose("sync"), "pulse").o).toBe(1);
    expect(part(pose("sync"), "ticket").o).toBe(0);
    expect(worldX(pose("sync"))).toBeGreaterThan(c.left);
    expect(worldX(pose("sync"))).toBeLessThan(c.left + c.width);
    // The other two pulses went into their windows.
    expect(part(pose("sync"), "pulse2").o).toBe(0);
    expect(part(pose("sync"), "pulse3").o).toBe(0);
  });

  test("4. C's shutters come down. The pulse bounces off and lands in the waiting tray, and the clock starts", () => {
    expect(part(before("down"), "c-shutter").dy).toBeLessThan(-200);
    expect(part(pose("down"), "c-shutter").dy).toBe(0);
    expect(part(pose("down"), "a-shutter").dy).toBeLessThan(-200);
    const tray = placeOf("tray");
    const clock = OBJECTS["waiting-tray"].clock;
    expect(worldX(pose("down"))).toBe(tray.x + clock.at.x);
    expect(part(pose("down"), "job").o).toBe(1);
    expect(part(before("down"), "tray-fill").d).toBe(0);
    expect(part(pose("down"), "tray-fill").d).toBeGreaterThan(0);
    // It bounced: it went right to C's window, then away from it.
    const c = placeOf("c");
    const door = c.x + OBJECTS["marketplace-c"].points.in.x;
    expect(
      touches(framesOf("down"), "job", (one) => born + one.dx === door),
    ).toBe(true);
    expect(stockLeft(pose("down"), "c")).toBe(5);
  });

  test("5. the round arrow turns, the shutters go up, the pulse lands, and C's window loses one", () => {
    expect(
      touches(framesOf("retry"), "tray-arrow", (one) => one.r === 360),
    ).toBe(true);
    expect(part(pose("retry"), "c-shutter").dy).toBe(
      OBJECTS["marketplace-c"].parts["c-shutter"].dy,
    );
    expect(stockLeft(pose("retry"), "c")).toBe(4);
    expect(part(pose("retry"), "job").o).toBe(0);
    expect(part(pose("retry"), "tray-fill").d).toBe(0);
    expect(part(pose("retry"), "tray-arrow").o).toBe(0);
    // Every channel now shows the same count as the shelf.
    for (const id of ["shelf", "a", "b", "c"]) {
      expect(stockLeft(pose("retry"), id), id).toBe(4);
    }
  });

  test("6. two hands reach for the last box, at A and at B. One gets it, and B's window says sold out", () => {
    const frames = framesOf("last");
    for (const hand of ["a-hand", "b-hand"]) {
      expect(
        touches(frames, hand, (one) => one.o === 1 && one.dy === 0),
        hand,
      ).toBe(true);
    }
    // They reach for the last one: each window is down to one first.
    const reached = frames.findIndex(
      (one) => Object.hasOwn(one.pose, "a-hand") && one.pose["a-hand"].dy === 0,
    );
    const lastOnes = poseAt(scene, index("last") - 1);
    for (const frame of frames.slice(0, reached)) {
      for (const [name, change] of Object.entries(frame.pose)) {
        lastOnes[name] = { ...(lastOnes[name] ?? REST), ...change };
      }
    }
    for (const id of ["shelf", "a", "b", "c"]) {
      expect(stockLeft(lastOnes, id), id).toBe(1);
    }
    // Then it sells once: none is left anywhere, and only B says so.
    for (const id of ["shelf", "a", "b", "c"]) {
      expect(stockLeft(pose("last"), id), id).toBe(0);
    }
    expect(part(pose("last"), "b-sold-out").o).toBe(1);
    expect(part(pose("last"), "a-sold-out").o).toBe(0);
    expect(script.words["sold-out"]).toBe("Sold out");
    // The hands go back.
    expect(part(pose("last"), "a-hand").o).toBe(0);
    expect(part(pose("last"), "b-hand").o).toBe(0);
  });
});

describe("the motion", () => {
  test("the job, the pulses, and the boxes travel on an arc: whenever one crosses, it lifts above both ends", () => {
    const shelfBoxes = OBJECTS["count-shelf"].stock.map((one) => one.part);
    for (const beat of everyBeat()) {
      for (const name of ["job", "pulse2", "pulse3", ...shelfBoxes]) {
        let now = part(beat.start, name);
        now = { ...now, ...beat.pose?.[name] };
        const start = now;
        let lifted = false;
        let crossed = 0;
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          crossed += next.dx - now.dx;
          if (Math.abs(next.dx - now.dx) >= 40) {
            lifted = lifted || next.dy < Math.min(now.dy, start.dy);
          }
          now = next;
        }
        if (Math.abs(crossed) >= 100) {
          expect(lifted, `${beat.name}: ${name}`).toBe(true);
        }
      }
    }
  });

  test("nothing appears from nowhere: a part is out of sight before it jumps to a new place", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", "pulse2", "pulse3"]) {
        let now = { ...part(beat.start, name), ...beat.pose?.[name] };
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

  test("the camera holds the working station whole at the end of every beat, close, and the job if it shows", () => {
    for (const beat of everyBeat()) {
      const camera = part(beat.end, "camera");
      const box = {
        left: camera.dx - camera.s / 2,
        right: camera.dx + camera.s / 2,
        top: camera.dy - camera.sx / 2,
        bottom: camera.dy + camera.sx / 2,
      };
      const place = placeOf(beat.station);
      const object = objectOf(place.object);
      expect(box.left, beat.name).toBeLessThanOrEqual(place.left + 10);
      expect(box.right, beat.name).toBeGreaterThanOrEqual(
        place.left + place.width - 10,
      );
      expect(box.top, beat.name).toBeLessThanOrEqual(
        FLOOR - (object.height ?? 0),
      );
      // The plate with its name sits under it, on the floor.
      expect(box.bottom, beat.name).toBeGreaterThanOrEqual(FLOOR + 56);
      // A close shot, so words stay big on a phone.
      expect(camera.s, beat.name).toBeLessThanOrEqual(700);
      // The job, if it shows, is in the shot.
      if (part(beat.end, "job").o > 0) {
        const x = worldX(beat.end);
        expect(x, beat.name).toBeGreaterThan(box.left);
        expect(x, beat.name).toBeLessThan(box.right);
      }
    }
  });

  test("the working station reacts in each beat: the bell, the gears, the windows, the shutters, the clock, the hands", () => {
    const moves = (id: string, names: string[]) =>
      framesOf(id).some((one) =>
        names.some((name) => Object.hasOwn(one.pose, name)),
      );
    expect(moves("sale", ["a-bell", "a-door"])).toBe(true);
    expect(moves("sale", ["hub-glow"])).toBe(true);
    expect(moves("count", ["gear1", "gear2", "gear3"])).toBe(true);
    expect(moves("sync", ["a-glow", "b-glow"])).toBe(true);
    expect(moves("down", ["c-shutter", "c-red"])).toBe(true);
    expect(moves("down", ["tray-fill", "tray-hand"])).toBe(true);
    expect(moves("retry", ["tray-arrow", "c-shutter"])).toBe(true);
    expect(moves("last", ["a-hand", "b-hand", "b-sold-out"])).toBe(true);
  });
});

describe("the light", () => {
  test("a beat that works more than one station lights each of them", () => {
    expect(scene.steps.map((step) => [step.id, step.also ?? []])).toEqual([
      ["sale", ["a"]],
      ["count", ["shelf"]],
      // A is left out: the last shot is of B and C, and A at its edge
      // would show half its plate.
      ["sync", ["hub", "b"]],
      ["down", ["c"]],
      ["retry", ["tray"]],
      ["last", ["b"]],
    ]);
  });

  test("in Break it, each beat lights its own stations", () => {
    expect(
      troubleOf(scene, TROUBLE).beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["tray", ["c"]],
      ["c", ["tray"]],
      ["a", ["b"]],
    ]);
  });
});

describe("Break it: beats 4 to 6, played on their own", () => {
  test("is the one trouble, a button that plays and stops", () => {
    expect(
      (scene.troubles ?? []).map((one) => [
        one.id,
        one.label,
        one.from,
        one.goOn,
      ]),
    ).toEqual([[TROUBLE, "One channel is down", "sale", undefined]]);
  });

  test("its beats are beats 4 to 6, with their captions and tape lines", () => {
    const beats = troubleOf(scene, TROUBLE).beats;
    expect(beats.map((beat) => beat.caption)).toEqual(CAPTIONS.slice(3));
    expect(beats.flatMap((beat) => beat.tape ?? [])).toEqual(
      scene.steps.slice(3).flatMap((step) => step.tape ?? []),
    );
  });

  test("it does not play beats 1 to 3 first: it cuts at once to where beat 4 starts", () => {
    // The player starts a trouble from its step, here the first. So the
    // trouble's first beat puts every part where beat 4 starts, at once.
    const cut = poseAt(scene, -1);
    for (const [name, change] of Object.entries(
      troubleOf(scene, TROUBLE).beats[0]?.pose ?? {},
    )) {
      cut[name] = { ...(cut[name] ?? REST), ...change };
    }
    expect(cut).toEqual(before("down"));
  });

  test("then plays beats 4, 5, and 6 just as the run does", () => {
    const beats = troubleOf(scene, TROUBLE).beats;
    expect(beats.map((beat) => beat.frames)).toEqual(
      scene.steps.slice(3).map((step) => step.frames),
    );
    expect(poseInTrouble(scene, TROUBLE, 2)).toEqual(pose("last"));
  });

  test("each of its beats moves for 3.1 seconds at most", () => {
    for (const beat of troubleOf(scene, TROUBLE).beats) {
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
