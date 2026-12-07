// The kit objects only the data warehouse job uses, with their full
// contract, and its job kind: crates of data, and then a question. The
// robot at its counter stays in the shared kit, src/kit/kit.ts, because
// other jobs use it too. Each object here is drawn by its own component
// in this folder, about its anchor, with its name on a plate under it.

import {
  KIT,
  type JobKindSpec,
  type KitObject,
  type Point,
} from "../../kit/kit";
import type { Place, VerbContext } from "../../kit/script";
import type { Change } from "../../lib/stage";

/** One path out of a station, such as a pipe that slopes down. */
export interface Lane {
  /** Where an item comes out, at the top of the path. */
  from: Point;
  /** Where it stops, at the bottom. */
  to: Point;
  /** How far it leans as it rides, in degrees. */
  tilt: number;
}

/** One drawer of a card catalog. */
export interface Drawer {
  /** The drawer's front. It slides out to receive. */
  part: string;
  /** The card in its label, which shows it holds a card. */
  card: string;
  /** Where a card goes in when it is open. */
  in: Point;
  /** Where a thread from it is tied, at its side. */
  tie: Point;
}

/** The sources: the paths a job's items leave it by, one per item, such as pipes. */
interface SourcesObject extends KitObject {
  lanes: readonly Lane[];
}

interface WashArchObject extends KitObject {
  /** Where a job's items line up to pass through it, front first. */
  queue: readonly Point[];
  /** How far the items ride as they pass through it. They change at its middle. */
  through: number;
}

interface WarehouseObject extends KitObject {
  /** Where it stores a job's items, one per item, such as shelves. */
  racks: readonly Point[];
}

interface CardCatalogObject extends KitObject {
  /** Its drawers, one per item, each with the card that shows it is filled. */
  drawers: readonly Drawer[];
}

interface ChatWindowObject extends KitObject {
  /** The messages it can show, by name, and the part that shows each. */
  says: Record<string, string>;
  /** The small tags an answer it shows carries. */
  tags: readonly string[];
}

/**
 * Any object of this job's kit, with the fields only its own objects
 * have. The verbs read them from a station's kit object, so they need not
 * name the object.
 */
export interface WarehouseKit extends KitObject {
  lanes?: readonly Lane[];
  queue?: readonly Point[];
  through?: number;
  racks?: readonly Point[];
  drawers?: readonly Drawer[];
  says?: Record<string, string>;
  tags?: readonly string[];
}

// The objects the data warehouse job added. Each is drawn about its
// anchor, in its own component, and stands its name on a plate under it.
const SOURCES = {
  name: "the data sources",
  role: "system",
  line: "Three small buildings that hold data, each signed with its name, such as Sales, Orders, and Support. A pipe slopes down from each one, and data leaves down it.",
  width: 540,
  anchor: 200,
  height: 338,
  points: { in: { x: -70, y: 285 }, out: { x: 340, y: 450 } },
  parts: {
    "src-light1": { o: 0.3 },
    "src-light2": { o: 0.3 },
    "src-light3": { o: 0.3 },
    "src-glow": { o: 0 },
    "src-hatch": { o: 0 },
    "src-red": { o: 0 },
  },
  states: {
    rest: {},
    // Something comes in: the windows glow.
    receiving: { "src-glow": { o: 1 } },
    // At work, every window is lit.
    working: {
      "src-light1": { o: 1 },
      "src-light2": { o: 1 },
      "src-light3": { o: 1 },
    },
    // The hatches at the top of the pipes open.
    sending: { "src-hatch": { o: 1 } },
    failed: { "src-red": { o: 1 } },
    dimmed: {
      "src-light1": { o: 0.1 },
      "src-light2": { o: 0.1 },
      "src-light3": { o: 0.1 },
    },
  },
  slots: ["source1", "source2", "source3"],
  shot: { dx: 70, dy: 430, s: 640, sx: 480 },
  motion: {
    // The windows light in turn, left to right.
    working: [
      { pose: { "src-light1": { o: 1 } }, duration: 150 },
      {
        pose: { "src-light1": { o: 0.3 }, "src-light2": { o: 1 } },
        duration: 150,
      },
      {
        pose: { "src-light2": { o: 0.3 }, "src-light3": { o: 1 } },
        duration: 150,
      },
      { pose: { "src-light3": { o: 0.3 } }, duration: 150 },
    ],
  },
  // A pipe from each building, the left one longest and least steep. An
  // item rides on top of its pipe, leaning with it.
  lanes: [
    { from: { x: -30, y: 251 }, to: { x: 300, y: 290 }, tilt: 7 },
    { from: { x: 100, y: 356 }, to: { x: 300, y: 404 }, tilt: 13 },
    { from: { x: 230, y: 466 }, to: { x: 300, y: 501 }, tilt: 27 },
  ],
} as const satisfies SourcesObject;

