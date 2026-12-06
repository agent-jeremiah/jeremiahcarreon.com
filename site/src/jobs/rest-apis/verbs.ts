// The REST APIs job's own verbs. Fit and broadcast are verbs only it
// uses. Its other four change a shared verb for its own objects, and hand
// every other beat back to the shared verb, which ctx.base plays:
//
// - deliver, in a new form to the station next door: the shot holds both.
// - stamp, at a station with a stamp arm: a twin is stamped.
// - wait, at a station with a tray: the job waits in it by the clock.
// - refuse, at a station with a cut-out: the job is turned back, with why.
//
// Each was in src/kit/script.ts before the job had its own folder. They
// are the same code, on ctx, so the scene is the same value for value.

import type { KitObject, State } from "../../kit/kit";
import type {
  JobVerb,
  Now,
  Offset,
  Place,
  ScriptBeat,
  VerbContext,
} from "../../kit/script";
import type { Change, Frame } from "../../lib/stage";
import { hasTray, isGate } from "./objects";

/** A beat of this job's script. Broadcast reads one field of its own. */
export interface RestBeat extends ScriptBeat {
  /** For broadcast: the one or two stations word goes to. */
  to?: readonly string[];
}

/** The station a beat happens at, if it names one. */
const stationOf = (beat: RestBeat, ctx: VerbContext): Place | undefined =>
  beat.at === undefined ? undefined : ctx.placeOf(beat.at);

/** Whether a beat happens at a station that passes this test. */
const isAt = (
  beat: RestBeat,
  ctx: VerbContext,
  test: (kit: KitObject) => boolean,
): boolean => {
  const at = stationOf(beat, ctx);
  return at !== undefined && test(ctx.kitOf(at));
};

/** Whether a beat sends the job in a new form to a station next to its own. */
const sendsNear = (beat: RestBeat, now: Now, ctx: VerbContext): boolean => {
  if (beat.form === undefined) return false;
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from ?? now.station);
  return Math.abs(ctx.places.indexOf(at) - ctx.places.indexOf(from)) <= 1;
};

/**
 * deliver: the job travels from the station it is at to this one, on an
 * arc, and this one receives it. A station next door gets the camera
 * first. One further off has the camera follow the job. A station that
 * takes jobs in hides it. With a form, the job leaves in that form. With
 * take, items of the station's stock go as it arrives.
 */
const deliver = (beat: RestBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from ?? now.station);
  const kit = ctx.kitOf(at);
  const frames: Frame[] = [];
  let start = ctx.jobOf(now);
  const near = Math.abs(ctx.places.indexOf(at) - ctx.places.indexOf(from)) <= 1;
  const nextDoor = near && from !== at;
  if (beat.form !== undefined) {
    start = ctx.point(from, "out");
    frames.push(
      // The camera goes to where the job leaves from, as it takes its
      // form. When it goes next door, the shot holds both from the start.
      ctx.f(
        {
          ...ctx.sendFrom(now, from, beat.form).pose,
          camera: nextDoor ? ctx.pairShot(from, at) : ctx.shotAt(from),
        },
        400,
        "out",
      ),
      // The job gathers itself before it goes.
      ctx.f({ job: { s: 1.3 } }, 200, "out"),
      ctx.f({ job: { s: 1 } }, 200, "in"),
    );
  }
  const items = ctx.remaining(now, at).slice(0, beat.take ?? 0);
  const firstItem = items.at(0);
  const target =
    firstItem === undefined
      ? ctx.point(at, "in")
      : ctx.to(at.x + firstItem.x, firstItem.y);

  if (near) {
    frames.push(
      // A job sent in a new form lights both stations, so both stay in view.
      ctx.f(
        {
          camera:
            beat.form === undefined ? ctx.shotAt(at) : ctx.pairShot(from, at),
          ...ctx.kitOf(from).states.sending,
        },
        600,
      ),
      // A station that sent the job in a new form settles as it lands.
      ...ctx.arc(
        "job",
        start,
        target,
        70,
        900,
        beat.form === undefined ? {} : ctx.restFrom(from, "sending"),
      ),
    );
  } else {
    frames.push(
      ...ctx.travel(now, "job", start, target, 90, ctx.span(start, target), {
        camera: ctx.shotAt(at),
        with: ctx.restFrom(from, "sending"),
      }),
    );
  }
  // The reaction: the station receives it, and any stock it loses pops.
  const popping = ctx.each(
    items.map((item) => item.part),
    () => ({ s: 1.25 }),
  );
  frames.push(
    ctx.f(
      items.length === 0
        ? kit.states.receiving
        : { ...kit.states.receiving, ...popping, job: { o: 0, s: 1.6 } },
      300,
      "out",
    ),
  );
  if (kit.takes !== undefined) {
    frames.push(
      ctx.f(
        { job: { ...ctx.to(at.x + kit.takes.x, kit.takes.y), o: 0 } },
        300,
        "in",
      ),
    );
  }
  if (items.length > 0) {
    frames.push(
      ctx.f(
        ctx.each(
          items.map((item) => item.part),
          () => ({ o: 0, s: 0.4 }),
        ),
        250,
        "in",
      ),
    );
  }
  frames.push(
    ctx.f(ctx.restFrom(at, "receiving"), 300),
    ...(kit.motion?.working ?? []),
  );
  return frames;
};

