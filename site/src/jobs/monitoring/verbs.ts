// Monitoring and observability's own verbs. A heartbeat runs a wire from
// a service to its dial:
//
// - report: every service sends a pulse to its dial.
// - exceed: one goes past its limit.
// - take: someone on call takes the alert.
// - find: the cause is in the logs.
// - clear: it clears.
//
// It also changes one shared verb, alert. Its job is a heartbeat, not a
// sheet, so nothing is stuck. The camera pulls back from the station, and
// the devices land over it.
//
// Each was in src/kit/script.ts before the job had its own folder. They
// are the same code, on ctx, so the scene is the same value for value.

import { BOLTS, DEVICES } from "../../kit/kit";
import type {
  JobVerb,
  Now,
  Offset,
  Place,
  ScriptBeat,
  VerbContext,
} from "../../kit/script";
import type { Change, Frame } from "../../lib/stage";
import { gaugesOf, logOf, tapsOf, WIRE, wiresOf } from "./objects";

/** A beat of this job's script. Report, exceed, and clear read one field of their own. */
export interface MonitoringBeat extends ScriptBeat {
  /** For report, exceed, and clear: the wire the job runs, from 1. */
  wire?: number;
}

/**
 * The services and the wall in one shot, with room on the left for the
 * big beacon, so it never sits on the rack.
 */
const wiresShot = (a: Place, b: Place, ctx: VerbContext): Change => {
  const base = ctx.pairShot(a, b);
  return { ...base, dx: (base.dx ?? 0) - 28, s: (base.s ?? 0) + 55 };
};

/** A wire's points along the floor: light, port, up, across, down, dial. */
const wireOf = (from: Place, at: Place, line: number, ctx: VerbContext) => {
  const wires = wiresOf(ctx.kitOf(from));
  const gauges = gaugesOf(ctx.kitOf(at));
  const wire = wires?.lines[line];
  const gauge = gauges?.lines[line];
  if (
    wires === undefined ||
    gauges === undefined ||
    wire === undefined ||
    gauge === undefined
  ) {
    throw new Error(`${from.id} has no wire ${String(line + 1)} to ${at.id}.`);
  }
  const edge = at.x + gauge.x - gauges.r;
  return {
    wire,
    gauge,
    gauges,
    points: [
      { x: from.x + wire.x, y: wire.y },
      { x: from.x + wires.port, y: wire.y },
      { x: from.x + wires.port + WIRE.rise, y: wire.y - WIRE.lift },
      { x: edge - WIRE.drop, y: gauge.y - WIRE.lift },
      { x: edge, y: gauge.y },
      { x: at.x + gauge.x, y: gauge.y },
    ],
  };
};

/**
 * Pulses run their wires, all together: up, across, and down, at an even
 * speed on the wire, slowing as they reach the end. Each is a part, and
 * the offset from where it is drawn.
 */
const runWires = (
  runs: { part: string; points: { x: number; y: number }[]; from: Offset }[],
  total: number,
  ctx: VerbContext,
): Frame[] => {
  const lead = runs[0]?.points ?? [];
  const lengths = lead
    .slice(1)
    .map((one, at) =>
      Math.hypot(one.x - (lead[at]?.x ?? 0), one.y - (lead[at]?.y ?? 0)),
    );
  const all = lengths.reduce((sum, one) => sum + one, 0);
  return lengths.map((length, at) =>
    ctx.f(
      Object.fromEntries(
        runs.map((run) => {
          const p = run.points[at + 1] ?? { x: 0, y: 0 };
          return [run.part, { dx: p.x - run.from.dx, dy: p.y - run.from.dy }];
        }),
      ),
      Math.round((total * length) / all / 10) * 10,
      at === lengths.length - 1 ? "out" : "linear",
    ),
  );
};

/** The job's offset from where it is drawn, for a run of its wire. */
const jobFrom = (ctx: VerbContext): Offset => ({
  dx: ctx.born.x,
  dy: ctx.born.y,
});
const lineOf = (beat: MonitoringBeat) => (beat.wire ?? 1) - 1;

