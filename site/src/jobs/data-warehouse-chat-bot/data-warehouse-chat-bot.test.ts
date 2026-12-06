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
import { KINDS, linksOf, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";

// Data warehouse pipelines and a company chat bot, as a script: the
// storyboard in direction/02, section "09". A suggested scene. He has not
// described this job yet. Crates of three shapes leave three sources down
// three pipes, a wash arch makes them one shape, they land on the
// warehouse's shelves, and cards in a card catalog index them, each tied
// to its shelf by a thread. Then someone asks the chat bot a question.
// The robot pulls two cards and answers, with a tag for each source.
// "Break it": nothing on file, and it says so.
//
// This job never ran in production. Nothing in it may say or hint that it
// did.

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
const places = layout(script.cast, KIT);
const placeOf = (id: string) => {
  const place = places.find((one) => one.id === id);
  if (place === undefined) throw new Error(`No station ${id}.`);
  return place;
};
/** Where every part of the job is drawn: the first station's way in. */
const born = {
  x: placeOf("sources").x + KIT.sources.points.in.x,
  y: KIT.sources.points.in.y,
};
/** Where a part of the job is, in the drawing. */
const world = (poses: Record<string, Pose>, name: string) => ({
  x: born.x + part(poses, name).dx,
  y: born.y + part(poses, name).dy,
});
const CRATES = ["crate1", "crate2", "crate3"] as const;
const CARDS = ["card1", "card2", "card3"] as const;
const THREADS = ["thread1", "thread2", "thread3"] as const;
const ITEMS = [...CRATES, ...CARDS] as const;
const DRAWERS = KIT["card-catalog"].drawers.map((one) => one.part);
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
/** Every word the scene shows or says. */
const allWords = () => [
  script.notice,
  script.end,
  ...script.cast.map((one) => one.label),
  ...script.beats.flatMap((beat) => [beat.title, beat.caption, ...beat.tape]),
  ...script.troubles.flatMap((trouble) => [
    trouble.label,
    ...trouble.beats.flatMap((beat) => [beat.caption, ...beat.tape]),
  ]),
  ...Object.values(script.words),
];

// Each object it added, and its drawing. All five are only its own, so
// they are in its own folder.
const NEW_OBJECTS = {
  sources: "Sources",
  "wash-arch": "WashArch",
  warehouse: "Warehouse",
  "card-catalog": "CardCatalog",
  "chat-window": "ChatWindow",
} as const;

describe("the job", () => {
  test("uses the id the site already has for it, and its title and line stay as the site has them", () => {
    expect(JOB_ID).toBe("data-warehouse-chat-bot");
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.title).toBe("Data warehouse pipelines and a company chat bot");
    expect(item?.text).toBe(
      "ETL into Databricks or Snowflake, and a chat bot that answers from that data.",
    );
    expect(job.id).toBe(JOB_ID);
    expect(job.script).toBe(script);
    // The build finds it in its own folder.
    expect(FOLDERS).toContain(job);
  });

  test("never ran in production, so its folder has no mark", () => {
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.production).toBe(false);
  });

  test("its switch is on, and it is in its own folder, not in src/switches.ts", () => {
    expect(job.on).toBe(true);
    expect(Object.hasOwn(SWITCHES, "dataWarehouseScene")).toBe(false);
  });

  test("compiles to the scene it was before it moved into its own folder, value for value", () => {
    // Frozen from the scene-warehouse branch at 82ea044, before the job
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
    // The robot at its counter stays shared: the eBay store agent uses it
    // too.
    expect(Object.keys(SHARED)).toContain("robot-counter");
    for (const name of Object.keys(job.objects ?? {})) {
      expect(Object.keys(SHARED), name).not.toContain(name);
    }
    expect(Object.keys(job.kinds ?? {})).toEqual(["crates"]);
    // Its six verbs are its own. It changes no shared verb.
    expect(Object.keys(job.verbs ?? {}).sort()).toEqual(
      ["chat", "cite", "clean", "flow", "index", "shelve"].sort(),
    );
    for (const verb of Object.keys(job.verbs ?? {})) {
      expect(VERBS, verb).not.toContain(verb);
    }
  });

  test("its link preview picture stops at the answer, step 6", () => {
    expect(job.preview).toBe("answer");
    expect(pictureFor(JOB_ID)).toMatchObject({
      path: "/link-preview/data-warehouse-chat-bot.png",
      from: "/job/data-warehouse-chat-bot",
      step: {
        number: 6,
        caption: "It answers, and shows where the answer came from.",
      },
    });
  });

  test("its still is the one in its folder", () => {
    expect(stillOf(JOB_ID)).toMatch(/data-warehouse-chat-bot\/still\.webp$/);
  });

  test("says it is a scripted demo with sample data, and how it ends", () => {
    expect(script.notice).toBe(
      "Scripted demo with sample data. No real records.",
    );
    expect(script.end).toBe("Done. This is a demo, so no real data moved.");
  });

  test("says nothing that hints it ran in production, shipped, or was used by a team", () => {
    for (const one of allWords()) {
      expect(one, one).not.toMatch(
        /production|\bprod\b|shipped|\bships\b|deploy|\blive\b|\bin use\b|\bused by\b|\bour team\b|\bour company\b/i,
      );
    }
  });

  test("names no real warehouse, chat product, or brand, and no number that was not measured", () => {
    for (const one of allWords()) {
      expect(one, one).not.toMatch(
        /databricks|snowflake|bigquery|redshift|slack|teams|chatgpt|openai|claude|gpt|[0-9]/i,
      );
    }
  });
});