const WASH_ARCH = {
  name: "the wash arch",
  role: "agent",
  line: "A wash arch over a short belt. Things ride through it under a spray, and come out cleaned, all one shape.",
  width: 400,
  anchor: 200,
  height: 338,
  points: { in: { x: -170, y: 544 }, out: { x: 170, y: 544 } },
  parts: {
    "wash-light": { o: 0.3 },
    "wash-red": { o: 0 },
    "wash-glow": { o: 0 },
    spray: { o: 0 },
    "wash-belt": {},
  },
  states: {
    rest: {},
    // Its light comes on as things arrive.
    receiving: { "wash-light": { o: 1 } },
    // The spray runs, and the arch glows inside.
    working: { spray: { o: 1 }, "wash-glow": { o: 1 } },
    sending: { "wash-light": { o: 1 } },
    failed: { "wash-red": { o: 1 } },
    dimmed: { "wash-light": { o: 0.1 } },
  },
  slots: [],
  shot: { dx: 80, dy: 430, s: 640, sx: 480 },
  // The belt's marks run back under what rides it.
  ride: { "wash-belt": { dx: -28 } },
  // Three wait on the belt, left of the spray, the front one first.
  queue: [
    { x: -50, y: 544 },
    { x: -110, y: 544 },
    { x: -170, y: 544 },
  ],
  through: 220,
} as const satisfies WashArchObject;

const WAREHOUSE = {
  name: "the warehouse",
  role: "system",
  line: "A wide warehouse with its front open, so its shelves show. Things are stored on them, one on each shelf.",
  width: 440,
  anchor: 220,
  height: 364,
  points: { in: { x: -165, y: 452 }, out: { x: 165, y: 452 } },
  parts: {
    "ware-lamp": { o: 0.3 },
    "ware-glow": { o: 0 },
    "ware-red": { o: 0 },
  },
  states: {
    rest: {},
    // Its lamp comes on, and the shelves are lit.
    receiving: { "ware-lamp": { o: 1 }, "ware-glow": { o: 1 } },
    working: { "ware-lamp": { o: 1 } },
    sending: { "ware-glow": { o: 0.5 } },
    failed: { "ware-red": { o: 1 } },
    dimmed: { "ware-lamp": { o: 0.1 } },
  },
  slots: [],
  shot: { dx: -40, dy: 430, s: 640, sx: 480 },
  // One on each shelf, bottom to top, so threads to them never cross.
  racks: [
    { x: -80, y: 532 },
    { x: 0, y: 452 },
    { x: 80, y: 372 },
  ],
} as const satisfies WarehouseObject;