/**
 * report: every service sends a pulse along its wire to its dial. The
 * job runs the beat's wire. The dials sit steady, and the graph draws.
 */
const report = (beat: MonitoringBeat, now: Now, ctx: VerbContext): Frame[] => {
  const { f, each } = ctx;
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from);
  const rack = ctx.kitOf(from);
  const wall = ctx.kitOf(at);
  const chosen = lineOf(beat);
  const lines = (wiresOf(rack)?.lines ?? []).map((_, line) =>
    wireOf(from, at, line, ctx),
  );
  const mine = lines[chosen] ?? wireOf(from, at, chosen, ctx);
  const gauges = mine.gauges;
  const others = lines.filter((_, line) => line !== chosen);
  const home = (one: (typeof lines)[number]) => ({
    dx: from.x + one.wire.x,
    dy: one.wire.y,
  });
  const start = mine.points[0] ?? { x: 0, y: 0 };
  const form = beat.form ?? ctx.forms.at(0) ?? "";
  return [
    f({ [gauges.graph]: { d: 0 } }, 0),
    // The camera takes in both stations, and the lights swell.
    f(
      {
        camera: wiresShot(from, at, ctx),
        ...rack.states.sending,
        job: { o: 0, s: 0.5 },
      },
      600,
      "inOut",
    ),
    f(
      {
        job: { ...ctx.to(start.x, start.y), o: 0 },
        ...each(
          others.map((one) => one.wire.pulse),
          () => ({ dx: 0, dy: 0, o: 0, s: 0.5 }),
        ),
      },
      0,
    ),
    // A pulse pops out of each light.
    f(
      {
        ...ctx.restFrom(from, "sending"),
        job: { o: 1, s: 1 },
        [ctx.formOf(now)]: { o: 0 },
        [form]: { o: 1 },
        ...each(
          others.map((one) => one.wire.pulse),
          () => ({ o: 1, s: 1 }),
        ),
      },
      200,
      "out",
    ),
    ...runWires(
      [
        { part: "job", points: mine.points, from: jobFrom(ctx) },
        ...others.map((one) => ({
          part: one.wire.pulse,
          points: one.points,
          from: home(one),
        })),
      ],
      900,
      ctx,
    ),
    // The dials take them in, twitch, and sit steady. The graph draws.
    f(
      {
        ...wall.states.receiving,
        job: { s: 0.7 },
        ...each(
          others.map((one) => one.wire.pulse),
          () => ({ o: 0, s: 0.4 }),
        ),
        ...each(
          lines.map((one) => one.gauge.needle),
          () => ({ r: gauges.rest + 10 }),
        ),
      },
      250,
      "out",
    ),
    f(
      {
        [gauges.graph]: { d: 1 },
        ...each(
          lines.map((one) => one.gauge.needle),
          () => ({ r: gauges.rest }),
        ),
      },
      600,
      "inOut",
    ),
    f(
      {
        ...ctx.restFrom(at, "receiving"),
        ...each(
          others.map((one) => one.wire.pulse),
          () => ({ dx: 0, dy: 0, s: 0.5 }),
        ),
      },
      300,
    ),
  ];
};

/**
 * exceed: the service's light flickers, and its pulse runs to its dial.
 * The dial swings into its red part, the pulse turns to the alarm, and
 * then the service's light goes red.
 */
const exceed = (beat: MonitoringBeat, now: Now, ctx: VerbContext): Frame[] => {
  const { f } = ctx;
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from);
  const { wire, gauge, gauges, points } = wireOf(from, at, lineOf(beat), ctx);
  const start = points[0] ?? { x: 0, y: 0 };
  const pulse = ctx.forms.at(0) ?? "";
  return [
    f(
      {
        camera: wiresShot(from, at, ctx),
        job: { o: 0, s: 0.5 },
        [wire.light]: { s: 1.3 },
      },
      300,
      "in",
    ),
    f({ job: { ...ctx.to(start.x, start.y), o: 0 } }, 0),
    f(
      {
        job: { o: 1, s: 1 },
        [ctx.formOf(now)]: { o: 0 },
        [pulse]: { o: 1 },
        [wire.light]: { s: 1 },
      },
      200,
      "out",
    ),
    ...runWires([{ part: "job", points, from: jobFrom(ctx) }], 900, ctx),
    // The dial swings past into its red part.
    f(
      {
        [gauge.needle]: { r: gauges.red + 35 },
        [gauge.red]: { o: 1 },
        [gauges.spike]: { d: 1 },
        [pulse]: { o: 0 },
        [beat.form ?? ctx.forms.at(1) ?? ""]: { o: 1 },
        job: { s: 1.2 },
      },
      400,
      "out",
    ),
    f({ [gauge.needle]: { r: gauges.red + 25 }, job: { s: 0.9 } }, 200),
    // Then the service's light goes red.
    f({ [wire.red]: { o: 1 }, [wire.light]: { s: 1.25 } }, 300, "out"),
    f({ [wire.light]: { s: 1 } }, 250),
  ];
};

