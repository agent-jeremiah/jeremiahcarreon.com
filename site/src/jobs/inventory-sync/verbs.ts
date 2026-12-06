// Inventory sync's own verbs. It has no robot: a hub of gears does the
// work. Sell, count, sync, and race are verbs only it uses. Its other two
// change a shared verb for its own objects, and hand every other beat
// back to the shared verb, which ctx.base plays:
//
// - wait, at a station with a clock: the update bounces off a channel
//   that is down, and waits in the tray.
// - retry, from a station with a clock: the update leaves the tray, and
//   lands.
//
// Its trouble starts at a later step than the one it plays from. Its
// first beat says so, in starts, and wait's pose cuts there at once.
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
import type { Change, Frame, Pose } from "../../lib/stage";
import { ownObject, type InventoryObject } from "./objects";

/** A beat of this job's script, with the fields only its verbs read. */
export interface InventoryBeat extends ScriptBeat {
  /** For sync: the other channels the new count goes to, besides this one. */
  to?: readonly string[];
  /** For race: the station whose hand reaches too, and comes away empty. */
  rival?: string;
  /**
   * For a trouble's first beat: the step whose start it picks up from,
   * when that is a later one than the trouble's own. The scene cuts there
   * at once, so its beats play on their own.
   */
  starts?: string;
}

/** How far above a station's way in the job hangs while it waits there. */
const HOVER = 90;
/** The pulses that go out with the job, one to each other channel. */
const SPARES = ["pulse2", "pulse3"] as const;

/** A station's object, with the fields only this job's objects have. */
const objectOf = (place: Place): InventoryObject | undefined =>
  ownObject(place.object);

/** What changes, part by part, from one set of poses to another. */
function changed(
  from: Record<string, Pose>,
  to: Record<string, Pose>,
  REST: Pose,
): Record<string, Change> {
  const out: Record<string, Change> = {};
  for (const [name, pose] of Object.entries(to)) {
    const was = Object.hasOwn(from, name) ? from[name] : REST;
    const keys = (Object.keys(pose) as (keyof Pose)[]).filter(
      (key) => pose[key] !== was[key],
    );
    if (keys.length > 0) {
      out[name] = Object.fromEntries(keys.map((key) => [key, pose[key]]));
    }
  }
  return out;
}

/** Two sets of changes as one, part by part. The second wins. */
function merged(
  first: Record<string, Change>,
  second: Record<string, Change> | undefined,
): Record<string, Change> {
  const out: Record<string, Change> = { ...first };
  for (const [name, change] of Object.entries(second ?? {})) {
    out[name] = { ...(out[name] ?? {}), ...change };
  }
  return out;
}

/** A station's gears, turned on from where they are by a share of a notch. */
const notched = (
  now: Now,
  place: Place,
  share: number,
): Record<string, Change> =>
  Object.fromEntries(
    Object.entries(objectOf(place)?.notch ?? {}).map(([name, turn]) => {
      const was = Object.hasOwn(now.poses, name) ? now.poses[name].r : 0;
      return [name, { r: Math.round((was + turn * share) * 10) / 10 }];
    }),
  );

