// RMA photo review's own verbs. Arrive, inspect, consult, and notify are
// verbs only it uses. It also changes one shared verb for its own
// objects, and hands every other beat back to the shared verb, which
// ctx.base plays:
//
// - send, at a station with exits: the photos drop down a chute.
//
// Each was in src/kit/script.ts before the job had its own folder. They
// are the same code, on ctx, so the scene is the same value for value.
// They read its objects' own fields, spread, tool, holds, ticks, and
// exits, and its job's items, the three photos.

import type {
  JobVerb,
  Now,
  Place,
  ScriptBeat,
  VerbContext,
} from "../../kit/script";
import type { Change, Frame, Pose } from "../../lib/stage";
import { CARDS, PHOTO_PARTS, type RmaObject } from "./objects";

/** A beat of this job's script, with the fields only its verbs read. */
export interface RmaBeat extends ScriptBeat {
  /**
   * For arrive and inspect: the item, from 1, that is no good, such as a
   * blurry photo. For consult: the line, from 1, that does not fit.
   */
  missing?: number;
  /** For inspect: the item, from 1, with a mark the agent rings. */
  find?: number;
  /** For notify: what goes back. A form of the job, or a part of its own. */
  back?: string;
}

/** The job's items: the photos in a stack. */
const ITEMS: readonly string[] = CARDS;

/** A station's kit object, with the fields this job's objects add. */
const rmaKit = (ctx: VerbContext, place: Place): RmaObject => ctx.kitOf(place);

/** Where an item sits in the stack. */
const stackOf = (name: string): Change => ({
  dx: 0,
  dy: 0,
  r: 0,
  ...(Object.hasOwn(PHOTO_PARTS, name) ? PHOTO_PARTS[name] : {}),
});
/** The station the job is at now, by where it is along the floor. */
const placeAt = (now: Now, ctx: VerbContext): Place => {
  const x = ctx.born.x + ctx.jobOf(now).dx;
  return (
    ctx.places.find((one) => x >= one.left && x < one.left + one.width) ??
    ctx.first
  );
};
/** The changes that put the parts some changes touch back to rest. */
const backFrom = (
  place: Place,
  changes: Record<string, Change>,
  ctx: VerbContext,
): Record<string, Change> => {
  const kit = ctx.kitOf(place);
  return Object.fromEntries(
    Object.entries(changes).map(([name, change]) => {
      const rest: Change = Object.hasOwn(kit.parts, name)
        ? kit.parts[name]
        : {};
      return [
        name,
        Object.fromEntries(
          Object.keys(change).map((key) => {
            const k = key as keyof Pose;
            return [k, rest[k] ?? ctx.REST[k]];
          }),
        ),
      ];
    }),
  );
};
/**
 * The items move together from one layout to another: they lift a
 * little, cross, and drop, over two frames.
 */
const shuffle = (
  ctx: VerbContext,
  now: Now,
  target: (name: string, at: number) => Change,
  duration: number,
  more: Record<string, Change> = {},
): Frame[] => {
  const mid = Object.fromEntries(
    ITEMS.map((name, at) => {
      const from = Object.hasOwn(now.poses, name) ? now.poses[name] : ctx.REST;
      const end = { ...stackOf(name), ...target(name, at) };
      return [
        name,
        {
          dx: (from.dx + (end.dx ?? 0)) / 2,
          dy: Math.min(from.dy, end.dy ?? 0) - 18,
        },
      ];
    }),
  );
  const end = Object.fromEntries(
    ITEMS.map((name, at) => [name, { ...stackOf(name), ...target(name, at) }]),
  );
  return [
    { pose: mid, duration: duration / 2, ease: "out" },
    { pose: { ...more, ...end }, duration: duration / 2, ease: "in" },
  ];
};
/** Each item where a station lays it out. */
const laid = (ctx: VerbContext, place: Place) => (_: string, at: number) =>
  rmaKit(ctx, place).spread?.[at] ?? {};

/**
 * arrive: a station sends the job, such as a customer's phone that
 * flashes as it takes photos. The job rises out of it, crosses on an
 * arc, and this station receives it and lays its items out.
 */