/**
 * take: the alert's devices leave, and the job crosses to a station a
 * person's hand taps. It buzzes and shows the alarm. The hand taps it,
 * it shows that someone has it, and the beacon goes from red to amber.
 */
const take = (beat: MonitoringBeat, now: Now, ctx: VerbContext): Frame[] => {
  const { f, each } = ctx;
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const taps = tapsOf(kit);
  if (taps === undefined) throw new Error(`No hand taps ${at.id}.`);
  const start = ctx.jobOf(now);
  const dest = ctx.point(at, "in");
  const away = Object.hasOwn(kit.parts, taps.hand) ? kit.parts[taps.hand] : {};
  return [
    f(
      {
        camera: ctx.shotAt(at),
        ...each(DEVICES, () => ({ dx: 520, o: 0 })),
        ...each(BOLTS, () => ({ d: 0, o: 0 })),
      },
      500,
      "inOut",
    ),
    ...ctx.travel(now, "job", start, dest, 100, ctx.span(start, dest)),
    f(
      {
        ...kit.states.receiving,
        ...kit.states.failed,
        job: { o: 0, s: 0.5 },
      },
      250,
      "out",
    ),
    f({ [taps.body]: { r: 5 } }, 70),
    f({ [taps.body]: { r: -5 } }, 70),
    f({ [taps.body]: { r: 4 } }, 70),
    f({ [taps.body]: { r: 0 } }, 70),
    f({ [taps.hand]: { dx: 0, dy: 0, o: 1 } }, 400, "out"),
    f({ [taps.hand]: { dy: 10 }, [taps.ring]: { o: 1, s: 1 } }, 120, "in"),
    f(
      {
        [taps.hand]: { dy: 0 },
        ...ctx.restFrom(at, "failed"),
        ...kit.states.sending,
        [taps.ring]: { o: 0, s: 1.6 },
        "beacon-red": { o: 0 },
        "beacon-amber": { o: 1 },
        [ctx.formOf(now)]: { o: 0 },
        [beat.form ?? ctx.forms.at(0) ?? ""]: { o: 1 },
      },
      300,
      "out",
    ),
    f({ [taps.hand]: away, [taps.ring]: { s: 0.4 } }, 350, "inOut"),
  ];
};

/**
 * find: the job leaves the station it is at, and crosses to one with a
 * log. Its face gives way to the log strip, and one line lights.
 */
const find = (beat: MonitoringBeat, now: Now, ctx: VerbContext): Frame[] => {
  const { f } = ctx;
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from ?? now.station);
  const kit = ctx.kitOf(at);
  const log = logOf(kit);
  if (log === undefined) throw new Error(`${at.id} has no log.`);
  const start = ctx.point(from, "in");
  const dest = ctx.to(at.x + log.line.x, log.line.y);
  return [
    // The pulse comes back out of where it went in, and gathers itself.
    f({ job: { ...start, o: 1, s: 0.7 } }, 300, "out"),
    f({ job: { s: 1.25 } }, 200, "out"),
    f({ job: { s: 1 } }, 200, "in"),
    ...ctx.travel(now, "job", start, dest, 100, ctx.span(start, dest), {
      camera: ctx.shotAt(at),
    }),
    // The face gives way, and the log rolls down in its place.
    f({ [log.face]: { o: 0, dy: 30 }, ...kit.states.receiving }, 300, "in"),
    f(
      { [log.strip]: { o: 1, dy: 0 }, [log.words]: { o: 1, dy: 0 } },
      600,
      "out",
    ),
    // The line with the cause lights.
    f({ [log.hit]: { o: 1 }, job: { s: 1.25 } }, 300, "out"),
    f({ ...ctx.restFrom(at, "receiving"), job: { s: 1 } }, 300),
  ];
};

