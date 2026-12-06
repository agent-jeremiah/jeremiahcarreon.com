// The data warehouse job's own verbs: flow, clean, shelve, index, chat,
// and cite. No other job uses them, and they change no shared verb. Each
// reads only the contract of a station's kit object, so it need not name
// the object.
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
import { CARDS, CRATES, kitOf, storeOf, THREADS } from "./objects";

/** A beat of this job's script. Chat and cite read one field of their own. */
export interface WarehouseBeat extends ScriptBeat {
  /** For chat and cite: the message a window shows. */
  says?: string;
}

/** The job's items, such as three crates, and the card that indexes each. */
const items: readonly string[] = CRATES;
const cards = CARDS;
const threads = THREADS;
/** The top of an arc from one place to another. */
const topOf = (a: Offset, b: Offset, lift: number): Offset => ({
  dx: (a.dx + b.dx) / 2,
  dy: Math.min(a.dy, b.dy) - lift,
});
/**
 * Items cross one after another, each on its own arc: as one lands, the
 * next tops its arc. With one frame more than there are items.
 */
const stagger = (
  ctx: VerbContext,
  moves: { part: string; from: Offset; dest: Offset }[],
  lift: number,
  duration: number,
): Frame[] =>
  Array.from({ length: moves.length + 1 }, (_, at) => {
    const pose: Record<string, Change> = {};
    const landing = moves.at(at - 1);
    const rising = moves.at(at);
    if (at > 0 && landing !== undefined) pose[landing.part] = landing.dest;
    if (at < moves.length && rising !== undefined) {
      pose[rising.part] = topOf(rising.from, rising.dest, lift);
    }
    const ease = at === 0 ? "out" : at === moves.length ? "in" : "inOut";
    return ctx.f(pose, duration, ease);
  });
/** A shot from a station's shelves to the right edge of another. */
const shelvesTo = (store: Place, upTo: number, parts: string[]): Change => {
  const kit = kitOf(store);
  const xs = (kit.racks ?? [])
    .filter((_, at) => parts.includes(items[at] ?? ""))
    .map((rack) => store.x + rack.x);
  const lo = Math.min(...xs) - 60;
  return { dx: (lo + upTo) / 2, dy: 430, s: upTo - lo, sx: 480 };
};

/**
 * flow: the station's windows light, and an item comes out at the top
 * of each of its lanes and rolls down it.
 */
const flow = (beat: WarehouseBeat, _now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at);
  const lanes = kit.lanes ?? [];
  /** Where an item stops, at the bottom of its lane. */
  const end = (index: number): Offset => {
    const one = lanes.at(index);
    return one === undefined
      ? { dx: 0, dy: 0 }
      : ctx.to(at.x + one.to.x, one.to.y);
  };
  return [
    ctx.f({ camera: ctx.shotAt(at), ...kit.states.receiving }, 600, "inOut"),
    ...(kit.motion?.working ?? []),
    // Out of the hatch at the top of its pipe, each one pops.
    ctx.f(
      { ...kit.states.sending, ...ctx.each(items, () => ({ o: 1, s: 1.1 })) },
      300,
      "out",
    ),
    ctx.f(
      ctx.each(items, () => ({ s: 1 })),
      150,
    ),
    // Down the pipes they roll, faster as they go.
    ctx.f(ctx.each(items, end), 700, "in"),
    // Each bumps against the end of its pipe, and settles.
    ctx.f(
      {
        ...ctx.each(items, (index) => ({ dx: end(index).dx - 6 })),
      },
      120,
      "out",
    ),
    ctx.f(
      {
        ...ctx.each(items, end),
        ...ctx.restFrom(at, "sending"),
        ...ctx.restFrom(at, "receiving"),
      },
      130,
    ),
  ];
};

/**
 * clean: the items drop into line at the station, and ride through it
 * under its spray. Each takes the clean shape as it passes the middle.
 */