const arrive = (beat: RmaBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from ?? ctx.first.id);
  const kit = ctx.kitOf(at);
  const sender = ctx.kitOf(from);
  const outOf = ctx.point(from, "out");
  const landing = ctx.point(at, "in");
  const form = beat.form ?? ctx.forms.at(0) ?? "";
  return [
    ctx.f({ camera: ctx.shotAt(from), ...sender.states.working }, 500, "inOut"),
    ...(sender.motion?.working ?? []),
    ctx.f(
      {
        ...ctx.restFrom(from, "working"),
        ...sender.states.sending,
        job: { ...outOf, o: 1, s: 1 },
        [ctx.formOf(now)]: { o: 0 },
        [form]: { o: 1 },
      },
      300,
      "out",
    ),
    // The camera follows it down, so it stays in the shot all the way.
    ...ctx.travel(now, "job", outOf, landing, 30, 900, {
      with: {
        ...ctx.restFrom(from, "sending"),
        ...kit.states.receiving,
        camera: ctx.shotAt(at),
      },
    }),
    // The reaction: the items fan out where they land.
    ...shuffle(ctx, now, laid(ctx, at), 300),
    ctx.f({ ...ctx.restFrom(at, "receiving"), ...kit.looks?.down }, 300),
  ];
};

/**
 * inspect: the agent lifts the tool it holds and passes it over each
 * item of the job, in turn. On the item with a find, it rings the mark.
 * On an item that is no good, it stops, holds that item up, and shakes
 * its head.
 */
const inspect = (beat: RmaBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = rmaKit(ctx, at);
  const tool = kit.tool;
  if (tool === undefined) throw new Error(`${at.id} holds no tool.`);
  const job = ctx.jobOf(now);
  const lifted = kit.states.working[tool.part] ?? {};
  /** The tool's move to be over an item: over its photo, a little high. */
  const over = (name: string) => {
    const item = Object.hasOwn(now.poses, name) ? now.poses[name] : ctx.REST;
    return {
      dx: ctx.born.x + job.dx + item.dx - (at.x + tool.x),
      dy: ctx.born.y + job.dy + item.dy - 8 - tool.y,
    };
  };
  const count = beat.missing ?? ITEMS.length;
  const frames: Frame[] = [
    ctx.f({ camera: ctx.shotAt(at), ...kit.states.working }, 300, "out"),
  ];
  let glass = { dx: lifted.dx ?? 0, dy: lifted.dy ?? 0 };
  for (const [index, name] of ITEMS.slice(0, count).entries()) {
    const next = over(name);
    // Its eyes follow the glass, from left to right.
    const eyes = { pupils: { dx: -20 + index * 10, dy: 8 } };
    frames.push(...ctx.arc(tool.part, glass, next, 30, 400, eyes));
    glass = next;
    if (beat.find === index + 1) {
      frames.push(
        ctx.f({ [`${name}-ring`]: { d: 1 } }, 450, "out"),
        ctx.f({ [name]: { s: 1.08 } }, 150, "out"),
        ctx.f({ [name]: { s: 1 } }, 150, "in"),
      );
    } else if (beat.missing !== index + 1) {
      frames.push(ctx.f({ pupils: { dx: -16 + index * 10, dy: 6 } }, 150));
    }
  }
  if (beat.missing !== undefined) {
    // That one is no good. It holds it up, and shakes its head.
    const name = ITEMS[beat.missing - 1] ?? "";
    const item = Object.hasOwn(now.poses, name) ? now.poses[name] : ctx.REST;
    const holds = kit.holds ?? kit.points.out;
    const up = {
      dx: at.x + holds.x - (ctx.born.x + job.dx),
      dy: holds.y - (ctx.born.y + job.dy),
    };
    frames.push(
      ...ctx.arc(name, item, up, 50, 500, {
        ...ctx.restFrom(at, "working"),
        [tool.part]: { dx: 0, dy: 0, s: 1 },
      }),
      ctx.f({ [name]: { r: 0, s: 1.15 } }, 150, "out"),
      ctx.f(kit.states.failed, 250, "out"),
      ...(kit.motion?.failed ?? []),
      ctx.f(ctx.restFrom(at, "failed"), 300),
    );
    return frames;
  }
  frames.push(
    ctx.f(
      {
        ...ctx.restFrom(at, "working"),
        [tool.part]: { dx: 0, dy: 0, s: 1 },
        pupils: { dx: 0, dy: 0 },
      },
      450,
      "inOut",
    ),
  );
  return frames;
};

