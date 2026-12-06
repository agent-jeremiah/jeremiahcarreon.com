// The eBay store agent's own verbs. Reply is a verb only it uses. Its
// other four change a shared verb for its own objects, and hand every
// other beat back to the shared verb, which ctx.base plays:
//
// - pick, from a station's stock: a box off the shelf.
// - send, on a station of the cast: the box rides the belt out.
// - ask, by way of the agent: the refund goes to a person's desk.
// - refuse, at a station with no lock: the second order is told no.
//
// Each was in src/kit/script.ts before the job had its own folder. They
// are the same code, on ctx, so the scene is the same value for value.

import type { JobVerb, Now, ScriptBeat, VerbContext } from "../../kit/script";
import type { Frame } from "../../lib/stage";

/** A beat of this job's script. Reply reads one field of its own. */
export interface EbayBeat extends ScriptBeat {
  /** For reply: the form that goes back. */
  back?: string;
}

/**
 * pick, from a station's stock: the job travels to the agent, the agent
 * looks at the stock, one item lights and crosses into its hands, and
 * the job becomes that item.
 */
const pickFrom = (beat: EbayBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from);
  const kit = ctx.kitOf(at);
  const item = ctx.remaining(now, from).at(0);
  if (item === undefined) throw new Error(`${from.id} has nothing left.`);
  const hands = ctx.point(at, "out");
  const landing = ctx.point(at, "in");
  const look = (from.x < at.x ? kit.looks?.left : kit.looks?.right) ?? {};
  const glow = `${item.part}-glow`;
  const crossing = {
    dx: at.x + kit.points.out.x - (from.x + item.x),
    dy: kit.points.out.y - item.y,
  };
  return [
    ...ctx.travel(now, "job", ctx.jobOf(now), landing, 70, 900, {
      camera: ctx.pairShot(from, at),
    }),
    ctx.f(kit.states.receiving, 250, "out"),
    ctx.f(look, 300),
    ctx.f({ [glow]: { o: 1 }, [item.part]: { s: 1.08 } }, 250, "out"),
    ...ctx.arc(
      item.part,
      { dx: 0, dy: 0 },
      crossing,
      60,
      700,
      kit.states.working,
    ),
    ctx.f(
      {
        [glow]: { o: 0 },
        [item.part]: { s: 1 },
        ...ctx.restFrom(at, "working"),
        ...kit.looks?.down,
      },
      150,
    ),
    ...ctx.arc("job", landing, hands, 30, 400, {
      [item.part]: { o: 0 },
      [ctx.formOf(now)]: { o: 0 },
      [beat.form ?? ctx.forms.at(1) ?? ""]: { o: 1 },
    }),
  ];
};

/**
 * send, on a station: the job passes the beat's station, which works on
 * it and puts its marks on it, then rides the other one out.
 */
const sendOn = (beat: EbayBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const out = ctx.placeOf(beat.way);
  const kit = ctx.kitOf(at);
  const rides = ctx.kitOf(out);
  const stand = ctx.point(at, "in");
  const above = { dx: stand.dx, dy: stand.dy - 70 };
  return [
    ...ctx.travel(now, "job", ctx.jobOf(now), above, 60, 700, {
      camera: ctx.pairShot(at, out),
    }),
    ctx.f(kit.states.working, 300, "out"),
    ctx.f(
      {
        ...kit.states.sending,
        ...ctx.each(kit.marks ?? [], () => ({ o: 1 })),
        job: { ...stand, s: 0.94 },
      },
      200,
      "in",
    ),
    ctx.f({ ...ctx.restFrom(at, "working"), job: { s: 1 } }, 100),
    ...ctx.arc("job", stand, ctx.point(out, "in"), 50, 500),
    ctx.f({ ...rides.ride, job: ctx.point(out, "out") }, 800, "linear"),
    ctx.f(
      {
        ...rides.states.receiving,
        ...ctx.restFrom(at, "sending"),
        job: { o: 0, s: 0.8 },
      },
      250,
      "out",
    ),
  ];
};

/**
 * reply: a message leaves a station and crosses to the agent. The agent
 * reads it, it turns into the reply, and the reply goes back.
 */
const reply = (beat: EbayBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from ?? ctx.first.id);
  const kit = ctx.kitOf(at);
  const form = beat.form ?? "";
  const back = beat.back ?? form;
  const out = ctx.point(from, "out");
  const landing = ctx.point(at, "in");
  return [
    ctx.sendFrom(now, from, form),
    ...ctx.travel(now, "job", out, landing, 70, 750, {
      camera: ctx.shotAt(at),
      with: ctx.restFrom(from, "sending"),
    }),
    ctx.f(kit.states.receiving, 150),
    ctx.f(kit.looks?.left ?? {}, 120),
    ctx.f(kit.looks?.right ?? {}, 120),
    ctx.f(
      {
        [form]: { o: 0 },
        [back]: { o: 1 },
        job: { s: 1.12 },
        ...kit.states.working,
      },
      250,
      "out",
    ),
    ctx.f({ ...ctx.restFrom(at, "working"), job: { s: 1 } }, 150),
    ...ctx.travel(now, "job", landing, ctx.point(from, "in"), 70, 750, {
      with: kit.looks?.left,
    }),
    ctx.f(
      { ...ctx.kitOf(from).states.receiving, job: { o: 0, s: 0.6 } },
      250,
      "out",
    ),
    ctx.f(ctx.restFrom(from, "receiving"), 200),
  ];
};