describe("the cast", () => {
  test("stands left to right: the sources and their pipes, the wash arch, the warehouse, the card catalog, the robot, and the chat window", () => {
    expect(script.cast.map((one) => [one.id, one.object])).toEqual([
      ["sources", "sources"],
      ["wash", "wash-arch"],
      ["warehouse", "warehouse"],
      ["catalog", "card-catalog"],
      ["agent", "robot-counter"],
      ["chat", "chat-window"],
    ]);
    const xs = places.map((one) => one.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  test("the robot is the chat bot's agent: the shared robot, at the counter the eBay job drew", () => {
    expect(script.cast.find((one) => one.id === "agent")?.label).toBe(
      "The chat bot",
    );
  });

  test("the three source buildings are signed Sales, Orders, and Support", () => {
    expect(KIT.sources.slots).toEqual(["source1", "source2", "source3"]);
    expect([
      script.words.source1,
      script.words.source2,
      script.words.source3,
    ]).toEqual(["Sales", "Orders", "Support"]);
  });

  test("each object it adds is in the kit with the whole contract, and has its own drawing", () => {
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

  test("the job is a new kind, crates, with three items, a question, and an answer", () => {
    expect(script.job).toBe("crates");
    expect(KINDS.crates.forms).toEqual(["question", "answer"]);
    expect(KINDS.crates.items).toEqual(CRATES);
    expect(existsSync(join(import.meta.dirname, "CrateJob.astro"))).toBe(true);
  });

  test("each card's thread runs from its shelf in the warehouse to its drawer in the catalog", () => {
    const links = linksOf(places);
    const warehouse = placeOf("warehouse");
    const catalog = placeOf("catalog");
    expect(links).toHaveLength(3);
    for (const [at, link] of links.entries()) {
      const rack = KIT.warehouse.racks[at];
      expect(link.shelf.x, String(at)).toBeGreaterThan(warehouse.x + rack.x);
      expect(link.shelf.y, String(at)).toBe(rack.y);
      expect(link.drawer.x, String(at)).toBe(
        catalog.x + KIT["card-catalog"].drawers[at].tie.x,
      );
      expect(link.drawer.x).toBeGreaterThan(link.shelf.x);
    }
    // Three shelves, one above the other, so no two threads cross.
    const heights = links.map((one) => one.shelf.y);
    expect(new Set(heights).size).toBe(3);
  });
});

describe("the main run", () => {
  test("has the six beats of the storyboard, with its captions", () => {
    expect(script.beats.map((beat) => [beat.id, beat.caption])).toEqual([
      ["sources", "Data leaves its sources."],
      ["clean", "It is cleaned and shaped on the way."],
      ["land", "It lands in the warehouse."],
      ["search", "It is made searchable."],
      ["ask", "Someone asks the chat bot a question."],
      ["answer", "It answers, and shows where the answer came from."],
    ]);
    expect(ids).toEqual(script.beats.map((beat) => beat.id));
  });

  test("no caption says the same thing twice", () => {
    const captions = [
      ...script.beats.map((beat) => beat.caption),
      ...script.troubles.flatMap((one) =>
        one.beats.map((beat) => beat.caption),
      ),
    ];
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

  test("each beat happens at its station", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "sources",
      "wash",
      "warehouse",
      "catalog",
      "agent",
      "chat",
    ]);
  });

  test("prints one short line on the tape at each beat, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Pulled from three sources."],
      ["Cleaned. One shape."],
      ["Loaded into the warehouse."],
      ["Indexed for search."],
      ["Question in."],
      ["Answered from two sources."],
    ]);
  });

  test("each beat moves for about 2.4 to 3.1 seconds", () => {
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

  test("1. three crates, each its own shape, come out of the three buildings and roll down their pipes", () => {
    const start = poseAt(scene, -1);
    const end = pose("sources");
    const sources = placeOf("sources");
    for (const [at, crate] of CRATES.entries()) {
      const lane = KIT.sources.lanes[at];
      expect(part(start, crate).o, crate).toBe(0);
      expect(part(end, crate).o, crate).toBe(1);
      expect(part(end, `${crate}-raw`).o, crate).toBe(1);
      expect(part(end, `${crate}-clean`).o, crate).toBe(0);
      // It starts at the top of its pipe, and ends at the bottom.
      expect(world(start, crate), crate).toEqual({
        x: sources.x + lane.from.x,
        y: lane.from.y,
      });
      expect(world(end, crate), crate).toEqual({
        x: sources.x + lane.to.x,
        y: lane.to.y,
      });
      // Down the pipe: further right, and lower.
      expect(lane.to.x - lane.from.x, crate).toBeGreaterThan(60);
      expect(lane.to.y, crate).toBeGreaterThan(lane.from.y);
    }
    // The buildings' windows blink as the data leaves.
    expect(
      framesOf("sources").some((one) =>
        Object.keys(one.pose).some((name) => name.startsWith("src-light")),
      ),
    ).toBe(true);
  });

  test("2. the crates pass through the wash arch and come out all one shape, in a row", () => {
    const end = pose("clean");
    const wash = placeOf("wash");
    for (const crate of CRATES) {
      expect(part(before("clean"), `${crate}-raw`).o, crate).toBe(1);
      expect(part(end, `${crate}-raw`).o, crate).toBe(0);
      expect(part(end, `${crate}-clean`).o, crate).toBe(1);
      expect(part(end, crate).r, crate).toBe(0);
      // Past the middle of the arch, on its belt.
      expect(world(end, crate).x, crate).toBeGreaterThan(wash.x);
      expect(world(end, crate).x, crate).toBeLessThan(wash.left + wash.width);
    }
    const ys = CRATES.map((crate) => world(end, crate).y);
    expect(new Set(ys).size).toBe(1);
    // Each changes shape under the arch, one at a time, as it passes.
    const swaps = framesOf("clean").filter((one) =>
      CRATES.some(
        (crate) =>
          Object.hasOwn(one.pose, `${crate}-clean`) &&
          one.pose[`${crate}-clean`].o === 1,
      ),
    );
    expect(swaps).toHaveLength(3);
    // The spray runs while they pass, and stops after.
    expect(
      framesOf("clean").some(
        (one) => Object.hasOwn(one.pose, "spray") && one.pose.spray.o === 1,
      ),
    ).toBe(true);
    expect(part(end, "spray").o).toBe(0);
  });

  test("3. the crates stack onto the warehouse's shelves, one on each", () => {
    const end = pose("land");
    const warehouse = placeOf("warehouse");
    for (const [at, crate] of CRATES.entries()) {
      const rack = KIT.warehouse.racks[at];
      expect(world(end, crate), crate).toEqual({
        x: warehouse.x + rack.x,
        y: rack.y,
      });
      expect(part(end, crate).o, crate).toBe(1);
    }
  });

  test("4. cards fill the catalog's drawers, and a thread runs from each card to its shelf", () => {
    const start = before("search");
    const end = pose("search");
    for (const [at, card] of CARDS.entries()) {
      expect(part(start, card).o, card).toBe(0);
      expect(part(end, card).o, card).toBe(0);
      expect(part(start, THREADS[at]).d, THREADS[at]).toBe(0);
      expect(part(end, THREADS[at]).d, THREADS[at]).toBe(1);
      // The drawer shows it holds a card, and is shut again.
      const drawer = KIT["card-catalog"].drawers[at];
      expect(part(end, drawer.card).o, drawer.card).toBe(1);
      expect(part(end, drawer.part).dx, drawer.part).toBe(0);
    }
    // Each card shows on its way, and goes into its drawer.
    const catalog = placeOf("catalog");
    for (const [at, card] of CARDS.entries()) {
      const shown = framesOf("search").filter(
        (one) => Object.hasOwn(one.pose, card) && one.pose[card].o === 1,
      );
      expect(shown.length, card).toBeGreaterThan(0);
      const drawer = KIT["card-catalog"].drawers[at];
      expect(world(end, card), card).toEqual({
        x: catalog.x + drawer.in.x,
        y: drawer.in.y,
      });
    }
  });

  test("5. a question shows in the chat window, and goes to the robot", () => {
    const says = KIT["chat-window"].says;
    expect(part(before("ask"), says.ask).o).toBe(0);
    expect(part(pose("ask"), says.ask).o).toBe(1);
    expect(part(pose("ask"), "question").o).toBe(1);
    expect(part(pose("ask"), "job").o).toBe(1);
    const agent = placeOf("agent");
    expect(world(pose("ask"), "job")).toEqual({
      x: agent.x + KIT["robot-counter"].points.in.x,
      y: KIT["robot-counter"].points.in.y,
    });
    expect(script.words.ask).toBe(
      "What did customers ask about most this week?",
    );
  });

  test("6. the robot pulls two cards, the answer shows with two tags, and their threads light back to their shelves", () => {
    const says = KIT["chat-window"].says;
    const end = pose("answer");
    expect(part(end, says.answer).o).toBe(1);
    for (const tag of KIT["chat-window"].tags) {
      expect(part(end, tag).o, tag).toBe(1);
    }
    expect([script.words.tag1, script.words.tag2]).toEqual([
      "Support",
      "Orders",
    ]);
    // The cards for Support and Orders: their threads light. Sales' does not.
    expect(part(end, "thread3-lit").o).toBe(1);
    expect(part(end, "thread2-lit").o).toBe(1);
    expect(part(end, "thread1-lit").o).toBe(0);
    // Two cards cross to the robot, out of their drawers.
    const agent = placeOf("agent");
    let now = before("answer");
    const reached = new Set<string>();
    for (const frame of framesOf("answer")) {
      now = Object.fromEntries(
        Object.entries(now).map(([name, one]) => [
          name,
          { ...one, ...frame.pose[name] },
        ]),
      );
      for (const card of CARDS) {
        const here = world(now, card);
        if (part(now, card).o === 1 && Math.abs(here.x - agent.x) < 160) {
          reached.add(card);
        }
      }
    }
    expect([...reached].sort()).toEqual(["card2", "card3"]);
    // The job ends in the window, out of sight.
    expect(part(end, "job").o).toBe(0);
    expect(part(end, "answer").o).toBe(1);
  });
});

describe("the motion", () => {
  test("the job, the crates, and the cards travel on an arc: whenever one crosses, it lifts above both ends, but down a pipe and through the arch", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", ...ITEMS]) {
        let now = part(beat.start, name);
        now = { ...now, ...beat.pose?.[name] };
        const start = now;
        let lifted = false;
        let crossed = 0;
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          // A ride on a belt, or a roll down a pipe, follows what it rides.
          const rides = frame.ease === "linear" || beat.name === "sources";
          if (!rides) {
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

  test("nothing appears from nowhere: a part is out of sight whenever it jumps", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", ...ITEMS]) {
        let now = { ...part(beat.start, name), ...beat.pose?.[name] };
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          const jump = Math.hypot(next.dx - now.dx, next.dy - now.dy);
          if (jump > 160 && (frame.duration ?? 600) < 200) {
            expect(Math.min(now.o, next.o), `${beat.name}: ${name}`).toBe(0);
          }
          now = next;
        }
      }
    }
  });

  test("the camera holds the working station whole at the end of every beat, close enough for words on a phone", () => {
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
      expect(camera.s, beat.name).toBeLessThanOrEqual(700);
    }
  });

  test("while the data moves, every crate and card that shows is in the shot at the end of its beat", () => {
    for (const [at, step] of scene.steps.slice(0, 4).entries()) {
      const end = poseAt(scene, at);
      const camera = part(end, "camera");
      for (const name of ITEMS) {
        if (part(end, name).o === 0) continue;
        const x = world(end, name).x;
        expect(x, `${step.id}: ${name}`).toBeGreaterThan(
          camera.dx - camera.s / 2 + 30,
        );
        expect(x, `${step.id}: ${name}`).toBeLessThan(
          camera.dx + camera.s / 2 - 30,
        );
      }
    }
    // When the job shows, it is in the shot.
    for (const [at, step] of scene.steps.entries()) {
      const end = poseAt(scene, at);
      if (part(end, "job").o === 0) continue;
      const camera = part(end, "camera");
      const x = world(end, "job").x;
      expect(x, step.id).toBeGreaterThan(camera.dx - camera.s / 2);
      expect(x, step.id).toBeLessThan(camera.dx + camera.s / 2);
    }
  });

  test("the working station reacts in each beat", () => {
    const touches = (id: string, names: string[]) =>
      framesOf(id).some((one) =>
        names.some((name) => Object.hasOwn(one.pose, name)),
      );
    expect(touches("sources", ["src-light1", "src-glow"])).toBe(true);
    expect(touches("clean", ["spray", "wash-light"])).toBe(true);
    expect(touches("land", ["ware-lamp", "ware-glow"])).toBe(true);
    expect(touches("search", DRAWERS)).toBe(true);
    expect(touches("ask", ["pupils", "chat-glow"])).toBe(true);
    expect(touches("answer", ["pupils", "arm", "chat-glow"])).toBe(true);
  });
});