const clean = (beat: WarehouseBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at);
  const queue = kit.queue ?? [];
  const spot = (index: number, shift: number): Offset => {
    const one = queue.at(index);
    return one === undefined
      ? { dx: 0, dy: 0 }
      : ctx.to(at.x + one.x + shift, one.y);
  };
  const row = (shift: number) => ctx.each(items, (index) => spot(index, shift));
  const lifts = [70, 50, 30];
  const frames: Frame[] = [
    ctx.f({ camera: ctx.shotAt(at), ...kit.states.receiving }, 500, "inOut"),
    // Off the ends of the pipes, and into line on the belt.
    ctx.f(
      ctx.each(items, (index) => ({
        ...topOf(
          ctx.jobOf(now, items[index] ?? ""),
          spot(index, 0),
          lifts[index] ?? 30,
        ),
        r: 0,
      })),
      250,
      "out",
    ),
    ctx.f(row(0), 250, "in"),
    ctx.f(kit.states.working, 250, "out"),
  ];
  // The row rides through. Each item changes as it passes the middle.
  const through = kit.through ?? 0;
  const passes = queue.map((one) => -one.x).filter((one) => one > 0);
  let shift = 0;
  for (const [index, pass] of [...passes, through].entries()) {
    const ride = Math.round((pass - shift) * 4.5);
    shift = pass;
    frames.push(
      ctx.f({ ...row(shift), ...kit.ride }, ride, "linear"),
      // The marks repeat, so they go back with no jump to see.
      ctx.f(
        Object.fromEntries(
          Object.keys(kit.ride ?? {}).map((name) => [
            name,
            { dx: kit.parts[name].dx ?? 0 },
          ]),
        ),
        0,
      ),
    );
    const item = items.at(index);
    if (index < passes.length && item !== undefined) {
      frames.push(
        ctx.f(
          {
            [`${item}-raw`]: { o: 0 },
            [`${item}-clean`]: { o: 1 },
            [item]: { s: 1.12 },
            ...(index > 0 ? { [items[index - 1] ?? ""]: { s: 1 } } : {}),
          },
          120,
          "out",
        ),
      );
    }
  }
  frames.push(
    ctx.f(
      {
        ...ctx.each(items, () => ({ s: 1 })),
        ...ctx.restFrom(at, "working"),
        ...ctx.restFrom(at, "receiving"),
      },
      300,
    ),
  );
  return frames;
};

/** shelve: the items cross one after another, each to its own shelf. */
const shelve = (beat: WarehouseBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at);
  const racks = kit.racks ?? [];
  const moves = items.map((part, index) => {
    const rack = racks.at(index);
    return {
      part,
      from: ctx.jobOf(now, part),
      dest:
        rack === undefined
          ? ctx.jobOf(now, part)
          : ctx.to(at.x + rack.x, rack.y),
    };
  });
  const arcs = stagger(ctx, moves, 90, 400);
  const firstArc = arcs.at(0);
  if (firstArc !== undefined) {
    arcs[0] = {
      ...firstArc,
      pose: { ...firstArc.pose, camera: ctx.shotAt(at) },
    };
  }
  return [
    ctx.f(kit.states.receiving, 500, "inOut"),
    // A small crouch before the hop.
    ctx.f(
      ctx.each(items, () => ({ s: 0.92 })),
      150,
      "out",
    ),
    ctx.f(
      ctx.each(items, () => ({ s: 1 })),
      0,
    ),
    ...arcs,
    // Each settles on its shelf.
    ctx.f(
      { ...ctx.each(items, () => ({ s: 1.08 })), ...kit.states.working },
      150,
      "out",
    ),
    ctx.f(
      {
        ...ctx.each(items, () => ({ s: 1 })),
        ...ctx.restFrom(at, "working"),
        ...ctx.restFrom(at, "receiving"),
      },
      250,
    ),
  ];
};

/**
 * index: a card lifts off each item where it is stored, and crosses into
 * its drawer at this station. The drawers shut, and a thread draws from
 * each drawer back to its item's shelf.
 */
