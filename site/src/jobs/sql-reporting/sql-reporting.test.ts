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

// SQL reporting, as a script: the storyboard in direction/02, section
// "08. SQL reporting". A suggested scene. He has not described this job
// yet. Someone asks a question in a speech bubble. The bubble folds into
// a query card. The card goes into the database, a cabinet of flat
// drawers, two drawers light, and a table of rows comes out. The rows
// stand up into three bars on an easel, named A, B, and C, with no
// numbers. A page turns on the calendar, the chart shrinks into an
// envelope, and the envelope flies off. This job has no AI in it, so it
// has no robot. "Break it" has a slow query, fixed with an index.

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
/** Where the job is drawn: at the person's way in, their mouth. */
const BORN = {
  x: placeOf("person").x + OBJECTS.asker.points.in.x,
  y: OBJECTS.asker.points.in.y,
};
const worldX = (poses: Record<string, Pose>, name = "job") =>
  BORN.x + part(poses, name).dx;
const worldY = (poses: Record<string, Pose>, name = "job") =>
  BORN.y + part(poses, name).dy;
const DATABASE = OBJECTS.database;
const EASEL = OBJECTS.easel;
const ROWS = KINDS.report.rows;
const BARS = EASEL.plots;
/** The parts that travel: the job, the table's rows, the hand, and its tab. */
const TRAVELLERS = [
  "job",
  ...ROWS.map((one) => one.part),
  DATABASE.adds.hand,
  DATABASE.adds.part,
];
/** Every beat of the run and of each trouble: its frames, and the poses before it. */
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
      const written = script.troubles.find((one) => one.id === trouble.id);
      return {
        name: `${trouble.id} ${String(at + 1)}`,
        station: written?.beats.at(at)?.at ?? "",
        start,
        pose: beat.pose,
        frames: beat.frames ?? [],
        end: poseInTrouble(scene, trouble.id, at),
      };
    }),
  ),
];
const captions = () => [
  ...script.beats.map((beat) => beat.caption),
  ...script.troubles.flatMap((trouble) =>
    trouble.beats.map((beat) => beat.caption),
  ),
];
/** Each value a part takes through a run of frames, from where it starts. */
const track = (start: Pose, frames: Frame[], name: string): Pose[] => {
  let now = start;
  return frames.map((frame) => {
    now = { ...now, ...frame.pose[name] };
    return now;
  });
};

const NEW_OBJECTS = {
  asker: "Asker",
  database: "Database",
  easel: "Easel",
  calendar: "Calendar",
} as const;

