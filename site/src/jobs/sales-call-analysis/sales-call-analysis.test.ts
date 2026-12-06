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
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";

// Sales call analysis, as a script: the storyboard in direction/02,
// section "04. Sales call analysis". A suggested scene. He has not
// described this job yet. A call ends and a cassette pops out of the
// recorder. It goes into a slot in the agent's desk, and a transcript
// rolls out. The agent checks it against its checklist, writes a card
// with a summary and coaching notes, and pins the card to the team board.
// "Break it" plays bad audio: the transcript has gaps, the card says so,
// and a person takes the recording to listen.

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
/** The job is drawn at the recorder's slot, the call desk's way in. */
const born = {
  x: placeOf("call").x + OBJECTS["call-desk"].points.in.x,
  y: OBJECTS["call-desk"].points.in.y,
};
/** Where the job is in the drawing. */
const world = (poses: Record<string, Pose>) => ({
  x: born.x + part(poses, "job").dx,
  y: born.y + part(poses, "job").dy,
});
/** A point of a station's, in the drawing. */
const at = (station: string, point: { x: number; y: number }) => ({
  x: placeOf(station).x + point.x,
  y: point.y,
});
const DESK = OBJECTS["robot-desk"];
const BOARD = OBJECTS["team-board"];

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
        station: beat.station ?? "",
        start,
        pose: beat.pose,
        frames: beat.frames ?? [],
        end: poseInTrouble(scene, trouble.id, at),
      };
    }),
  ),
];

const NEW_OBJECTS = {
  "call-desk": "CallDesk",
  "robot-desk": "RobotDesk",
  "team-board": "TeamBoard",
} as const;

/** Every word the scene can show or print. */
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

describe("the job", () => {
  test("uses the id the site already has for it, and its title stays as the site has it", () => {
    expect(JOB_ID).toBe("sales-call-analysis");
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.title).toBe("Sales call analysis");
    expect(job.id).toBe(JOB_ID);
    expect(job.script).toBe(script);
    // The build finds it in its own folder.
    expect(FOLDERS).toContain(job);
  });

  test("compiles to the scene it was before it moved into its own folder, value for value", () => {
    // Frozen from the scene-sales branch at 2c06299, before the job folders.
    const before = JSON.parse(
      readFileSync(join(import.meta.dirname, "scene.before.json"), "utf8"),
    ) as unknown;
    expect(JSON.parse(JSON.stringify(scene)) as unknown).toEqual(before);
  });

  test("its folder holds the objects, the job kind, and the verbs only it uses", () => {
    expect(Object.keys(job.objects ?? {}).sort()).toEqual(
      ["call-desk", "robot-desk", "team-board"].sort(),
    );
    for (const name of Object.keys(job.objects ?? {})) {
      expect(Object.keys(SHARED), name).not.toContain(name);
    }
    expect(Object.keys(job.kinds ?? {})).toEqual(["call"]);
    // Convert, check, and write are its own verbs. It changes one shared
    // verb for its own desk: ask, where a person's hand takes the
    // recording.
    expect(Object.keys(job.verbs ?? {}).sort()).toEqual(
      ["ask", "check", "convert", "write"].sort(),
    );
    for (const verb of ["convert", "check", "write"]) {
      expect(VERBS, verb).not.toContain(verb);
    }
  });

  test("its link preview picture stops at the checklist, step 3", () => {
    expect(job.preview).toBe("checklist");
    expect(pictureFor(JOB_ID)).toMatchObject({
      path: "/link-preview/sales-call-analysis.png",
      from: "/job/sales-call-analysis",
      step: {
        number: 3,
        caption: "The agent checks it against the checklist.",
      },
    });
  });

  test("has a still for its folder in the cabinet, a WebP file, in its own folder", () => {
    expect(stillOf(JOB_ID)).toMatch(/sales-call-analysis\/still\.webp$/);
    const still = join(import.meta.dirname, "still.webp");
    expect(existsSync(still)).toBe(true);
    const head = readFileSync(still);
    expect(head.subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(head.subarray(8, 12).toString("latin1")).toBe("WEBP");
  });

  test("its switch is on, and it is in its own folder, not in src/switches.ts", () => {
    expect(job.on).toBe(true);
    expect(Object.hasOwn(SWITCHES, "salesCallScene")).toBe(false);
  });

  test("says it is a scripted demo with sample data, and how it ends", () => {
    expect(script.notice).toBe(
      "Scripted demo with sample data. Not a real call.",
    );
    expect(script.end).toBe("Done. This is a demo, so no real call was heard.");
  });

  test("names no real product or brand, and no number that was not measured", () => {
    for (const one of allWords()) {
      expect(one, one).not.toMatch(
        /zoom|gong|chorus|salesforce|hubspot|teams|webex|otter|whisper|openai|claude|[0-9]/i,
      );
    }
  });

  test("a caption never says the same thing twice", () => {
    const captions = [
      ...script.beats.map((beat) => beat.caption),
      ...script.troubles.flatMap((trouble) =>
        trouble.beats.map((beat) => beat.caption),
      ),
    ];
    const sentences = captions.flatMap((caption) =>
      caption
        .split(/(?<=\.)\s+/)
        .map((one) => one.toLowerCase().replace(/[^a-z ]/g, "")),
    );
    expect(new Set(sentences).size).toBe(sentences.length);
  });
});