const index = (beat: WarehouseBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at);
  const from = ctx.placeOf(beat.from);
  const drawers = kit.drawers ?? [];
  const lifted = (part: string) => {
    const here = ctx.jobOf(now, part);
    return { dx: here.dx, dy: here.dy - 50 };
  };
  const moves = cards.map((card, at2) => {
    const drawer = drawers.at(at2);
    return {
      part: card,
      from: lifted(card),
      dest:
        drawer === undefined
          ? lifted(card)
          : ctx.to(at.x + drawer.in.x, drawer.in.y),
    };
  });
  const right = at.left + at.width + 20;
  return [
    ctx.f(
      {
        camera: shelvesTo(from, right, [...items]),
        ...kit.states.receiving,
        ...kitOf(from).states.working,
      },
      450,
      "inOut",
    ),
    // A card lifts off each item.
    ctx.f(
      ctx.each(cards, (at2) => ({ ...lifted(cards[at2] ?? ""), o: 1, s: 1 })),
      300,
      "out",
    ),
    ...stagger(ctx, moves, 70, 300),
    // Into its drawer each one goes, and the drawer's label shows it.
    ctx.f(
      {
        ...ctx.each(cards, () => ({ o: 0, s: 0.6 })),
        ...ctx.each(
          drawers.map((one) => one.card),
          () => ({ o: 1 }),
        ),
      },
      200,
      "in",
    ),
    // The drawers shut, and the threads draw back to the shelves.
    ctx.f(
      {
        ...ctx.restFrom(at, "receiving"),
        ...ctx.restFrom(from, "working"),
        ...ctx.each(threads, () => ({ d: 1 })),
      },
      500,
      "inOut",
    ),
    ctx.f(kit.states.working, 150, "out"),
    ctx.f(ctx.restFrom(at, "working"), 150),
  ];
};

/**
 * chat: a window shows a message, such as someone's question. The job
 * leaves the message, and crosses to the agent, who looks at it.
 */
const chat = (beat: WarehouseBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at);
  const from = ctx.placeOf(beat.from);
  const window = kitOf(from);
  const says = window.says ?? {};
  const shown = says[beat.says ?? ""] ?? "";
  const others = Object.values(says).filter((one) => one !== shown);
  const out = ctx.point(from, "out");
  const look = kit.watching ?? [];
  return [
    ctx.f(
      { camera: ctx.shotAt(from), ...window.states.receiving },
      500,
      "inOut",
    ),
    ctx.f(
      { [shown]: { o: 1, s: 1 }, ...ctx.each(others, () => ({ o: 0 })) },
      300,
      "out",
    ),
    ctx.hold(400),
    // The question, small, comes out of its bubble.
    ctx.f(
      { job: { ...out, o: 0, s: 0.4 }, question: { o: 1 }, answer: { o: 0 } },
      0,
    ),
    ctx.f({ job: { o: 1, s: 1 }, ...look[0] }, 250, "out"),
    ...ctx.travel(now, "job", out, ctx.point(at, "in"), 80, 800, {
      camera: ctx.shotAt(at),
      with: { ...ctx.restFrom(from, "receiving"), ...look[1] },
    }),
    ctx.f({ ...kit.states.receiving, ...look[2] }, 250, "out"),
    ctx.f(ctx.restFrom(at, "receiving"), 250),
  ];
};

/**
 * cite: the agent opens a station's drawers for cards on the question.
 * With cards: their threads light back to the shelves, the cards cross to
 * the agent, and the answer goes to the window with a tag for each. With
 * none: the agent finds no card, shakes its head, and the window says so.
 */