describe("the job", () => {
  test("uses the id the site already has for it, and its title stays as the site has it", () => {
    expect(JOB_ID).toBe("sql-reporting");
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.title).toBe("SQL reporting");
    expect(job.id).toBe(JOB_ID);
    expect(job.script).toBe(script);
    // The build finds it in its own folder.
    expect(FOLDERS).toContain(job);
  });

  test("its switch is on, and it is in its own folder, not in src/switches.ts", () => {
    expect(job.on).toBe(true);
    expect(Object.hasOwn(SWITCHES, "sqlReportingScene")).toBe(false);
  });

  test("compiles to the scene it was before it moved into its own folder, value for value", () => {
    // Frozen from the scene-sql branch at c81cc41, before the job folders.
    const before = JSON.parse(
      readFileSync(join(import.meta.dirname, "scene.before.json"), "utf8"),
    ) as unknown;
    expect(JSON.parse(JSON.stringify(scene)) as unknown).toEqual(before);
  });

  test("its folder holds the objects, the job kind, and the verbs only it uses", () => {
    expect(Object.keys(job.objects ?? {}).sort()).toEqual(
      ["asker", "calendar", "database", "easel"].sort(),
    );
    for (const name of Object.keys(job.objects ?? {})) {
      expect(Object.keys(SHARED), name).not.toContain(name);
    }
    expect(Object.keys(job.kinds ?? {})).toEqual(["report"]);
    expect(script.job).toBe("report");
    // Fold, answer, and add are its own verbs. It changes three shared
    // verbs for its own objects: fill at the easel's bars, send off from
    // the easel, and wait at the database whose lights crawl.
    expect(Object.keys(job.verbs ?? {}).sort()).toEqual(
      ["add", "answer", "fill", "fold", "send", "wait"].sort(),
    );
    for (const verb of ["fold", "answer", "add"]) {
      expect(VERBS, verb).not.toContain(verb);
    }
  });

  test("its link preview picture stops at the chart, step 4", () => {
    expect(job.preview).toBe("chart");
    expect(pictureFor(JOB_ID)).toMatchObject({
      path: "/link-preview/sql-reporting.png",
      from: "/job/sql-reporting",
      step: { number: 4, caption: "The table becomes a chart." },
    });
  });

  test("its still is the one in its folder", () => {
    expect(stillOf(JOB_ID)).toMatch(/sql-reporting\/still\.webp$/);
  });

  test("says it is a scripted demo with sample data, and how it ends", () => {
    expect(script.notice).toBe(
      "Scripted demo with sample data. Not a real database.",
    );
    expect(script.end).toBe("Done. This is a demo, so no report was sent.");
  });

  test("names nothing real, such as a vendor or a store, and has no number anywhere", () => {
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
    // A name would need a capital letter. Each capital starts a sentence,
    // or is a word of SQL, or is the name of a channel: A, B, or C.
    for (const one of words) {
      const plain = one.replaceAll(/\b(SQL|SELECT|SUM|FROM|GROUP BY)\b/g, "");
      if (/^[ABC]$/.test(one)) continue;
      expect(plain, one).not.toMatch(/(?<!^|[.:] )[A-Z]/);
      expect(one, one).not.toMatch(/[0-9]/);
    }
  });

  test("asks the storyboard's question, and the query card has three short lines of SQL", () => {
    expect(script.words.question).toBe(
      "Which channel sold the most last month?",
    );
    const lines = [script.words.sql1, script.words.sql2, script.words.sql3];
    expect(lines[0]).toMatch(/^SELECT /);
    expect(lines[1]).toMatch(/^FROM /);
    expect(lines[2]).toMatch(/^GROUP BY /);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(26);
  });

  test("the channels are A, B, and C", () => {
    expect([
      script.words.channel1,
      script.words.channel2,
      script.words.channel3,
    ]).toEqual(["A", "B", "C"]);
  });

  test("has no AI in it, so no robot is on stage", () => {
    for (const one of script.cast) {
      expect(one.object, one.id).not.toMatch(/robot/);
    }
    for (const name of ["pupils", "eyes-shut"]) {
      expect(Object.hasOwn(scene.parts, name), name).toBe(false);
    }
  });

  test("each caption is one short sentence, and no two say the same thing", () => {
    for (const line of captions()) {
      expect(line, line).toMatch(/^[A-Z][^.!?]*\.$/);
    }
    const all = captions();
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("the cast", () => {
  test("stands left to right: the person who asks, the database, the easel, and the calendar", () => {
    expect(script.cast.map((one) => [one.id, one.object, one.label])).toEqual([
      ["person", "asker", "A person"],
      ["database", "database", "The database"],
      ["easel", "easel", "The chart"],
      ["calendar", "calendar", "The schedule"],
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
      expect(object.shot, id).toBeDefined();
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

  test("the job is a report, with its own drawing and its forms", () => {
    expect(script.job).toBe("report");
    expect(KINDS.report.forms).toEqual([
      "question",
      "query",
      "table",
      "chart",
      "envelope",
    ]);
    expect(KINDS.report.line.length).toBeGreaterThan(20);
    expect(existsSync(join(import.meta.dirname, "ReportJob.astro"))).toBe(true);
  });

  test("the table has three rows, and the easel three bars, one for each", () => {
    expect(ROWS.map((one) => one.part)).toEqual([
      "rowbar1",
      "rowbar2",
      "rowbar3",
    ]);
    expect(BARS.map((one) => one.part)).toEqual(["bar1", "bar2", "bar3"]);
    // The bars stand left to right.
    const xs = BARS.map((one) => one.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  test("at the start, the question is out of sight, the easel is empty, and no drawer has a tab", () => {
    const start = poseAt(scene, -1);
    expect(part(start, "job").o).toBe(0);
    for (const one of BARS) expect(part(start, one.part).o, one.part).toBe(0);
    expect(part(start, "index-tab").o).toBe(0);
    expect(part(start, "db-hand").o).toBe(0);
    expect(part(start, "db-red").o).toBe(0);
    expect(part(start, "cal-page").o).toBe(1);
  });
});

describe("the main run", () => {
  test("has the five beats of the storyboard, with its captions", () => {
    expect(script.beats.map((beat) => [beat.id, beat.caption])).toEqual([
      ["ask", "Someone asks a question."],
      ["query", "The question becomes a query."],
      ["answer", "The database answers."],
      ["chart", "The table becomes a chart."],
      ["report", "The report goes out on a schedule."],
    ]);
    expect(ids).toEqual(script.beats.map((beat) => beat.id));
  });

  test("each beat happens at its station", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "person",
      "person",
      "database",
      "easel",
      "calendar",
    ]);
  });

  test("prints one short line on the tape at each beat, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Question asked."],
      ["Query written."],
      ["Query run. Rows back."],
      ["Chart drawn."],
      ["Report sent on schedule."],
    ]);
  });

  test("each beat moves for about 2.4 to 3.5 seconds", () => {
    for (const step of scene.steps) {
      const time = durationOf(step.frames ?? []);
      expect(time, step.id).toBeGreaterThanOrEqual(2400);
      expect(time, step.id).toBeLessThanOrEqual(3500);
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

  test("1. the person raises a hand, and the question comes out as a bubble over them", () => {
    const arm = track(
      part(before("ask"), "asker-arm"),
      framesOf("ask"),
      "asker-arm",
    );
    expect(Math.min(...arm.map((one) => one.r))).toBeLessThan(-30);
    // The hand is down again by the end.
    expect(part(pose("ask"), "asker-arm").r).toBe(0);
    expect(part(pose("ask"), "job").o).toBe(1);
    expect(part(pose("ask"), "question").o).toBe(1);
    const person = placeOf("person");
    expect(worldX(pose("ask"))).toBe(person.x + OBJECTS.asker.points.out.x);
    expect(worldY(pose("ask"))).toBe(OBJECTS.asker.points.out.y);
  });

  test("2. the bubble folds where it is, opens as the query card, and its three lines show in turn", () => {
    const frames = framesOf("query");
    const job = track(part(before("query"), "job"), frames, "job");
    // It folds flat, then opens again.
    const flat = job.findIndex((one) => one.sx < 0.2);
    expect(flat).toBeGreaterThanOrEqual(0);
    expect(job.slice(flat).some((one) => one.sx === 1)).toBe(true);
    // It stays where it is.
    for (const one of job) {
      expect(BORN.x + one.dx).toBe(worldX(before("query")));
    }
    expect(part(pose("query"), "question").o).toBe(0);
    expect(part(pose("query"), "query").o).toBe(1);
    // Each line of SQL shows on its own frame, one after the other.
    const shown = ["sql1", "sql2", "sql3"].map((name) =>
      frames.findIndex(
        (one) => Object.hasOwn(one.pose, name) && one.pose[name].o === 1,
      ),
    );
    expect(shown.every((at) => at >= 0)).toBe(true);
    expect([...shown].sort((a, b) => a - b)).toEqual(shown);
    expect(new Set(shown).size).toBe(3);
    for (const name of ["sql1", "sql2", "sql3"]) {
      expect(part(before("query"), name).o, name).toBe(0);
      expect(part(pose("query"), name).o, name).toBe(1);
    }
  });

  test("3. the card goes into the cabinet and out of sight, two drawers light, and a table of rows comes out", () => {
    const frames = framesOf("answer");
    const database = placeOf("database");
    const job = track(part(before("answer"), "job"), frames, "job");
    expect(
      job.some(
        (one) =>
          one.o === 0 &&
          BORN.x + one.dx === database.x + DATABASE.takes.x &&
          BORN.y + one.dy === DATABASE.takes.y,
      ),
    ).toBe(true);
    for (const glow of ["db-glow1", "db-glow2"]) {
      expect(
        frames.some(
          (one) => Object.hasOwn(one.pose, glow) && one.pose[glow].o === 1,
        ),
        glow,
      ).toBe(true);
    }
    expect(part(pose("answer"), "query").o).toBe(0);
    expect(part(pose("answer"), "table").o).toBe(1);
    expect(part(pose("answer"), "job").o).toBe(1);
    expect(worldX(pose("answer"))).toBe(database.x + DATABASE.points.out.x);
    expect(worldY(pose("answer"))).toBe(DATABASE.points.out.y);
    // The drawers are dark again once the table is out.
    expect(part(pose("answer"), "db-glow1").o).toBe(0);
  });

  test("4. each row stands up into its bar on the easel, the bars show, and the table goes", () => {
    const frames = framesOf("chart");
    const easel = placeOf("easel");
    const start = before("chart");
    const tableAt = { x: worldX(start), y: worldY(start) };
    for (const [at, row] of ROWS.entries()) {
      const bar = BARS[at];
      const moves = track(part(start, row.part), frames, row.part);
      // At some frame the row stands upright where its bar is drawn.
      const stood = moves.some(
        (one) =>
          one.r === -90 &&
          tableAt.x + row.x + one.dx === easel.x + bar.x &&
          tableAt.y + row.y + one.dy === bar.y,
      );
      expect(stood, row.part).toBe(true);
      expect(part(pose("chart"), bar.part).o, bar.part).toBe(1);
    }
    expect(part(pose("chart"), "job").o).toBe(0);
  });

  test("5. a page turns on the calendar, the chart shrinks into the envelope, and the envelope flies off", () => {
    const frames = framesOf("report");
    const easel = placeOf("easel");
    const calendar = placeOf("calendar");
    expect(part(before("report"), "cal-page").o).toBe(1);
    expect(part(pose("report"), "cal-page").o).toBe(0);
    expect(part(pose("report"), "cal-mark").o).toBe(1);
    // The page turns before the chart leaves the easel.
    const turned = frames.findIndex(
      (one) =>
        Object.hasOwn(one.pose, "cal-page") && one.pose["cal-page"].o === 0,
    );
    const lifted = frames.findIndex(
      (one) => Object.hasOwn(one.pose, "chart") && one.pose.chart.o === 1,
    );
    expect(turned).toBeGreaterThanOrEqual(0);
    expect(lifted).toBeGreaterThan(turned);
    // The chart leaves the easel, so its bars go with it.
    for (const one of BARS) {
      expect(part(pose("report"), one.part).o, one.part).toBe(0);
    }
    const job = track(part(before("report"), "job"), frames, "job");
    const chart = track(part(before("report"), "chart"), frames, "chart");
    const envelope = track(
      part(before("report"), "envelope"),
      frames,
      "envelope",
    );
    // The chart shows on the easel, then shrinks small while still a chart.
    const onEasel = job.findIndex(
      (one, at) =>
        one.o === 1 &&
        chart[at]?.o === 1 &&
        BORN.x + one.dx === easel.x + EASEL.points.out.x,
    );
    expect(onEasel).toBeGreaterThanOrEqual(0);
    const small = job.findIndex(
      (one, at) => at > onEasel && one.s <= 0.35 && chart[at]?.o === 1,
    );
    expect(small).toBeGreaterThan(onEasel);
    // Then it is the envelope, and it flies off past the calendar.
    const flying = job.filter((_, at) => at > small && envelope[at]?.o === 1);
    expect(flying.length).toBeGreaterThan(0);
    const furthest = Math.max(...flying.map((one) => BORN.x + one.dx));
    expect(furthest).toBeGreaterThan(calendar.left + calendar.width);
    expect(part(pose("report"), "job").o).toBe(0);
  });
});

describe("the motion", () => {
  test("the parts that travel go on an arc: whenever one crosses, it lifts above both ends", () => {
    for (const beat of everyBeat()) {
      for (const name of TRAVELLERS) {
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

  test("nothing appears from nowhere: a part jumps far only while out of sight", () => {
    for (const beat of everyBeat()) {
      for (const name of TRAVELLERS) {
        let now = part(beat.start, name);
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          const jump = Math.hypot(next.dx - now.dx, next.dy - now.dy);
          if (jump > 60 && (frame.duration ?? 600) < 200) {
            expect(Math.max(now.o, next.o), `${beat.name}: ${name}`).toBe(0);
          }
          now = next;
        }
      }
    }
  });

  test("every move takes 0.9 seconds at most", () => {
    for (const beat of everyBeat()) {
      for (const frame of beat.frames) {
        expect(frame.duration ?? 600, beat.name).toBeLessThanOrEqual(900);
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
      // The job, if it shows, is in the shot.
      if (part(beat.end, "job").o === 0) continue;
      const x = worldX(beat.end);
      expect(x, beat.name).toBeGreaterThan(box.left);
      expect(x, beat.name).toBeLessThan(box.right);
    }
  });

  test("the working station reacts in each beat: the person's arm and eyes, the cabinet's slot and drawers, the easel, the calendar's page", () => {
    const touches = (id: string, names: string[]) =>
      framesOf(id).some((one) =>
        names.some((name) => Object.hasOwn(one.pose, name)),
      );
    expect(touches("ask", ["asker-arm"])).toBe(true);
    expect(touches("query", ["asker-eyes"])).toBe(true);
    expect(touches("answer", ["db-slot-glow"])).toBe(true);
    expect(touches("answer", ["db-light1", "db-light2"])).toBe(true);
    expect(touches("chart", ["easel-board", "easel-lamp"])).toBe(true);
    expect(touches("report", ["cal-page"])).toBe(true);
  });

  test("at rest, the scene has no number on it: the chart shows bars and letters only", () => {
    for (const value of Object.values(script.words)) {
      expect(value).not.toMatch(/[0-9]/);
    }
  });
});

describe("the light", () => {
  test("a beat that works two stations lights both: the database as its rows leave, the easel as its chart leaves", () => {
    expect(scene.steps.map((step) => [step.id, step.also ?? []])).toEqual([
      ["ask", []],
      ["query", []],
      ["answer", []],
      ["chart", ["database"]],
      ["report", ["easel"]],
    ]);
  });

  test("in Break it, each beat lights its own station", () => {
    expect(
      troubleOf(scene, "slow-query").beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["database", []],
      ["database", []],
      ["database", []],
    ]);
  });
});

describe("Break it: a slow query", () => {
  const trouble = () => troubleOf(scene, "slow-query");
  const beatFrames = (at: number) => trouble().beats.at(at)?.frames ?? [];

  test("is the one trouble, a button that plays from the database's beat and stops", () => {
    expect(
      (scene.troubles ?? []).map((one) => [
        one.id,
        one.label,
        one.from,
        one.goOn,
      ]),
    ).toEqual([["slow-query", "A slow query", "answer", undefined]]);
  });

  test("says what happens, beat by beat, and ends on the storyboard's line", () => {
    expect(trouble().beats.map((beat) => beat.caption)).toEqual([
      "The query runs slow.",
      "A tab is added to one drawer.",
      "A slow report gets an index, and not a bigger server.",
    ]);
  });

  test("prints on the tape, adding lines and never changing one", () => {
    expect(trouble().beats.flatMap((beat) => beat.tape ?? [])).toEqual([
      "Query slow.",
      "Index added.",
      "Query run again. Rows back at once.",
    ]);
  });

  test("the card goes in, a red light comes on, and the lights crawl: each step of them is slower than the drawers' quick blink", () => {
    const first = poseInTrouble(scene, "slow-query", 0);
    expect(part(first, "job").o).toBe(0);
    expect(part(first, "db-red").o).toBe(1);
    expect(part(first, "table").o).toBe(0);
    const crawl = beatFrames(0).filter((one) =>
      Object.keys(one.pose).some((name) => name.startsWith("db-light")),
    );
    const quick = framesOf("answer").filter((one) =>
      Object.keys(one.pose).some((name) => name.startsWith("db-light")),
    );
    expect(crawl.length).toBeGreaterThanOrEqual(3);
    const slowest = Math.max(...quick.map((one) => one.duration ?? 600));
    for (const one of crawl) {
      expect(one.duration ?? 600).toBeGreaterThan(slowest);
    }
  });

  test("a hand brings a tab, the index, and puts it on one drawer, and the red light goes out", () => {
    const second = poseInTrouble(scene, "slow-query", 1);
    expect(part(second, "index-tab").o).toBe(1);
    expect(part(second, "index-tab").dx).toBe(0);
    expect(part(second, "index-tab").dy).toBe(0);
    expect(part(second, "db-red").o).toBe(0);
    // The hand comes in, and goes again.
    const hand = track(
      part(poseInTrouble(scene, "slow-query", 0), "db-hand"),
      beatFrames(1),
      "db-hand",
    );
    expect(hand.some((one) => one.o === 1 && one.dx === 0)).toBe(true);
    expect(part(second, "db-hand").o).toBe(0);
    expect(script.words.index).toBe("index");
  });

  test("the table comes out at once: the card is already in, so nothing goes in again, and it is quicker than the slow beat", () => {
    const third = poseInTrouble(scene, "slow-query", 2);
    const database = placeOf("database");
    expect(part(third, "table").o).toBe(1);
    expect(part(third, "job").o).toBe(1);
    expect(worldX(third)).toBe(database.x + DATABASE.points.out.x);
    const job = track(
      part(poseInTrouble(scene, "slow-query", 1), "job"),
      beatFrames(2),
      "job",
    );
    // It never shows as the card again.
    const card = track(
      part(poseInTrouble(scene, "slow-query", 1), "query"),
      beatFrames(2),
      "query",
    );
    expect(job.some((one, at) => one.o === 1 && card[at]?.o === 1)).toBe(false);
    expect(durationOf(beatFrames(2))).toBeLessThan(durationOf(beatFrames(0)));
  });

  test("each of its beats moves for 2 to 3.5 seconds", () => {
    for (const beat of trouble().beats) {
      const time = durationOf(beat.frames ?? []);
      expect(time, beat.caption).toBeLessThanOrEqual(3500);
      expect(time, beat.caption).toBeGreaterThanOrEqual(2000);
    }
  });
});