/**
 * consult: the agent checks the job against a station's rules. The
 * station opens, and its lines get a tick, one by one. A line that does
 * not fit gets a question mark. The agent turns to read them.
 */
const consult = (beat: RmaBeat, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = rmaKit(ctx, at);
  const reader = beat.from === undefined ? undefined : ctx.placeOf(beat.from);
  const look =
    reader === undefined
      ? {}
      : ((reader.x < at.x
          ? ctx.kitOf(reader).looks?.right
          : ctx.kitOf(reader).looks?.left) ?? {});
  return [
    ctx.f(
      { camera: ctx.shotAt(at), ...look, ...kit.states.receiving },
      600,
      "inOut",
    ),
    ctx.f(kit.states.working, 300, "out"),
    ...(kit.ticks ?? []).flatMap((line, index) => {
      const mark = beat.missing === index + 1 ? line.doubt : line.tick;
      return [
        ctx.f({ [mark]: { o: 1, s: 1.3 } }, 200, "out"),
        ctx.f({ [mark]: { s: 1 } }, 150, "in"),
        ctx.hold(200),
      ];
    }),
    ctx.f(
      {
        ...ctx.restFrom(at, "receiving"),
        ...(reader === undefined ? {} : backFrom(reader, look, ctx)),
      },
      300,
    ),
  ];
};

/**
 * send, at a station with exits, such as chutes: the job's items square
 * up into a stack where it lies, it crosses on an arc, and it drops into
 * the exit the beat names. That exit lights. The others dim.
 */
const sendDown = (beat: RmaBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = rmaKit(ctx, at);
  const exit = kit.exits?.[beat.way ?? ""];
  if (exit === undefined)
    throw new Error(`${at.id} has no ${String(beat.way)}.`);
  const lies =
    beat.from === undefined ? placeAt(now, ctx) : ctx.placeOf(beat.from);
  const start = ctx.jobOf(now);
  const mouth = ctx.to(at.x + exit.x, exit.y);
  const above = { dx: mouth.dx, dy: mouth.dy - 50 };
  const others = Object.entries(kit.exits ?? {})
    .filter(([name]) => name !== beat.way)
    .flatMap(([, one]) => one.dims);
  return [
    // The wind-up: the camera finds the job, and its items square up.
    ctx.f(
      { camera: ctx.shotAt(lies), ...ctx.kitOf(lies).states.sending },
      300,
      "inOut",
    ),
    ...shuffle(ctx, now, () => ({}), 300),
    ctx.f({ job: { s: 1.12 } }, 150, "out"),
    ctx.f({ job: { s: 1 } }, 150, "in"),
    ...ctx.travel(now, "job", start, above, 30, ctx.span(start, above), {
      camera: ctx.shotAt(at),
      with: { ...ctx.restFrom(lies, "sending"), ...kit.states.receiving },
    }),
    // It drops in, behind the chute's front, and out of sight.
    ctx.f({ job: { dy: mouth.dy + 90, s: 0.8 } }, 300, "in"),
    ctx.f({ job: { o: 0 } }, 0),
    // The reaction: this exit lights, and the others dim.
    ctx.f(
      {
        [exit.light]: { o: 1, s: 1.2 },
        ...ctx.each(others, () => ({ o: 0.35 })),
      },
      300,
      "out",
    ),
    ctx.f({ [exit.light]: { s: 1 }, ...ctx.restFrom(at, "receiving") }, 300),
  ];
};

/**
 * notify: word goes back to a station, such as the customer's phone.
 * With a form, the sending station writes the job out first, such as a
 * printer feeding out a note. Then what goes back crosses on an arc. If
 * it is one of the job's forms, the job becomes it, and the station
 * takes it in and shows its mark, such as a tick. If not, it goes on its
 * own, the job stays where it is, and it waits above the station to be
 * read.
 */