describe("the cast", () => {
  test("stands left to right: the call desk with its phone and recorder, the agent at its desk, and the team board", () => {
    expect(script.cast.map((one) => [one.id, one.object])).toEqual([
      ["call", "call-desk"],
      ["agent", "robot-desk"],
      ["board", "team-board"],
    ]);
    const xs = places.map((one) => one.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  test("each object it adds is in the kit with the whole contract, and has its own drawing", () => {
    for (const [id, file] of Object.entries(NEW_OBJECTS)) {
      const object = OBJECTS[id as keyof typeof OBJECTS];
      expect(object, id).toBeDefined();
      expect(object.width, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeLessThan(object.width);
      expect("height" in object && object.height > 0, id).toBe(true);
      expect("shot" in object, id).toBe(true);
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

  test("the job is a recording, a transcript, and a card, with its own drawing", () => {
    expect(script.job).toBe("call");
    expect(KINDS.call.forms).toEqual(["cassette", "transcript", "card"]);
    expect(existsSync(join(import.meta.dirname, "CallJob.astro"))).toBe(true);
  });

  test("the agent is the same robot as every other job's", () => {
    const drawing = readFileSync(
      join(import.meta.dirname, "RobotDesk.astro"),
      "utf8",
    );
    expect(drawing).toContain(
      'import RobotBody from "../../kit/RobotBody.astro"',
    );
    expect(drawing).toContain("<RobotBody />");
  });

  test("the agent's checklist has ticks and a dash, and each item has a line of the transcript to match", () => {
    const items = DESK.checklist;
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(items.some((one) => one.ok)).toBe(true);
    expect(items.some((one) => !one.ok)).toBe(true);
    const lines = items.map((one) => one.line);
    expect(new Set(lines).size).toBe(lines.length);
  });
});

describe("the main run", () => {
  test("has the five beats of the storyboard, with its captions", () => {
    expect(script.beats.map((beat) => [beat.id, beat.caption])).toEqual([
      ["ends", "A sales call ends."],
      ["transcript", "The recording becomes a transcript."],
      ["checklist", "The agent checks it against the checklist."],
      ["notes", "It writes a summary and coaching notes."],
      ["file", "It files them where the team works."],
    ]);
    expect(ids).toEqual(script.beats.map((beat) => beat.id));
  });

  test("each beat happens at its station", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "call",
      "agent",
      "agent",
      "agent",
      "board",
    ]);
  });

  test("prints one short line on the tape at each beat, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Call ended. Recording saved."],
      ["Transcript ready."],
      ["Checklist done."],
      ["Summary and notes written."],
      ["Filed to the team board."],
    ]);
  });

  test("each beat moves for about 3 seconds", () => {
    for (const step of scene.steps) {
      const time = durationOf(step.frames ?? []);
      expect(time, step.id).toBeGreaterThanOrEqual(2800);
      expect(time, step.id).toBeLessThanOrEqual(3600);
    }
  });

  test("every move is about 300, 600, or 900 milliseconds, and none is longer", () => {
    for (const beat of everyBeat()) {
      for (const frame of beat.frames) {
        expect(frame.duration ?? 600, beat.name).toBeLessThanOrEqual(900);
      }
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

  test("1. the wave over the phone goes flat, and a cassette pops out of the recorder", () => {
    const squeezes = framesOf("ends").filter((one) =>
      Object.hasOwn(one.pose, "wave"),
    );
    expect(squeezes.length).toBeGreaterThanOrEqual(3);
    expect(part(before("ends"), "wave").o).toBe(1);
    expect(part(before("ends"), "wave-flat").o).toBe(0);
    expect(part(pose("ends"), "wave").o).toBe(0);
    expect(part(pose("ends"), "wave-flat").o).toBe(1);
    expect(part(pose("ends"), "job").o).toBe(1);
    expect(part(pose("ends"), "cassette").o).toBe(1);
    const door = world(poseAt(scene, -1));
    const out = world(pose("ends"));
    expect(door.y - out.y).toBeGreaterThan(30);
    expect(out).toEqual(at("call", OBJECTS["call-desk"].points.out));
  });

  test("2. the cassette goes into the slot, and a transcript rolls up out of it", () => {
    const frames = framesOf("transcript");
    let now = part(before("transcript"), "job");
    let wentIn = -1;
    let rose = -1;
    for (const [at, frame] of frames.entries()) {
      const next = { ...now, ...frame.pose.job };
      if (wentIn < 0 && next.o === 0) {
        // Out of sight, in the slot.
        expect(born.y + next.dy).toBe(DESK.takes.y);
        wentIn = at;
      }
      if (wentIn >= 0 && next.o === 1 && now.dy - next.dy >= 120) rose = at;
      now = next;
    }
    expect(wentIn).toBeGreaterThanOrEqual(0);
    expect(rose).toBeGreaterThan(wentIn);
    expect(part(pose("transcript"), "transcript").o).toBe(1);
    expect(part(pose("transcript"), "cassette").o).toBe(0);
    expect(world(pose("transcript"))).toEqual(at("agent", DESK.holds));
    expect(part(pose("transcript"), "missing").o).toBe(0);
  });

  test("3. down the checklist: each item gets its tick or dash in turn, and its line on the transcript lights as it does", () => {
    const frames = framesOf("checklist");
    const items = DESK.checklist;
    let last = -1;
    for (const item of items) {
      const lit = frames.findIndex(
        (one) =>
          Object.hasOwn(one.pose, item.line) && one.pose[item.line].o === 1,
      );
      const marked = frames.findIndex(
        (one) =>
          Object.hasOwn(one.pose, item.mark) && one.pose[item.mark].o === 1,
      );
      expect(lit, item.line).toBeGreaterThan(last);
      expect(marked, item.mark).toBeGreaterThanOrEqual(lit);
      last = marked;
      expect(part(before("checklist"), item.mark).o, item.mark).toBe(0);
      expect(part(pose("checklist"), item.mark).o, item.mark).toBe(1);
      expect(part(pose("checklist"), item.line).o, item.line).toBe(0);
    }
    // The robot reads: its eyes move, and its arm points.
    expect(frames.some((one) => Object.hasOwn(one.pose, "pupils"))).toBe(true);
    expect(frames.some((one) => Object.hasOwn(one.pose, "arm"))).toBe(true);
  });

  test("4. a card builds beside the robot: three lines, then two note chips", () => {
    const frames = framesOf("notes");
    const when = (name: string) =>
      frames.findIndex(
        (one) =>
          Object.hasOwn(one.pose, name) &&
          (one.pose[name].sx === 1 || one.pose[name].o === 1),
      );
    const order = ["cline1", "cline2", "cline3", "note1", "note2"].map(when);
    expect(order.every((one) => one >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(new Set(order).size).toBe(order.length);
    for (const name of ["cline1", "cline2", "cline3"]) {
      expect(part(before("notes"), name).sx, name).toBe(0);
      expect(part(pose("notes"), name).sx, name).toBe(1);
    }
    for (const name of ["note1", "note2"]) {
      expect(part(before("notes"), name).o, name).toBe(0);
      expect(part(pose("notes"), name).o, name).toBe(1);
    }
    expect(part(pose("notes"), "card").o).toBe(1);
    expect(part(pose("notes"), "transcript").o).toBe(0);
    expect(part(pose("notes"), "unsure").o).toBe(0);
    expect(world(pose("notes"))).toEqual(at("agent", DESK.points.out));
  });

  test("5. the card crosses to the team board and pins itself there, and a bell rings on the manager's phone", () => {
    expect(world(pose("file"))).toEqual(at("board", BOARD.points.in));
    expect(part(before("file"), "pin").o).toBe(0);
    expect(part(pose("file"), "pin").o).toBe(1);
    const rung = framesOf("file").filter(
      (one) =>
        Object.hasOwn(one.pose, "board-bell") &&
        (one.pose["board-bell"].r ?? 0) !== 0,
    );
    expect(rung.length).toBeGreaterThanOrEqual(3);
    expect(part(pose("file"), "board-bell").r).toBe(0);
    expect(part(pose("file"), "phone-screen").o).toBe(1);
    expect(part(pose("file"), "card").o).toBe(1);
  });
});

describe("the motion", () => {
  test("the job travels on an arc: every crossing is two halves, and the middle is above both ends", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", "kept", "listen-hand"]) {
        let now = { ...part(beat.start, name), ...beat.pose?.[name] };
        const frames = beat.frames;
        for (let at = 0; at < frames.length; at += 1) {
          const frame = frames.at(at);
          if (frame === undefined) continue;
          const next = { ...now, ...frame.pose[name] };
          if (Math.abs(next.dx - now.dx) >= 40 && now.o > 0 && next.o > 0) {
            // The first half of a crossing: the next frame lands it.
            const after = frames.at(at + 1);
            const end = { ...next, ...after?.pose[name] };
            expect(Math.sign(end.dx - next.dx), beat.name).toBe(
              Math.sign(next.dx - now.dx),
            );
            expect(next.dy, `${beat.name}: ${name}`).toBeLessThan(
              Math.min(now.dy, end.dy),
            );
            now = end;
            at += 1;
            continue;
          }
          now = next;
        }
      }
    }
  });

  test("nothing appears from nowhere: the job is out of sight before it jumps", () => {
    for (const beat of everyBeat()) {
      let now = { ...part(beat.start, "job"), ...beat.pose?.job };
      for (const frame of beat.frames) {
        const next = { ...now, ...frame.pose.job };
        const jump = Math.hypot(next.dx - now.dx, next.dy - now.dy);
        if (jump > 60 && (frame.duration ?? 600) < 200) {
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
      if (part(beat.end, "job").o === 0) continue;
      const job = world(beat.end);
      expect(job.x, beat.name).toBeGreaterThan(box.left);
      expect(job.x, beat.name).toBeLessThan(box.right);
      expect(job.y, beat.name).toBeGreaterThan(box.top);
    }
  });

  test("the working station reacts in each beat", () => {
    const touches = (id: string, names: string[]) =>
      framesOf(id).some((one) =>
        names.some((name) => Object.hasOwn(one.pose, name)),
      );
    expect(touches("ends", ["eject", "rec-light"])).toBe(true);
    expect(touches("transcript", ["slot-light"])).toBe(true);
    expect(touches("checklist", ["arm", "pupils"])).toBe(true);
    expect(touches("notes", ["pupils"])).toBe(true);
    expect(touches("file", ["board-glow", "pin", "board-bell"])).toBe(true);
  });
});

describe("the light", () => {
  test("the call desk stays lit as its cassette goes into the agent's slot", () => {
    expect(scene.steps.map((step) => [step.id, step.also ?? []])).toEqual([
      ["ends", []],
      ["transcript", ["call"]],
      ["checklist", []],
      ["notes", []],
      ["file", []],
    ]);
  });

  test("in Break it, each beat lights its own station", () => {
    expect(
      troubleOf(scene, "bad-audio").beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["agent", ["call"]],
      ["agent", []],
      ["agent", []],
    ]);
  });
});

describe("Break it: bad audio", () => {
  test("is the one trouble, a button that plays from the transcript and stops", () => {
    expect(
      (scene.troubles ?? []).map((one) => [
        one.id,
        one.label,
        one.from,
        one.goOn,
      ]),
    ).toEqual([["bad-audio", "Bad audio", "transcript", undefined]]);
  });

  test("says what happens, beat by beat, and ends on the storyboard's line", () => {
    expect(
      troubleOf(scene, "bad-audio").beats.map((beat) => beat.caption),
    ).toEqual([
      "The audio is bad, so the transcript has gaps.",
      "It marks the card low confidence.",
      "When it can't hear, it says so, and a person listens.",
    ]);
  });

  test("prints on the tape, adding lines and never changing one", () => {
    expect(
      troubleOf(scene, "bad-audio").beats.flatMap((beat) => beat.tape ?? []),
    ).toEqual([
      "Audio has gaps.",
      "Marked low confidence.",
      "Sent to a person to listen.",
    ]);
  });

  test("the transcript comes out with gaps in it", () => {
    const first = poseInTrouble(scene, "bad-audio", 0);
    expect(part(first, "transcript").o).toBe(1);
    expect(part(first, "missing").o).toBe(1);
    expect(world(first)).toEqual(at("agent", DESK.holds));
  });

  test('the card says "Low confidence", because the transcript had gaps', () => {
    const second = poseInTrouble(scene, "bad-audio", 1);
    expect(part(second, "card").o).toBe(1);
    expect(part(second, "unsure").o).toBe(1);
    expect(script.words.unsure).toBe("Low confidence");
  });

  test("a hand picks up the cassette, and the run stops there", () => {
    const end = poseInTrouble(scene, "bad-audio", 2);
    const hand = DESK.hand;
    expect(part(end, hand.item).o).toBe(1);
    expect(part(end, hand.part).o).toBe(1);
    // The two lift together, up and out of the slot.
    expect(part(end, hand.item).dy).toBe(hand.lift.dy);
    expect(part(end, hand.part).dy).toBe(hand.lift.dy);
    expect(hand.lift.dy).toBeLessThan(-60);
    // The card stays where it was written, marked.
    expect(part(end, "unsure").o).toBe(1);
  });

  test("each of its beats moves for 2.4 to 3.6 seconds", () => {
    for (const beat of troubleOf(scene, "bad-audio").beats) {
      const time = durationOf(beat.frames ?? []);
      expect(time, beat.caption).toBeLessThanOrEqual(3600);
      expect(time, beat.caption).toBeGreaterThanOrEqual(2400);
    }
  });
});
