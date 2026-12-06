// SQL reporting's own verbs. Fold, answer, and add are verbs only it
// uses. Its other three change a shared verb for its own objects, and
// hand every other beat back to the shared verb, which ctx.base plays:
//
// - fill, at a station with bars: the table's rows stand up into a chart.
// - send, from another station with no way named: the report flies off.
// - wait, at a station whose lights crawl: the query is slow.
//
// Each was in src/kit/script.ts before the job had its own folder. They
// are the same code, on ctx, so the scene is the same value for value.

import type {
  JobVerb,
  Now,
  Offset,
  Place,
  ScriptBeat,
  VerbContext,
} from "../../kit/script";
import type { Change, Frame } from "../../lib/stage";
import { OBJECTS, REPORT, type ReportObject } from "./objects";

const OWN: Record<string, ReportObject> = OBJECTS;

/** A station's kit object, with this job's own fields if it has them. */
const kitOf = (place: Place, ctx: VerbContext): ReportObject =>
  Object.hasOwn(OWN, place.object) ? OWN[place.object] : ctx.kitOf(place);

/** Two sets of changes as one, part by part: the second wins a key. */
const merged = (
  a: Record<string, Change>,
  b: Record<string, Change>,
): Record<string, Change> => {
  const all: Record<string, Change> = { ...a };
  for (const [name, change] of Object.entries(b)) {
    all[name] = { ...(Object.hasOwn(all, name) ? all[name] : {}), ...change };
  }
  return all;
};

/** The job lands on a spot, a little low, and settles. */
const settleAt = (spot: Offset, ctx: VerbContext): Frame[] => [
  ctx.f({ job: { dy: spot.dy + 6 } }, 150),
  ctx.f({ job: { dy: spot.dy } }, 150),
];

/**
 * fold: the job folds flat where it is, and opens again in a new form.
 * The station looks at it first. The new form's lines, if it writes
 * any, show one by one.
 */
const fold = (beat: ScriptBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const form = beat.form ?? "";
  const writes: Readonly<Record<string, readonly string[]>> = REPORT.writes;
  const lines = Object.hasOwn(writes, form) ? writes[form] : [];
  return [
    ctx.f({ camera: ctx.shotAt(at), ...kit.states.receiving }, 500, "inOut"),
    ctx.f({ job: { s: 1.06 } }, 200, "out"),
    ctx.f({ job: { sx: 0.06, s: 0.92 } }, 300, "in"),
    ctx.f({ [ctx.formOf(now)]: { o: 0 }, [form]: { o: 1 } }, 0),
    ctx.f({ job: { sx: 1, s: 1.04 } }, 300, "out"),
    ctx.f({ job: { s: 1 } }, 150),
    ...lines.map((name) => ctx.f({ [name]: { o: 1 } }, 300, "out")),
    ctx.f(ctx.restFrom(at, "receiving"), 300),
  ];
};

/**
 * The job goes into a station that takes jobs in: it shrinks as it
 * crosses on an arc, drops into the station, and goes out of sight.
 */
const goIn = (at: Place, now: Now, ctx: VerbContext): Frame[] => {
  const kit = ctx.kitOf(at);
  const start = ctx.jobOf(now);
  const door = ctx.point(at, "in");
  const into = kit.takes ?? kit.points.in;
  return [
    // It gathers small as the camera takes in both stations, then
    // crosses low, so it stays in the picture the whole way.
    ctx.f(
      {
        camera: ctx.pairShot(ctx.placeOf(now.station), at),
        job: { s: 0.55 },
      },
      400,
      "inOut",
    ),
    ctx.f(
      {
        camera: ctx.shotAt(at),
        job: {
          dx: (start.dx + door.dx) / 2,
          dy: Math.min(start.dy, door.dy) - 25,
        },
      },
      300,
      "out",
    ),
    ctx.f({ ...kit.states.receiving, job: door }, 300, "in"),
    ctx.f(
      { job: { ...ctx.to(at.x + into.x, into.y), o: 0, s: 0.4 } },
      300,
      "in",
    ),
    ctx.f(ctx.restFrom(at, "receiving"), 150),
  ];
};

/**
 * answer: the job goes into the station, unless it is in already. The
 * station works, and the answer comes out of it in a new form, small
 * at first, and lands at its way out.
 */