const notify = (beat: RmaBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const from = ctx.placeOf(beat.from ?? now.station);
  const sender = ctx.kitOf(from);
  const back = beat.back ?? "reply";
  const carried = ctx.forms.includes(back);
  const part = carried ? "job" : back;
  const leaves = ctx.point(from, "out");
  // Words pop up beside the sender, on the side they go, clear of its face.
  const side = at.x < from.x ? -1 : 1;
  const start = carried
    ? leaves
    : { dx: leaves.dx + side * 170, dy: leaves.dy - 20 };
  const landing = ctx.point(at, carried ? "in" : "out");
  const near = Math.abs(ctx.places.indexOf(at) - ctx.places.indexOf(from)) <= 1;
  const frames: Frame[] = [
    ctx.f(
      { camera: ctx.shotAt(from), ...sender.states.receiving },
      400,
      "inOut",
    ),
  ];
  if (beat.form !== undefined) {
    // The station writes the job out in its new form, where its own
    // paper was, so the two change places unseen.
    frames.push(
      ctx.f(sender.states.working, 300, "out"),
      ctx.f(
        {
          ...sender.states.sending,
          job: { ...leaves, o: 1, s: 1 },
          [ctx.formOf(now)]: { o: 0 },
          [beat.form]: { o: 1 },
        },
        0,
      ),
      ctx.f({ ...ctx.restFrom(from, "working"), job: { s: 1.15 } }, 150, "out"),
      ctx.f({ job: { s: 1 } }, 150, "in"),
    );
  } else {
    // The agent turns to it, and puts down what it held.
    const lies = placeAt(now, ctx);
    frames.push(
      ...shuffle(ctx, now, laid(ctx, lies), 300, {
        ...ctx.restFrom(from, "failed"),
        ...sender.states.sending,
      }),
    );
  }
  frames.push(
    carried
      ? ctx.f(
          {
            job: { s: 0.8 },
            [beat.form ?? ctx.formOf(now)]: { o: 0 },
            [back]: { o: 1 },
          },
          300,
          "out",
        )
      : ctx.f({ [part]: { ...start, o: 0, s: 0.3 } }, 0),
    ...(carried ? [] : [ctx.f({ [part]: { o: 1, s: 0.5 } }, 300, "out")]),
    // A short way, the camera follows it down. A long way, it pulls
    // back to show it all as it crosses, and comes in as it lands.
    ...ctx.travel(
      now,
      part,
      start,
      landing,
      carried ? 80 : 30,
      ctx.span(start, landing),
      {
        ...(near ? {} : { camera: ctx.WIDE }),
        with: {
          ...ctx.restFrom(from, "receiving"),
          ...ctx.restFrom(from, "sending"),
          ...kit.states.receiving,
          camera: ctx.shotAt(at),
        },
      },
    ),
    carried
      ? ctx.f(
          {
            job: { o: 0, s: 0.5 },
            ...ctx.each(kit.marks ?? [], () => ({ o: 1, s: 1 })),
          },
          300,
          "out",
        )
      : ctx.f({ [part]: { s: 1.06 } }, 300, "out"),
    ...(carried ? [] : [ctx.f({ [part]: { s: 1 } }, 150, "in")]),
    ctx.f(ctx.restFrom(at, "receiving"), 300),
  );
  return frames;
};

/** Whether a send drops down one of its station's exits. */
const hasExit = (beat: RmaBeat, ctx: VerbContext) =>
  beat.at !== undefined &&
  Object.hasOwn(rmaKit(ctx, ctx.placeOf(beat.at)).exits ?? {}, beat.way ?? "");

/** The station the beat comes from, which it lights too. */
const fromOf = (beat: RmaBeat) => (beat.from === undefined ? [] : [beat.from]);

export const VERBS: Record<string, JobVerb<RmaBeat>> = {
  arrive: {
    frames: arrive,
    // That item comes in no good: its photo is a blur.
    pose: (beat, _, ctx) => {
      if (beat.missing === undefined) return ctx.basePose(beat);
      const name = ITEMS[beat.missing - 1] ?? "";
      return { [`${name}-sharp`]: { o: 0 }, [`${name}-blur`]: { o: 1 } };
    },
    also: fromOf,
  },
  inspect,
  consult: {
    frames: (beat, _, ctx) => consult(beat, ctx),
    also: fromOf,
  },
  notify: {
    frames: notify,
    also: fromOf,
  },
  send: {
    frames: (beat, now, ctx) =>
      hasExit(beat, ctx) ? sendDown(beat, now, ctx) : ctx.base(beat, now),
    also: (beat, ctx) =>
      hasExit(beat, ctx) && beat.from !== undefined
        ? [beat.from]
        : ctx.baseAlso(beat),
  },
};