const cite = (beat: WarehouseBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = kitOf(at);
  const from = ctx.placeOf(beat.from);
  const shelf = kitOf(from);
  const via = ctx.placeOf(beat.via);
  const agentKit = kitOf(via);
  const says = kit.says ?? {};
  const shown = says[beat.says ?? ""] ?? "";
  const tags = kit.tags ?? [];
  const drawers = shelf.drawers ?? [];
  const take = beat.take ?? 0;
  const held = ctx.jobOf(now);
  const answer: Frame[] = [
    ...ctx.travel(now, "job", held, ctx.point(at, "in"), 80, 700, {
      camera: ctx.shotAt(at),
      with: { ...agentKit.looks?.right },
    }),
    ctx.f(
      {
        job: { o: 0, s: 0.6 },
        [shown]: { o: 1, s: 1 },
        ...kit.states.receiving,
      },
      300,
      "out",
    ),
  ];
  if (take === 0) {
    const all = drawers.map((one) => one.part);
    return [
      ctx.f(
        { camera: ctx.pairShot(from, via), ...agentKit.looks?.left },
        450,
        "inOut",
      ),
      ctx.f(
        { ...ctx.each(all, () => ({ dx: -46 })), ...shelf.states.working },
        250,
        "out",
      ),
      // It looks into each drawer, and finds no card.
      ctx.f({ pupils: { dx: -22, dy: 8 } }, 250),
      // It shakes its head.
      ctx.f({ pupils: { dx: -14, dy: 0 }, ...shelf.states.failed }, 120),
      ctx.f({ pupils: { dx: 14 } }, 120),
      ctx.f({ pupils: { dx: -10 } }, 120),
      ctx.f({ pupils: { dx: 10 } }, 120),
      ctx.f(
        {
          pupils: { dx: 0, dy: 0 },
          ...ctx.each(all, () => ({ dx: 0 })),
          ...ctx.restFrom(from, "working"),
        },
        250,
      ),
      // What it has is a reply that it has nothing.
      ctx.f(
        { question: { o: 0 }, answer: { o: 1 }, job: { s: 1.15 } },
        200,
        "out",
      ),
      ...answer,
      ctx.f(ctx.restFrom(at, "receiving"), 150),
    ];
  }
  // The cards nearest the top go first.
  const picked = [...cards.keys()].reverse().slice(0, take);
  const pulled = picked.map((one) => cards[one] ?? "");
  const opened = picked.map((one) => drawers[one]?.part ?? "");
  const lit = picked.map((one) => `${threads[one] ?? ""}-lit`);
  const rise = (one: number): Offset => {
    const drawer = drawers.at(one);
    return drawer === undefined
      ? held
      : ctx.to(from.x + drawer.in.x - 46, drawer.in.y - 40);
  };
  const store = storeOf(ctx.places);
  const link =
    store === undefined
      ? ctx.pairShot(from, via)
      : shelvesTo(
          store,
          via.x + 20,
          picked.map((one) => items[one] ?? ""),
        );
  return [
    ctx.f({ camera: link, ...agentKit.looks?.left }, 450, "inOut"),
    ctx.f(
      { ...ctx.each(opened, () => ({ dx: -46 })), ...shelf.states.working },
      200,
      "out",
    ),
    // The cards rise out of their drawers, and their threads light.
    ctx.f(
      {
        ...Object.fromEntries(
          picked.map((one) => [cards[one] ?? "", { ...rise(one), o: 1, s: 1 }]),
        ),
        ...ctx.each(lit, () => ({ o: 1 })),
      },
      300,
      "out",
    ),
    // They cross to the agent, which reaches for them.
    ctx.f(
      {
        camera: ctx.pairShot(from, via),
        ...Object.fromEntries(
          picked.map((one, order) => [
            cards[one] ?? "",
            topOf(rise(one), held, 60 + order * 20),
          ]),
        ),
      },
      300,
      "out",
    ),
    ctx.f(
      {
        ...Object.fromEntries(
          picked.map((one, order) => [
            cards[one] ?? "",
            { dx: held.dx + order * 12, dy: held.dy - order * 12 },
          ]),
        ),
        ...ctx.each(opened, () => ({ dx: 0 })),
        ...ctx.restFrom(from, "working"),
        ...agentKit.states.working,
      },
      300,
      "in",
    ),
    // The cards go into the answer.
    ctx.f(
      {
        ...ctx.each(pulled, () => ({ o: 0, s: 0.6 })),
        question: { o: 0 },
        answer: { o: 1 },
        job: { s: 1.15 },
        ...ctx.restFrom(via, "working"),
      },
      200,
      "out",
    ),
    ...answer,
    // Its tags pop, one for each card.
    ctx.f(
      ctx.each(tags, () => ({ s: 1.15 })),
      150,
      "out",
    ),
    ctx.f(
      { ...ctx.each(tags, () => ({ s: 1 })), ...ctx.restFrom(at, "receiving") },
      150,
    ),
  ];
};

export const VERBS: Record<string, JobVerb<WarehouseBeat>> = {
  flow,
  clean,
  shelve,
  index: {
    frames: index,
    also: (beat) => (beat.from === undefined ? [] : [beat.from]),
  },
  chat: {
    frames: chat,
    also: (beat) => (beat.from === undefined ? [] : [beat.from]),
  },
  cite: {
    frames: cite,
    also: (beat) => [beat.from, beat.via].filter((one) => one !== undefined),
  },
};