const CARD_CATALOG = {
  name: "the card catalog",
  role: "system",
  line: "A card catalog: a small cabinet of three drawers. A card for each thing stored goes in a drawer, tied by a thread to where the thing is.",
  width: 300,
  anchor: 150,
  height: 280,
  points: { in: { x: -90, y: 447 }, out: { x: 90, y: 447 } },
  parts: {
    "cat-drawer1": {},
    "cat-drawer2": {},
    "cat-drawer3": {},
    "cat-card1": { o: 0 },
    "cat-card2": { o: 0 },
    "cat-card3": { o: 0 },
    "cat-lamp": { o: 0.3 },
    "cat-red": { o: 0 },
  },
  states: {
    rest: {},
    // Its drawers slide out to take cards.
    receiving: {
      "cat-drawer1": { dx: -46 },
      "cat-drawer2": { dx: -46 },
      "cat-drawer3": { dx: -46 },
    },
    working: { "cat-lamp": { o: 1 } },
    sending: { "cat-lamp": { o: 0.6 } },
    failed: { "cat-red": { o: 1 } },
    dimmed: { "cat-lamp": { o: 0.1 } },
  },
  slots: [],
  shot: { dx: 0, dy: 430, s: 640, sx: 480 },
  // Drawer 1 is the bottom one, for the item on the bottom shelf.
  drawers: [
    {
      part: "cat-drawer1",
      card: "cat-card1",
      in: { x: -90, y: 499 },
      tie: { x: -100, y: 519 },
    },
    {
      part: "cat-drawer2",
      card: "cat-card2",
      in: { x: -90, y: 427 },
      tie: { x: -100, y: 447 },
    },
    {
      part: "cat-drawer3",
      card: "cat-card3",
      in: { x: -90, y: 355 },
      tie: { x: -100, y: 375 },
    },
  ],
} as const satisfies CardCatalogObject;

const CHAT_WINDOW = {
  name: "the chat window",
  role: "start",
  line: "A chat window on a stand. A person's question shows in a bubble, and the answer shows under it, with a small tag for each source it came from.",
  width: 480,
  anchor: 240,
  height: 424,
  // The question leaves from the person who asks it. The answer comes
  // in under it.
  points: { in: { x: -120, y: 440 }, out: { x: -50, y: 330 } },
  parts: {
    "chat-glow": { o: 0 },
    "chat-lamp": { o: 0.6 },
    "chat-red": { o: 0 },
    "chat-ask": { o: 0, s: 0.8 },
    "chat-ask2": { o: 0, s: 0.8 },
    "chat-answer": { o: 0, s: 0.8 },
    "chat-none": { o: 0, s: 0.8 },
    "chat-tag1": {},
    "chat-tag2": {},
  },
  states: {
    rest: {},
    // Something comes in: the screen glows.
    receiving: { "chat-glow": { o: 1 } },
    working: { "chat-glow": { o: 1 }, "chat-lamp": { o: 1 } },
    sending: { "chat-glow": { o: 0.5 } },
    failed: { "chat-red": { o: 1 } },
    dimmed: { "chat-lamp": { o: 0.1 } },
  },
  slots: ["ask", "ask2", "none", "tag1", "tag2"],
  shot: { dx: 60, dy: 420, s: 640, sx: 500 },
  says: {
    ask: "chat-ask",
    ask2: "chat-ask2",
    answer: "chat-answer",
    none: "chat-none",
  },
  tags: ["chat-tag1", "chat-tag2"],
} as const satisfies ChatWindowObject;

export const OBJECTS = {
  sources: SOURCES,
  "wash-arch": WASH_ARCH,
  warehouse: WAREHOUSE,
  "card-catalog": CARD_CATALOG,
  "chat-window": CHAT_WINDOW,
} as const satisfies Record<string, KitObject>;

/** This job's full kit: the shared kit, and its own objects. */
const FULL: Record<string, WarehouseKit> = { ...KIT, ...OBJECTS };

/** A station's kit object, with the fields only this job's objects have. */
export const kitOf = (place: Place): WarehouseKit => FULL[place.object];