describe("the light", () => {
  test("a beat that works two stations lights both", () => {
    expect(scene.steps.map((step) => [step.id, step.also ?? []])).toEqual([
      ["sources", []],
      ["clean", []],
      ["land", []],
      ["search", ["warehouse"]],
      ["ask", ["chat"]],
      ["answer", ["catalog", "agent"]],
    ]);
  });

  test("in Break it, each beat lights its own station", () => {
    expect(
      troubleOf(scene, "nothing-on-file").beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["agent", ["chat"]],
      ["chat", ["catalog", "agent"]],
    ]);
  });
});

describe("Break it: nothing on file", () => {
  test("is the one trouble, a button that plays from the question and stops", () => {
    expect(
      (scene.troubles ?? []).map((one) => [
        one.id,
        one.label,
        one.from,
        one.goOn,
      ]),
    ).toEqual([["nothing-on-file", "Nothing on file", "ask", undefined]]);
  });

  test("says what happens, beat by beat, and ends on the storyboard's line", () => {
    expect(
      troubleOf(scene, "nothing-on-file").beats.map((beat) => beat.caption),
    ).toEqual([
      "Someone asks about suppliers.",
      "With no source, it says so. It does not make one up.",
    ]);
  });

  test("prints on the tape, adding lines and never changing one", () => {
    expect(
      troubleOf(scene, "nothing-on-file").beats.flatMap(
        (beat) => beat.tape ?? [],
      ),
    ).toEqual(["Question in: suppliers.", "No source on file. Said so."]);
  });

  test("asks a question no source holds", () => {
    const says = KIT["chat-window"].says;
    const first = poseInTrouble(scene, "nothing-on-file", 0);
    expect(part(first, says.ask2).o).toBe(1);
    expect(part(first, says.ask).o).toBe(0);
    expect(script.words.ask2).toBe("What does each supplier charge?");
  });

  test("the robot opens the drawers and finds no card, and the answer says I don't have that", () => {
    const says = KIT["chat-window"].says;
    const trouble = troubleOf(scene, "nothing-on-file");
    const search = trouble.beats[1]?.frames ?? [];
    // Every drawer opens.
    for (const drawer of DRAWERS) {
      expect(
        search.some(
          (one) =>
            Object.hasOwn(one.pose, drawer) && (one.pose[drawer].dx ?? 0) < 0,
        ),
        drawer,
      ).toBe(true);
    }
    // No card comes out.
    for (const card of CARDS) {
      expect(
        search.some(
          (one) => Object.hasOwn(one.pose, card) && (one.pose[card].o ?? 0) > 0,
        ),
        card,
      ).toBe(false);
    }
    // The robot shakes its head: its eyes go one way, then the other.
    const looks = search
      .filter((one) => Object.hasOwn(one.pose, "pupils"))
      .map((one) => Math.sign(one.pose.pupils.dx ?? 0))
      .filter((sign) => sign !== 0);
    const turns = looks.slice(1).filter((sign, at) => sign !== looks[at]);
    expect(turns.length).toBeGreaterThanOrEqual(2);
    const end = poseInTrouble(scene, "nothing-on-file", 1);
    expect(part(end, says.none).o).toBe(1);
    expect(part(end, says.answer).o).toBe(0);
    for (const thread of THREADS) {
      expect(part(end, `${thread}-lit`).o, thread).toBe(0);
    }
    expect(script.words.none).toBe("I don't have that.");
  });

  test("each of its beats moves for 2.4 to 3.1 seconds", () => {
    for (const beat of troubleOf(scene, "nothing-on-file").beats) {
      expect(durationOf(beat.frames ?? []), beat.caption).toBeLessThanOrEqual(
        3100,
      );
      expect(
        durationOf(beat.frames ?? []),
        beat.caption,
      ).toBeGreaterThanOrEqual(2400);
    }
  });
});