/** The changes that put some of a station's parts back to rest. */
const backOf = (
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

/** A station's next item of stock, or a mistake if it has none. */
const nextOf = (now: Now, place: Place, ctx: VerbContext): string => {
  const item = ctx.remaining(now, place).at(0);
  if (item === undefined) throw new Error(`${place.id} has nothing left.`);
  return item.part;
};

/**
 * sell: a sale on a shop. Its bell rings, its door opens, and a ticket
 * pops out and crosses on an arc to this station, which takes it in.
 */
const sell = (beat: InventoryBeat, now: Now, ctx: VerbContext): Frame[] => {
  const { f } = ctx;
  const at = ctx.placeOf(beat.at);
  const shop = ctx.placeOf(beat.from);
  const kit = ctx.kitOf(at);
  const store = ctx.kitOf(shop);
  const door = ctx.point(shop, "out");
  const up = { dx: door.dx, dy: door.dy - 60 };
  const landing = ctx.point(at, "in");
  const inside =
    kit.takes === undefined ? landing : ctx.to(at.x + kit.takes.x, kit.takes.y);
  const form = beat.form ?? ctx.forms.at(0) ?? "";
  return [
    f({ camera: ctx.pairShot(at, shop) }, 400, "inOut"),
    f(store.states.working, 150, "out"),
    ...(store.motion?.working ?? []),
    f(store.states.sending, 200, "out"),
    // Out of the open door it comes, small at first.
    f(
      {
        job: { ...door, o: 1, s: 0.4 },
        [ctx.formOf(now)]: { o: 0 },
        [form]: { o: 1 },
      },
      0,
    ),
    f({ job: { ...up, s: 1 } }, 300, "out"),
    ...ctx.travel(now, "job", up, landing, 40, 700, {
      with: ctx.restFrom(shop, "sending"),
    }),
    f({ ...kit.states.receiving, job: { s: 0.9 } }, 250, "out"),
    f({ job: { ...inside, o: 0, s: 0.5 } }, 250, "in"),
    f(ctx.restFrom(at, "receiving"), 200),
  ];
};

/**
 * count: this station's gears turn a notch, and one item of the other
 * station's stock lights, lifts, and leaves. The count drops once, in
 * one place.
 */
const countDown = (
  beat: InventoryBeat,
  now: Now,
  ctx: VerbContext,
): Frame[] => {
  const { f } = ctx;
  const at = ctx.placeOf(beat.at);
  const shelf = ctx.placeOf(beat.from);
  const kit = ctx.kitOf(at);
  const item = nextOf(now, shelf, ctx);
  const glow = `${item}-glow`;
  return [
    f({ camera: ctx.pairShot(shelf, at), ...kit.states.working }, 600, "inOut"),
    // The gears turn a notch, a little past, and click back.
    f(notched(now, at, 1.15), 400, "out"),
    f(notched(now, at, 1), 200, "inOut"),
    f(
      {
        ...ctx.kitOf(shelf).states.receiving,
        [glow]: { o: 1 },
        [item]: { s: 1.08 },
      },
      250,
      "out",
    ),
    f({ [item]: { dx: 24, dy: -70, s: 1.1 } }, 300, "out"),
    f({ [item]: { dx: 90, dy: -130, o: 0, s: 0.6 } }, 300, "in"),
    f(
      {
        ...ctx.restFrom(at, "working"),
        ...ctx.restFrom(shelf, "receiving"),
        [glow]: { o: 0 },
      },
      400,
    ),
  ];
};

/**
 * sync: the new count leaves the sender as one pulse per channel. The
 * first channel's pulse lands first, and its stock loses one. The camera
 * goes on to the rest, which land the same way. The job is the pulse
 * for this station: it stops at its door, and the next beat says what
 * this station does with it.
 */
const sync = (beat: InventoryBeat, now: Now, ctx: VerbContext): Frame[] => {
  const { f, each } = ctx;
  const at = ctx.placeOf(beat.at);
  const from = ctx.placeOf(beat.from);
  const sender = ctx.kitOf(from);
  const channels = (beat.to ?? []).map((id) => ctx.placeOf(id));
  const firstChannel = channels.at(0);
  const lastChannel = channels.at(-1);
  if (
    firstChannel === undefined ||
    lastChannel === undefined ||
    channels.length > SPARES.length
  ) {
    throw new Error("A sync goes to one or two other channels.");
  }
  const spares = SPARES.slice(0, channels.length);
  const [spare, ...laterSpares] = spares;
  const later = channels.slice(1);
  const items = channels.map((place) => nextOf(now, place, ctx));
  const [item, ...laterItems] = items;
  const out = ctx.point(from, "out");
  const lifted = { dx: out.dx, dy: out.dy - 20 };
  const door = ctx.point(at, "in");
  const hover = { dx: door.dx, dy: door.dy - HOVER };
  const lands = channels.map((place) => ctx.point(place, "in"));
  const top = (dest: Offset, lift: number): Offset => ({
    dx: (lifted.dx + dest.dx) / 2,
    dy: Math.min(lifted.dy, dest.dy) - lift,
  });
  const laterOf = (change: (at: number) => Change) =>
    Object.fromEntries(laterSpares.map((name, at) => [name, change(at)]));
  const form = beat.form ?? ctx.forms.at(-1) ?? "";
  return [
    f(
      { camera: ctx.pairShot(from, firstChannel), ...sender.states.sending },
      350,
      "inOut",
    ),
    // Out of the top they come, small at first, and rise together.
    f(
      {
        job: { ...out, o: 1, s: 0.4 },
        [ctx.formOf(now)]: { o: 0 },
        [form]: { o: 1 },
        ...each(spares, () => ({ ...out, o: 1, s: 0.4 })),
      },
      0,
    ),
    f(
      {
        job: { ...lifted, s: 1 },
        ...each(spares, () => ({ ...lifted, s: 1 })),
      },
      300,
      "out",
    ),
    // The first channel's pulse lands, and its window loses one.
    f({ [spare]: top(lands[0] ?? lifted, 36) }, 250, "out"),
    f({ [spare]: lands[0] ?? lifted }, 250, "in"),
    f(
      {
        ...ctx.kitOf(firstChannel).states.receiving,
        [item]: { s: 1.25 },
        [spare]: { o: 0, s: 1.6 },
      },
      300,
      "out",
    ),
    // The rest set off, and the camera goes with them.
    f(
      {
        [item]: { o: 0, s: 0.4 },
        ...laterOf((at) => top(lands[at + 1] ?? lifted, 36)),
        job: top(hover, 36),
      },
      250,
      "out",
    ),
    // They land. The job stops at this station's door.
    f(
      {
        ...laterOf((at) => lands[at + 1] ?? lifted),
        job: hover,
        camera: ctx.pairShot(lastChannel, at),
      },
      500,
      "inOut",
    ),
    f(
      {
        ...later.reduce<Record<string, Change>>(
          (all, place) => ({ ...all, ...ctx.kitOf(place).states.receiving }),
          {},
        ),
        ...each(laterItems, () => ({ s: 1.25 })),
        ...laterOf(() => ({ o: 0, s: 1.6 })),
        ...ctx.restFrom(firstChannel, "receiving"),
      },
      300,
      "out",
    ),
    f(
      each(laterItems, () => ({ o: 0, s: 0.4 })),
      250,
      "in",
    ),
    f(
      {
        ...later.reduce<Record<string, Change>>(
          (all, place) => ({ ...all, ...ctx.restFrom(place, "receiving") }),
          {},
        ),
        ...ctx.restFrom(from, "sending"),
        job: { dy: hover.dy + 6 },
      },
      150,
    ),
    f({ job: { dy: hover.dy } }, 150),
  ];
};

/**
 * wait, at a station with a clock: the station the job waits at the
 * door of is down. Its shutters come down, the job bounces off, lands in
 * this tray, and the clock starts.
 */
const waitOnClock = (
  beat: InventoryBeat,
  now: Now,
  ctx: VerbContext,
): Frame[] => {
  const { f } = ctx;
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const clock = objectOf(at)?.clock;
  if (clock === undefined) throw new Error(`${at.id} has no clock.`);
  const down = ctx.placeOf(beat.from ?? now.station);
  const door = ctx.point(down, "in");
  const off = { dx: door.dx + 40, dy: door.dy - 30 };
  const tray = ctx.to(at.x + clock.at.x, clock.at.y);
  return [
    f({ camera: ctx.pairShot(down, at) }, 400, "inOut"),
    f(ctx.kitOf(down).states.failed, 300, "in"),
    f({ job: { ...door, s: 0.9 } }, 250, "in"),
    f({ job: { ...off, s: 1.1 } }, 150, "out"),
    ...ctx.arc("job", off, tray, 80, 700),
    f({ ...kit.states.receiving, job: { s: 0.85 } }, 250, "out"),
    f(clock.run, 600, "linear"),
  ];
};

/**
 * retry, from a station with a clock: the round arrow turns once, this
 * station comes back up, and the job leaves the tray on an arc and lands
 * here. It takes the update, and its stock loses one.
 */
const retryFromClock = (
  beat: InventoryBeat,
  now: Now,
  ctx: VerbContext,
): Frame[] => {
  const { f } = ctx;
  const at = ctx.placeOf(beat.at);
  const kit = ctx.kitOf(at);
  const tray = ctx.placeOf(beat.from);
  const clock = objectOf(tray)?.clock;
  if (clock === undefined) throw new Error(`${tray.id} has no clock.`);
  const item = ctx.remaining(now, at).at(0)?.part;
  const landing = ctx.point(at, "in");
  return [
    f(
      { camera: ctx.pairShot(at, tray), [clock.arrow]: { o: 1 } },
      400,
      "inOut",
    ),
    f({ [clock.arrow]: { r: 360 } }, 500, "inOut"),
    f(
      {
        ...ctx.restFrom(at, "failed"),
        ...backOf(tray, clock.run, ctx),
        ...ctx.restFrom(tray, "receiving"),
        [clock.arrow]: { o: 0 },
      },
      400,
      "out",
    ),
    ...ctx.arc("job", ctx.jobOf(now), landing, 70, 700, {
      [clock.arrow]: { r: 0 },
    }),
    f(
      {
        ...kit.states.receiving,
        ...(item === undefined ? {} : { [item]: { s: 1.25 } }),
        job: { o: 0, s: 1.6 },
      },
      300,
      "out",
    ),
    ...(item === undefined ? [] : [f({ [item]: { o: 0, s: 0.4 } }, 250, "in")]),
    f(ctx.restFrom(at, "receiving"), 300),
  ];
};

/**
 * race: two buyers reach for the last item at once, one at this station
 * and one at its rival. Each station's stock runs down to its last item
 * first. This one's hand gets it. The count drops everywhere, any gears
 * turn a notch, and the rival shows it has none left.
 */
const race = (beat: InventoryBeat, now: Now, ctx: VerbContext): Frame[] => {
  const { f, each } = ctx;
  const at = ctx.placeOf(beat.at);
  const rival = ctx.placeOf(beat.rival);
  const kit = ctx.kitOf(at);
  const mine = objectOf(at)?.reach;
  const theirs = objectOf(rival)?.reach;
  if (mine === undefined || theirs === undefined) {
    throw new Error("A race needs two stations with a hand.");
  }
  const extra = ctx.places.flatMap((place) =>
    ctx
      .remaining(now, place)
      .slice(0, -1)
      .map((one) => one.part),
  );
  const lastOf = (place: Place) => ctx.remaining(now, place).at(-1)?.part;
  const won = lastOf(at);
  if (won === undefined) throw new Error(`${at.id} has nothing left.`);
  const gone = ctx.places
    .filter((place) => place !== at)
    .map(lastOf)
    .filter((part): part is string => part !== undefined);
  const gears = ctx.places.reduce<Record<string, Change>>(
    (all, place) => ({ ...all, ...notched(now, place, 1) }),
    {},
  );
  return [
    f({ camera: ctx.pairShot(at, rival) }, 500, "inOut"),
    // Later that day: each count runs down to its last box.
    f(
      each(extra, () => ({ o: 0, s: 0.4 })),
      300,
      "inOut",
    ),
    // Both hands reach. This one is a moment ahead.
    f(
      {
        [mine.hand]: mine.to,
        [theirs.hand]: { ...theirs.to, dy: (theirs.to.dy ?? 0) + 50 },
      },
      400,
      "out",
    ),
    f(
      {
        [theirs.hand]: theirs.to,
        [won]: { s: 1.2 },
        ...kit.states.receiving,
      },
      200,
      "out",
    ),
    // It takes the box away. The count drops everywhere else.
    f(
      {
        ...backOf(at, { [mine.hand]: mine.to }, ctx),
        [won]: { dy: 140, o: 0, s: 0.7 },
        ...gears,
        ...each(gone, () => ({ s: 1.25 })),
      },
      350,
      "in",
    ),
    f(
      {
        ...each(gone, () => ({ o: 0, s: 0.4 })),
        ...ctx.restFrom(at, "receiving"),
      },
      250,
      "in",
    ),
    // The other hand finds none, and its window says so.
    f({ ...objectOf(rival)?.empty, [theirs.hand]: { r: -10 } }, 300, "out"),
    f({ [theirs.hand]: { r: 8 } }, 100),
    f({ [theirs.hand]: { r: 0 } }, 100),
    f(backOf(rival, { [theirs.hand]: theirs.to }, ctx), 350, "in"),
  ];
};

/** Whether a station of the cast has a clock. */
const hasClock = (id: string | undefined, ctx: VerbContext) =>
  id !== undefined && objectOf(ctx.placeOf(id))?.clock !== undefined;

/** Just the beat's from, the one other station it lights. */
const fromOnly = (beat: InventoryBeat) =>
  beat.from === undefined ? [] : [beat.from];

export const VERBS: Record<string, JobVerb<InventoryBeat>> = {
  sell: { frames: sell, also: fromOnly },
  count: { frames: countDown, also: fromOnly },
  // A sync lights the sender and the channel the camera ends on. A
  // channel left at the edge of the last shot would show half its plate.
  sync: {
    frames: sync,
    also: (beat) => [...fromOnly(beat), ...(beat.to ?? []).slice(-1)],
  },
  race: {
    frames: race,
    also: (beat) => (beat.rival === undefined ? [] : [beat.rival]),
  },
  wait: {
    // At a station with a clock: the job bounces off a channel that is
    // down, and waits in the tray.
    frames: (beat, now, ctx) =>
      hasClock(beat.at, ctx)
        ? waitOnClock(beat, now, ctx)
        : ctx.base(beat, now),
    // A trouble's first beat that starts at a later step cuts there at
    // once. The now it is given is where the trouble starts.
    pose: (beat, now, ctx) =>
      beat.starts === undefined
        ? ctx.basePose(beat)
        : merged(
            changed(now.poses, ctx.before(beat.starts).poses, ctx.REST),
            ctx.basePose(beat),
          ),
    also: (beat, ctx) =>
      beat.from === undefined ? ctx.baseAlso(beat) : [beat.from],
  },
  retry: {
    // From a station with a clock: the job leaves the tray, and lands.
    frames: (beat, now, ctx) =>
      hasClock(beat.from, ctx)
        ? retryFromClock(beat, now, ctx)
        : ctx.base(beat, now),
    also: (beat, ctx) =>
      beat.from === undefined ? ctx.baseAlso(beat) : [beat.from],
  },
};