/** The crates' items: three, one from each source. */
export const CRATES = ["crate1", "crate2", "crate3"] as const;
/** The card that indexes each crate. */
export const CARDS = CRATES.map((_, at) => `card${String(at + 1)}`);
/** The thread from each card's drawer to its crate's shelf. */
export const THREADS = CRATES.map((_, at) => `thread${String(at + 1)}`);

/** The first station with shelves, where the items are stored. */
export const storeOf = (places: readonly Place[]) =>
  places.find((one) => kitOf(one).racks !== undefined);

/** Where a thread runs, from an item on its shelf to its card's drawer. */
export interface Link {
  shelf: { x: number; y: number };
  drawer: { x: number; y: number };
}

/**
 * Where each item's thread runs: from its shelf, at the side of the item,
 * to where its drawer ties it. From the first station with shelves and
 * the first with drawers. None if the cast has no such two.
 */
export function linksOf(places: readonly Place[]): Link[] {
  const store = storeOf(places);
  const catalog = places.find((one) => kitOf(one).drawers !== undefined);
  if (store === undefined || catalog === undefined) return [];
  const racks = kitOf(store).racks ?? [];
  const drawers = kitOf(catalog).drawers ?? [];
  return racks.flatMap((rack, at) => {
    const drawer = drawers.at(at);
    if (drawer === undefined) return [];
    return [
      {
        shelf: { x: store.x + rack.x + 30, y: rack.y },
        drawer: { x: catalog.x + drawer.tie.x, y: drawer.tie.y },
      },
    ];
  });
}

/**
 * Crates of data, and then a question: the parts that start the same in
 * every scene. Each crate has a raw shape, its own, and a clean one, the
 * same for all. Each has a card that indexes it, and a thread from its
 * card to its shelf, with a lit copy over it. Where each crate and card
 * starts is from the cast, so crateStarts() puts those.
 */
export const CRATE_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.5 },
  question: { o: 0 },
  answer: { o: 0 },
  ...Object.fromEntries(
    CRATES.flatMap((crate, at) => [
      [`${crate}-raw`, {}],
      [`${crate}-clean`, { o: 0 }],
      [`thread${String(at + 1)}`, { d: 0 }],
      [`thread${String(at + 1)}-lit`, { o: 0 }],
    ]),
  ),
};

/**
 * Where each crate and its card start: each crate hidden at the top of
 * its lane, leaning with it, and each card hidden on its crate's shelf.
 */
function crateStarts(ctx: VerbContext): Record<string, Change> {
  const source = ctx.places.find((one) => kitOf(one).lanes !== undefined);
  const store = storeOf(ctx.places);
  const lanes = source === undefined ? [] : (kitOf(source).lanes ?? []);
  const racks = store === undefined ? [] : (kitOf(store).racks ?? []);
  return {
    ...ctx.each(CRATES, (at) => {
      const lane = lanes.at(at);
      return source === undefined || lane === undefined
        ? { o: 0 }
        : {
            ...ctx.to(source.x + lane.from.x, lane.from.y),
            r: lane.tilt,
            o: 0,
            s: 0.4,
          };
    }),
    ...ctx.each(CARDS, (at) => {
      const rack = racks.at(at);
      return store === undefined || rack === undefined
        ? { o: 0 }
        : { ...ctx.to(store.x + rack.x, rack.y), o: 0, s: 0.4 };
    }),
  };
}

/** The crates kind: its forms, its items, and where its parts start. */
interface CrateKind extends JobKindSpec {
  /** The job's items, such as three crates. */
  items: readonly string[];
}

const CRATE_KIND = {
  line: "Crates of data, three at first, each its own shape until they are cleaned. Each gets a card. Then a question, and its answer.",
  forms: ["question", "answer"],
  items: CRATES,
  parts: (ctx: VerbContext) => ({ ...CRATE_PARTS, ...crateStarts(ctx) }),
} as const satisfies CrateKind;

/** The job's kind: crates of data, and then a question. */
export const KINDS = {
  crates: CRATE_KIND,
} as const satisfies Record<string, JobKindSpec>;