/**
 * The changes of a state, only a small way from rest: a tug at a part
 * that does not give, such as a barrier arm that stays down.
 */
const tugOf = (
  place: Place,
  state: State,
  share: number,
  ctx: VerbContext,
): Record<string, Change> => {
  const kit = ctx.kitOf(place);
  return Object.fromEntries(
    Object.entries(kit.states[state]).map(([name, change]) => {
      const rest: Change = Object.hasOwn(kit.parts, name)
        ? kit.parts[name]
        : {};
      const tug: Change = {};
      for (const key of ["dx", "dy", "r"] as const) {
        const to = change[key];
        if (to === undefined) continue;
        const from = rest[key] ?? ctx.REST[key];
        tug[key] = Math.round((from + (to - from) * share) * 10) / 10;
      }
      return [name, tug];
    }),
  );
};

/**
 * fit: the job is held up to the station's cut-out. If its form fits,
 * it drops in, the station lights, its arm lifts, and the job hops over
 * the arm to the way out. If not, it bumps out, shakes, the cut-out goes
 * red, and the arm only tugs.
 */
const fit = (beat: RestBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const cut = isGate(kit) ? kit.cutout : kit.points.in;
  const hole = ctx.to(at.x + cut.x, cut.y);
  const start = ctx.jobOf(now);
  const fits = (isGate(kit) ? kit.fits : []).includes(ctx.formOf(now));
  const up: Frame[] = [
    ctx.f(
      { camera: ctx.shotAt(at), ...kit.states.receiving, job: { s: 1.06 } },
      300,
      "out",
    ),
    ...ctx.arc("job", start, hole, 16, 600),
  ];
  if (!fits) {
    const tug = tugOf(at, "sending", 0.08, ctx);
    return [
      ...up,
      ctx.f(
        {
          ...ctx.restFrom(at, "receiving"),
          ...kit.states.failed,
          job: { dx: hole.dx - 18, s: 1 },
        },
        150,
        "out",
      ),
      ctx.f({ job: { r: -6 } }, 100),
      ctx.f({ job: { r: 6 } }, 100),
      ctx.f({ job: { r: -4 } }, 100),
      ctx.f({ job: { r: 0 } }, 100),
      ctx.f(tug, 150, "out"),
      ctx.f(ctx.restFrom(at, "sending"), 150, "in"),
      ctx.hold(300),
    ];
  }
  const out = ctx.point(at, "out");
  return [
    ...up,
    ctx.f(
      {
        ...ctx.restFrom(at, "receiving"),
        ...kit.states.working,
        job: { s: 0.92 },
      },
      300,
      "in",
    ),
    ctx.f({ job: { s: 0.96 } }, 150),
    ctx.f(kit.states.sending, 300, "out"),
    ...ctx.travel(now, "job", hole, out, 160, 900, {
      with: ctx.restFrom(at, "working"),
    }),
    ctx.f({ job: { s: 1, dy: out.dy + 6 } }, 150, "out"),
    ctx.f({ job: { dy: out.dy } }, 150),
  ];
};