const answer = (beat: ScriptBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at, ctx);
  const inside =
    now.station === at.id &&
    Object.hasOwn(now.poses, "job") &&
    now.poses.job.o === 0;
  const gives = kit.gives ?? kit.points.in;
  const exit = ctx.to(at.x + gives.x, gives.y);
  const out = ctx.point(at, "out");
  return [
    ...(inside
      ? [
          ctx.f(
            { camera: ctx.shotAt(at), ...ctx.restFrom(at, "failed") },
            300,
            "inOut",
          ),
        ]
      : goIn(at, now, ctx)),
    ctx.f(kit.states.working, 200, "out"),
    ...(kit.motion?.working ?? []),
    ctx.f(kit.states.sending, 250, "out"),
    // Out of sight, the job moves to where it comes out, then shows.
    ctx.f({ job: { ...exit, s: 0.5 } }, 0),
    ctx.f(
      {
        job: { o: 1 },
        [ctx.formOf(now)]: { o: 0 },
        [beat.form ?? ""]: { o: 1 },
      },
      0,
    ),
    ctx.f(
      {
        job: {
          dx: (exit.dx + out.dx) / 2,
          dy: Math.min(exit.dy, out.dy) - 60,
          s: 0.85,
        },
      },
      300,
      "out",
    ),
    ctx.f(
      {
        ...ctx.restFrom(at, "sending"),
        ...ctx.restFrom(at, "working"),
        job: { ...out, s: 1 },
      },
      300,
      "in",
    ),
    ...settleAt(out, ctx),
  ];
};

/**
 * wait, at a station whose lights crawl: the job goes in, a red light
 * comes on, and the lights crawl.
 */
const waitSlow = (beat: ScriptBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at, ctx);
  return [
    ...goIn(at, now, ctx),
    ctx.f(kit.states.failed, 250, "out"),
    ...(kit.crawl ?? []),
  ];
};

/**
 * add: a hand brings a part to the station on an arc, and presses it
 * on. The station reacts, and any red light goes out. The hand goes.
 */
const add = (beat: ScriptBeat, _now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at, ctx);
  const adds = kit.adds;
  if (adds === undefined) return [];
  const away: Change = Object.hasOwn(kit.parts, adds.hand)
    ? kit.parts[adds.hand]
    : {};
  const top: Change = {
    dx: (away.dx ?? 0) / 2,
    dy: Math.min(away.dy ?? 0, 0) - 50,
    o: 1,
  };
  return [
    ctx.f({ camera: ctx.shotAt(at) }, 300, "inOut"),
    ctx.f({ [adds.hand]: top, [adds.part]: top }, 350, "out"),
    ctx.f(
      {
        [adds.hand]: { dx: 0, dy: 0 },
        [adds.part]: { dx: 0, dy: 0 },
      },
      350,
      "in",
    ),
    ctx.f(
      { [adds.hand]: { dx: 6 }, [adds.part]: { dx: 6, s: 1.12 } },
      150,
      "in",
    ),
    ctx.f(
      {
        [adds.hand]: { dx: 0 },
        [adds.part]: { dx: 0, s: 1 },
        ...ctx.restFrom(at, "failed"),
        ...kit.states.receiving,
      },
      300,
      "out",
    ),
    ctx.f({ [adds.hand]: { ...away, dy: (away.dy ?? 0) - 40 } }, 300, "out"),
    ctx.f({ [adds.hand]: away }, 300, "in"),
    ctx.f(ctx.restFrom(at, "receiving"), 300),
  ];
};

/**
 * fill, at a station with bars: the table's rows lift off one by one,
 * cross on an arc, and stand up where the station's bars are. The bars
 * show, the station reacts, and the table goes.
 */
const plot = (beat: ScriptBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at, ctx);
  const from = ctx.placeOf(beat.from ?? now.station);
  const bars = kit.plots ?? [];
  const rows = REPORT.rows.slice(0, bars.length);
  const here = ctx.jobOf(now);
  const ends = rows.map((row, k) => {
    const bar = bars[k];
    return {
      dx: at.x + bar.x - (ctx.born.x + here.dx + row.x),
      dy: bar.y - (ctx.born.y + here.dy + row.y),
    };
  });
  const tops = ends.map((end) => ({
    dx: end.dx / 2,
    dy: Math.min(0, end.dy) - 60,
    r: -45,
    s: 1.25,
  }));
  // One frame for each row's rise, and the last row's landing. Each
  // frame lands one row as the next one rises.
  const flights = Array.from({ length: rows.length + 1 }, (_, k) => {
    const pose: Record<string, Change> = {};
    const rising = rows.at(k);
    const landing = k > 0 ? rows.at(k - 1) : undefined;
    if (rising !== undefined) pose[rising.part] = tops[k];
    if (landing !== undefined) {
      pose[landing.part] = { ...ends[k - 1], r: -90, s: 1.5 };
    }
    return ctx.f(pose, 350, "inOut");
  });
  return [
    ctx.f(
      { camera: ctx.pairShot(from, at), ...kit.states.receiving },
      600,
      "inOut",
    ),
    ctx.f({ job: { s: 1.06 } }, 200, "out"),
    ctx.f({ job: { s: 1 } }, 150, "in"),
    ...flights,
    // The rows are the bars now.
    ctx.f(
      {
        ...ctx.each(
          bars.map((one) => one.part),
          () => ({ o: 1 }),
        ),
        ...ctx.each(
          rows.map((one) => one.part),
          () => ({ o: 0 }),
        ),
      },
      0,
    ),
    ctx.f(kit.states.working, 250, "out"),
    ctx.f(
      {
        ...ctx.restFrom(at, "working"),
        ...ctx.restFrom(at, "receiving"),
        job: { o: 0 },
      },
      300,
      "in",
    ),
    // Out of sight, the rows go back into the table.
    ctx.f(
      ctx.each(
        rows.map((one) => one.part),
        () => ({ dx: 0, dy: 0, r: 0, s: 1 }),
      ),
      0,
    ),
  ];
};