/**
 * ask, at a person's station: the job comes from a station, stops at the
 * agent, which looks up, and goes on to the person, who acts on it and
 * puts their mark on it.
 */
const askPerson = (beat: EbayBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const from = ctx.placeOf(beat.from ?? now.station);
  const frames: Frame[] = [];
  let start = ctx.jobOf(now);
  if (beat.form !== undefined) {
    start = ctx.point(from, "out");
    frames.push(ctx.sendFrom(now, from, beat.form));
  }
  if (beat.via !== undefined) {
    const via = ctx.placeOf(beat.via);
    const viaKit = ctx.kitOf(via);
    const stop = ctx.point(via, "in");
    frames.push(
      ...ctx.travel(now, "job", start, stop, 70, 800, {
        camera: ctx.shotAt(via),
        with: ctx.restFrom(from, "sending"),
      }),
      // The agent stops. This one is not its to decide.
      ctx.f(viaKit.states.failed, 300, "out"),
    );
    frames.push(
      ...ctx.travel(now, "job", stop, ctx.point(at, "in"), 60, 900, {
        camera: ctx.shotAt(at),
        with: { ...ctx.restFrom(via, "failed"), ...viaKit.looks?.right },
      }),
    );
  } else {
    frames.push(
      ...ctx.travel(now, "job", start, ctx.point(at, "in"), 60, 900, {
        camera: ctx.shotAt(at),
      }),
    );
  }
  frames.push(
    ctx.f({ ...kit.states.receiving, ...kit.states.working }, 250, "in"),
    ctx.f(
      { ...ctx.each(kit.marks ?? [], () => ({ o: 1 })), job: { s: 0.95 } },
      100,
    ),
    ctx.f(
      {
        ...ctx.restFrom(at, "working"),
        ...ctx.restFrom(at, "receiving"),
        job: { s: 1 },
      },
      300,
      "out",
    ),
  );
  return frames;
};

/**
 * refuse, at a station with no barrier: the second job that waits is
 * told no, shakes, and goes back. The station shows it is out, and its
 * last stock goes.
 */
const refuseSecond = (beat: EbayBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const items = ctx.remaining(now, at).map((item) => item.part);
  const second = ctx.jobOf(now, "job2");
  const home = ctx.point(at, "out");
  const back = { dx: home.dx + ctx.TWIN.dx, dy: home.dy + ctx.TWIN.dy };
  return [
    ctx.f({ "sold-out": { o: 1, s: 1 } }, 300, "out"),
    ctx.f({ job2: { r: -8 } }, 100),
    ctx.f({ job2: { r: 8 } }, 100),
    ctx.f({ job2: { r: -5 } }, 100),
    ctx.f({ job2: { r: 0 } }, 100),
    ...ctx.travel(now, "job2", second, back, 40, 900, {
      camera: ctx.shotAt(at),
    }),
    ctx.f(
      { ...kit.states.failed, ...ctx.each(items, () => ({ s: 1.25 })) },
      250,
      "out",
    ),
    ctx.f(
      ctx.each(items, () => ({ o: 0, s: 0.4 })),
      250,
      "in",
    ),
    ctx.f({ "sold-out": { s: 1.08 } }, 150),
    ctx.f({ "sold-out": { s: 1 } }, 150),
  ];
};

/** Whether a send rides out on a station of the cast. */
const onStation = (beat: EbayBeat, ctx: VerbContext) =>
  ctx.places.some((one) => one.id === beat.way);

export const VERBS: Record<string, JobVerb<EbayBeat>> = {
  reply: {
    frames: reply,
    also: (beat) => (beat.from === undefined ? [] : [beat.from]),
  },
  pick: {
    frames: (beat, now, ctx) =>
      beat.from === undefined ? ctx.base(beat, now) : pickFrom(beat, now, ctx),
    also: (beat, ctx) =>
      beat.from === undefined ? ctx.baseAlso(beat) : [beat.from],
  },
  send: {
    frames: (beat, now, ctx) =>
      onStation(beat, ctx) ? sendOn(beat, now, ctx) : ctx.base(beat, now),
    also: (beat, ctx) =>
      onStation(beat, ctx) ? [beat.way ?? ""] : ctx.baseAlso(beat),
  },
  ask: {
    frames: (beat, now, ctx) =>
      beat.from !== undefined || beat.via !== undefined
        ? askPerson(beat, now, ctx)
        : ctx.base(beat, now),

    also: (beat, ctx) =>
      beat.via === undefined ? ctx.baseAlso(beat) : [beat.via],
  },
  refuse: (beat, now, ctx) => {
    // At a station with no lock, the second order that waits is told no.
    const at = beat.at === undefined ? undefined : ctx.placeOf(beat.at);
    return at !== undefined && !Object.hasOwn(ctx.kitOf(at).parts, "lock")
      ? refuseSecond(beat, now, ctx)
      : ctx.base(beat, now);
  },
};