/**
 * stamp, at a station with a stamp arm: a twin of the job comes out of
 * the first station and up to the stamp. The arm comes down and marks
 * it. The twin fades, and the same receipt goes back to where it came
 * from. The job itself waits where it is.
 */
const stampTwin = (beat: RestBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  if (!isGate(kit)) return [];
  const stamps = kit.stamps;
  const from = ctx.placeOf(beat.from ?? ctx.first.id);
  const fromKit = ctx.kitOf(from);
  const door = ctx.point(from, "in");
  const outOf = ctx.point(from, "out");
  const spot = ctx.to(at.x + stamps.at.x, stamps.at.y);
  const rest: Change = Object.hasOwn(kit.parts, stamps.arm)
    ? kit.parts[stamps.arm]
    : {};
  return [
    ctx.f(
      {
        camera: ctx.pairShot(from, at),
        ...fromKit.states.working,
        job2: { ...door, o: 0, s: 0.6 },
      },
      300,
      "out",
    ),
    ctx.f(
      { ...ctx.restFrom(from, "working"), job2: { ...outOf, o: 1, s: 1 } },
      300,
      "out",
    ),
    ...ctx.travel(now, "job2", outOf, spot, 60, 700),
    // The stamp winds up, comes down, and lifts again.
    ctx.f({ [stamps.arm]: { r: (rest.r ?? 0) + 12 } }, 150, "out"),
    ctx.f({ [stamps.arm]: stamps.down }, 150, "in"),
    ctx.f({ [stamps.mark]: { o: 1, s: 1.25 }, job2: { s: 0.94 } }, 120, "out"),
    ctx.f({ [stamps.mark]: { s: 1 }, job2: { s: 1 }, [stamps.arm]: rest }, 250),
    // The twin fades, and the same receipt goes back.
    ctx.f({ receipt: { ...spot, o: 0, s: 0.6 } }, 0),
    ctx.f({ job2: { o: 0, s: 0.8 }, receipt: { o: 1, s: 1 } }, 300, "out"),
    ...ctx.travel(now, "receipt", spot, outOf, 70, 600),
    ctx.f(
      { ...fromKit.states.receiving, receipt: { o: 0, s: 0.5 } },
      300,
      "in",
    ),
    ctx.f(ctx.restFrom(from, "receiving"), 200),
  ];
};

/**
 * broadcast: the job leaves the station it is in as a pulse, and goes up
 * to this one. It pulses, and the pulse splits to the one or two
 * stations the beat names, which light.
 */
const broadcast = (beat: RestBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const from = ctx.placeOf(beat.from ?? now.station);
  const targets = (beat.to ?? []).map((id) => ctx.placeOf(id));
  if (targets.length < 1 || targets.length > 2) {
    throw new Error("Word goes to one or two stations.");
  }
  const outOf = ctx.point(from, "out");
  const tip = ctx.point(at, "in");
  const lo = Math.min(at.left, ...targets.map((one) => one.left)) - 15;
  const hi =
    Math.max(
      at.left + at.width,
      ...targets.map((one) => one.left + one.width),
    ) + 15;
  const base = ctx.shotAt(at);
  const shot: Change = {
    dx: (lo + hi) / 2,
    dy: base.dy,
    s: Math.max(hi - lo, base.s ?? ctx.CLOSE.width),
    sx: base.sx,
  };
  const riders = ["job", "pulse2"];
  const ends = targets.map((one) => ctx.point(one, "in"));
  const mids = ends.map((end) => ({
    dx: (tip.dx + end.dx) / 2,
    dy: Math.min(tip.dy, end.dy) - 60,
  }));
  const along = (spots: Offset[], more: Change = {}) =>
    Object.fromEntries(
      spots.map((spot, index) => [riders[index], { ...spot, ...more }]),
    );
  return [
    ctx.f(
      {
        ...ctx.kitOf(from).states.sending,
        job: { ...outOf, o: 1, s: 1 },
        [ctx.formOf(now)]: { o: 0 },
        pulse: { o: 1 },
      },
      300,
      "out",
    ),
    // A low arc, so the pulse's ring stays clear of the top of the shot.
    ...ctx.travel(now, "job", outOf, tip, 40, 700, {
      camera: shot,
      with: ctx.restFrom(from, "sending"),
    }),
    ctx.f(
      { ...kit.states.receiving, pulse2: { ...tip, o: 0, s: 1 } },
      200,
      "out",
    ),
    ...(kit.motion?.working ?? []),
    ctx.f(
      {
        ...ctx.restFrom(at, "receiving"),
        ...along(mids.slice(0, 1)),
        ...along(mids.slice(1), { o: 1 }),
      },
      350,
      "out",
    ),
    ctx.f(along(ends), 350, "in"),
    ctx.f(
      {
        ...targets.reduce<Record<string, Change>>(
          (all, one) => ({ ...all, ...ctx.kitOf(one).states.receiving }),
          {},
        ),
        job: { o: 0, s: 0.6 },
        pulse2: { o: 0, s: 0.6 },
      },
      300,
      "out",
    ),
    ctx.f(ctx.restFrom(at, "working"), 200),
  ];
};