/**
 * send, from a station with no way out named: the beat's station works
 * first, such as a calendar's page turning. Then the job lifts off the
 * other station, shrinks into its new form, and flies off past the
 * edge of the picture.
 */
const sendOff = (beat: ScriptBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const from = ctx.placeOf(beat.from);
  const lifts = kitOf(from, ctx).lifts;
  const start = ctx.point(from, "out");
  // Off past the right edge, at about the height it left from, so it is
  // seen the whole way.
  const away = ctx.to(at.left + at.width + 220, 300);
  return [
    ctx.f(
      { camera: ctx.pairShot(from, at), ...kit.states.receiving },
      500,
      "inOut",
    ),
    ctx.f(kit.states.working, 150, "out"),
    ...(kit.motion?.working ?? []),
    ctx.f(merged(ctx.restFrom(at, "working"), kit.states.sending), 400, "out"),
    // Out of sight, the job moves onto the other station, then shows.
    ctx.f({ job: { ...start, s: 1 } }, 0),
    ctx.f(
      {
        job: { o: 1 },
        [ctx.formOf(now)]: { o: 0 },
        ...(lifts === undefined
          ? {}
          : {
              [lifts.form]: { o: 1 },
              ...ctx.each(lifts.parts, () => ({ o: 0 })),
            }),
      },
      0,
    ),
    ctx.f({ job: { s: 1.05 } }, 150, "out"),
    ctx.f({ job: { s: 0.3 } }, 300, "in"),
    ctx.f(
      {
        ...(lifts === undefined ? {} : { [lifts.form]: { o: 0 } }),
        [beat.form ?? ""]: { o: 1 },
        job: { s: 1 },
      },
      300,
      "out",
    ),
    ...ctx.travel(now, "job", start, away, 60, 900),
    ctx.f(
      { ...ctx.restFrom(at, "receiving"), job: { o: 0, s: 0.6 } },
      250,
      "in",
    ),
  ];
};

/** Whether a fill is at a station with bars. */
const atBars = (beat: ScriptBeat, ctx: VerbContext) =>
  beat.at !== undefined && kitOf(ctx.placeOf(beat.at), ctx).plots !== undefined;

/** Whether a send leaves from another station, with no way named. */
const fliesOff = (beat: ScriptBeat) =>
  beat.way === undefined && beat.from !== undefined;

/** Whether a wait is at a station whose lights crawl. */
const atCrawl = (beat: ScriptBeat, ctx: VerbContext) =>
  beat.at !== undefined && kitOf(ctx.placeOf(beat.at), ctx).crawl !== undefined;

export const VERBS: Record<string, JobVerb> = {
  fold,
  answer,
  add,
  fill: {
    frames: (beat, now, ctx) =>
      atBars(beat, ctx) ? plot(beat, now, ctx) : ctx.base(beat, now),
    also: (beat, ctx) =>
      beat.from !== undefined && atBars(beat, ctx)
        ? [beat.from]
        : ctx.baseAlso(beat),
  },
  send: {
    frames: (beat, now, ctx) =>
      fliesOff(beat) ? sendOff(beat, now, ctx) : ctx.base(beat, now),
    also: (beat, ctx) =>
      fliesOff(beat) && beat.from !== undefined
        ? [beat.from]
        : ctx.baseAlso(beat),
  },
  wait: (beat, now, ctx) =>
    atCrawl(beat, ctx) ? waitSlow(beat, now, ctx) : ctx.base(beat, now),
};