/**
 * clear: the log rolls away as the face comes back. The dial swings
 * back, the job runs its wire home to the service, whose light goes
 * green, and then the beacon goes green.
 */
const clear = (beat: MonitoringBeat, _now: Now, ctx: VerbContext): Frame[] => {
  const { f } = ctx;
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from);
  const log = logOf(ctx.kitOf(at));
  const { wire, gauge, gauges, points } = wireOf(from, at, lineOf(beat), ctx);
  const hub = points.at(-1) ?? { x: 0, y: 0 };
  return [
    f(
      {
        camera: wiresShot(from, at, ctx),
        ...(log === undefined
          ? {}
          : {
              [log.hit]: { o: 0 },
              [log.strip]: { o: 0, dy: -30 },
              [log.words]: { o: 0, dy: -30 },
              [log.face]: { o: 1, dy: 0 },
            }),
      },
      600,
      "inOut",
    ),
    // The job hops back into the dial it went over in.
    f({ job: { ...ctx.to(hub.x, hub.y), s: 0.8 } }, 300, "out"),
    // The dial swings back, a little past, and settles.
    f(
      {
        [gauge.needle]: { r: gauges.rest - 10 },
        [gauge.red]: { o: 0 },
        [gauges.spike]: { o: 0 },
        job: { s: 1 },
      },
      400,
      "out",
    ),
    f({ [gauge.needle]: { r: gauges.rest } }, 200, "inOut"),
    ...runWires(
      [{ part: "job", points: [...points].reverse(), from: jobFrom(ctx) }],
      900,
      ctx,
    ),
    // Home: the light goes green.
    f(
      {
        [wire.red]: { o: 0 },
        [wire.light]: { s: 1.35 },
        job: { o: 0, s: 0.5 },
      },
      250,
      "out",
    ),
    // And then the beacon.
    f({ "beacon-amber": { o: 0 }, [wire.light]: { s: 1 } }, 300),
  ];
};

/**
 * alert, over a station: the camera pulls back and down, so the top of
 * the picture is clear, and aims right of the station, so on a phone the
 * station sits left of the devices. The beacon turns, a bolt flies to
 * each device, and each shakes as it lands. The job swells with the
 * beacon.
 */
const alertOver = (beat: MonitoringBeat, _now: Now, ctx: VerbContext) => {
  const { f } = ctx;
  const at = ctx.placeOf(beat.at);
  return [
    f({ camera: { dx: at.x + 145, dy: 330, s: 730, sx: 700 } }, 600, "inOut"),
    f({ "beacon-red": { o: 1 }, job: { s: 1.3 } }, 300, "out"),
    ...BOLTS.flatMap((bolt, index) => {
      const device = DEVICES[index];
      return [
        f({ [bolt]: { d: 1, o: 1 }, [device]: { dx: 0, o: 1 } }, 300, "out"),
        f({ [device]: { r: 6 } }, 70),
        f({ [device]: { r: -5 } }, 70),
        f({ [device]: { r: 0 } }, 70),
      ];
    }),
    f({ ...ctx.each(BOLTS, () => ({ o: 0 })), job: { s: 0.9 } }, 300),
    ctx.hold(200),
  ];
};

/** Report, exceed, and clear also light the station the wire starts at. */
const alsoFrom = (beat: MonitoringBeat) =>
  beat.from === undefined ? [] : [beat.from];

export const VERBS: Record<string, JobVerb<MonitoringBeat>> = {
  report: { frames: report, also: alsoFrom },
  exceed: { frames: exceed, also: alsoFrom },
  take,
  find,
  clear: { frames: clear, also: alsoFrom },
  alert: alertOver,
};