/** wait, at a station with a tray: the job sits in it, and its clock runs. */
const waitInTray = (beat: RestBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  if (!hasTray(kit)) return [];
  const tray = kit.tray;
  const spot = ctx.to(at.x + tray.at.x, tray.at.y);
  return [
    ...ctx.travel(now, "job", ctx.jobOf(now), spot, 70, 900, {
      camera: ctx.shotAt(at),
    }),
    ctx.f({ job: { dy: spot.dy + 6, s: 0.97 } }, 150, "out"),
    ctx.f({ job: { dy: spot.dy, s: 1 } }, 150),
    ctx.f(kit.states.failed, 300, "out"),
    ...tray.clock,
  ];
};

/**
 * refuse, at a station with a cut-out: its arm tugs and stays down. The
 * job becomes the card that says why, and goes back where it came from.
 */
const turnBack = (beat: RestBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from ?? ctx.first.id);
  const here = ctx.jobOf(now);
  const home = ctx.point(from, "out");
  return [
    ctx.f(
      {
        camera: ctx.pairShot(from, at),
        ...tugOf(at, "sending", 0.08, ctx),
      },
      600,
      "inOut",
    ),
    ctx.f(
      {
        ...ctx.restFrom(at, "sending"),
        [ctx.formOf(now)]: { o: 0 },
        [beat.form ?? ctx.forms.at(-1) ?? ""]: { o: 1 },
        job: { s: 1.1 },
      },
      300,
      "out",
    ),
    ctx.f({ job: { s: 1 } }, 150),
    ...ctx.travel(now, "job", here, home, 80, 800),
    ctx.f(
      { ...ctx.kitOf(from).states.receiving, job: { s: 1.06 } },
      300,
      "out",
    ),
    ctx.f({ ...ctx.restFrom(from, "receiving"), job: { s: 1 } }, 200),
  ];
};

export const VERBS: Record<string, JobVerb<RestBeat>> = {
  fit,
  broadcast: {
    frames: broadcast,
    also: (beat) => [...(beat.to ?? [])],
  },
  deliver: (beat, now, ctx) =>
    sendsNear(beat, now, ctx) ? deliver(beat, now, ctx) : ctx.base(beat, now),
  stamp: {
    frames: (beat, now, ctx) =>
      isAt(beat, ctx, isGate) ? stampTwin(beat, now, ctx) : ctx.base(beat, now),
    also: (beat, ctx) =>
      beat.from === undefined ? ctx.baseAlso(beat) : [beat.from],
  },
  wait: (beat, now, ctx) =>
    isAt(beat, ctx, hasTray) ? waitInTray(beat, now, ctx) : ctx.base(beat, now),
  refuse: {
    frames: (beat, now, ctx) =>
      isAt(beat, ctx, isGate) ? turnBack(beat, now, ctx) : ctx.base(beat, now),
    // At a cut-out, nothing changes at once: the shot comes with the tug.
    pose: (beat, _now, ctx) =>
      isAt(beat, ctx, isGate) ? undefined : ctx.basePose(beat),
    also: (beat, ctx) =>
      beat.from === undefined ? ctx.baseAlso(beat) : [beat.from],
  },
};
