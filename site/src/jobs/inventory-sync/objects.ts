// The kit objects only inventory sync uses, with their full contract, and
// its job kind: the sale. It has no robot: a hub of gears does the work.
// Each object here is drawn by its own component in this folder, about
// its anchor, with its name on a plate under it.

import type { JobKindSpec, KitObject, Point, StockItem } from "../../kit/kit";
import type { Change } from "../../lib/stage";

/**
 * One of this job's objects. Its verbs read these fields, so they need
 * not name the object. Each is optional.
 */
export interface InventoryObject extends KitObject {
  /** Its gears, and how far each turns at one notch, in degrees. */
  notch?: Record<string, number>;
  /**
   * A tray where a job waits: where the job sits in it, what the clock
   * does while it waits, and the round arrow that turns when the job is
   * tried again.
   */
  clock?: { at: Point; run: Record<string, Change>; arrow: string };
  /** A person's hand that reaches for its last item, and where it reaches to. */
  reach?: { hand: string; to: Change };
  /** What it shows once its stock is gone, such as a sign that says so. */
  empty?: Record<string, Change>;
}

/** The marketplaces' letters. Each one's parts start with its letter. */
export const MARKETS = ["a", "b", "c"] as const;
export type Market = (typeof MARKETS)[number];

/** Where a marketplace's window boxes sit, left to right, from its anchor. */
export const MARKET_BOXES = [-114, -83, -52, -21, 10] as const;

/**
 * A marketplace: a shop front with an awning, a bell over its door, a
 * window row of small boxes that shows its count, and shutters that come
 * down when it is down. Three stand in one scene, so each has its own
 * letter, and every part's name starts with it.
 */
function market(
  letter: Market,
): InventoryObject & { height: number; stock: readonly StockItem[] } {
  const p = (name: string) => `${letter}-${name}`;
  const wins = MARKET_BOXES.map((_, at) => p(`win${String(at + 1)}`));
  return {
    name: `marketplace ${letter.toUpperCase()}`,
    role: "system",
    line: `Marketplace ${letter.toUpperCase()}: a shop front with an awning, a bell over its door, and a window row of small boxes that shows its count. Its shutters come down when it is down. A buyer's hand can reach for its last box.`,
    width: 320,
    anchor: 160,
    height: 414,
    points: { in: { x: -52, y: 430 }, out: { x: 87, y: 470 } },
    parts: {
      [p("bell")]: {},
      [p("door")]: {},
      [p("glow")]: { o: 0 },
      [p("lamp")]: {},
      [p("shutter")]: { dy: -310 },
      [p("red")]: { o: 0 },
      [p("sold-out")]: { o: 0 },
      [p("hand")]: { dy: 170, o: 0 },
      ...Object.fromEntries(wins.map((name) => [name, {}])),
    },
    states: {
      rest: {},
      // Something comes in: the window glows.
      receiving: { [p("glow")]: { o: 1 } },
      // The bell swells as it rings.
      working: { [p("bell")]: { s: 1.15 } },
      // The door opens.
      sending: { [p("door")]: { o: 0.15 } },
      // It is down: its shutters come down, and its light goes red.
      failed: { [p("shutter")]: { dy: 0 }, [p("red")]: { o: 1 } },
      dimmed: { [p("lamp")]: { o: 0.2 } },
    },
    slots: ["sold-out"],
    shot: { dx: 0, dy: 415, s: 600, sx: 500 },
    motion: {
      // The bell swings, and settles.
      working: [
        { pose: { [p("bell")]: { r: 16 } }, duration: 100 },
        { pose: { [p("bell")]: { r: -14 } }, duration: 100 },
        { pose: { [p("bell")]: { r: 10 } }, duration: 100 },
        { pose: { [p("bell")]: { r: -6 } }, duration: 100 },
        { pose: { [p("bell")]: { r: 0, s: 1 } }, duration: 100 },
      ],
    },
    // The window's boxes, the right one first.
    stock: [...wins].reverse().map((part, at) => ({
      part,
      x: MARKET_BOXES[MARKET_BOXES.length - 1 - at] ?? 0,
      y: 483,
    })),
    reach: { hand: p("hand"), to: { dy: 0, o: 1 } },
    empty: { [p("sold-out")]: { o: 1 } },
  };
}

const COUNT_SHELF = {
  name: "the count shelf",
  role: "system",
  line: "A shelf of five boxes: the one true count of what is in stock. A box lights and leaves when it sells.",
  width: 280,
  anchor: 140,
  height: 330,
  points: { in: { x: 40, y: 373 }, out: { x: 40, y: 373 } },
  parts: {
    sbox1: {},
    sbox2: {},
    sbox3: {},
    sbox4: {},
    sbox5: {},
    "sbox1-glow": { o: 0 },
    "sbox2-glow": { o: 0 },
    "sbox3-glow": { o: 0 },
    "sbox4-glow": { o: 0 },
    "sbox5-glow": { o: 0 },
    "count-lamp": { o: 0.35 },
    "count-red": { o: 0 },
  },
  states: {
    rest: {},
    receiving: { "count-lamp": { o: 1 } },
    working: { "count-lamp": { o: 1 } },
    sending: { "count-lamp": { o: 1 } },
    failed: { "count-red": { o: 1 } },
    dimmed: { "count-lamp": { o: 0.1 } },
  },
  slots: [],
  shot: { dx: 0, dy: 415, s: 560, sx: 500 },
  // The top right box goes first, the one nearest the hub.
  stock: [
    { part: "sbox2", x: 40, y: 373 },
    { part: "sbox1", x: -40, y: 373 },
    { part: "sbox5", x: 76, y: 513 },
    { part: "sbox4", x: 0, y: 513 },
    { part: "sbox3", x: -76, y: 513 },
  ],
} as const satisfies InventoryObject;

const GEAR_HUB = {
  name: "the gear hub",
  role: "agent",
  line: "A hub of gears behind glass, with a slot on top. A sale goes into the slot, the gears turn a notch, and the new count leaves from the top. No AI in it.",
  width: 320,
  anchor: 160,
  height: 315,
  points: { in: { x: 0, y: 262 }, out: { x: 0, y: 262 } },
  parts: {
    gear1: {},
    gear2: {},
    gear3: {},
    "hub-glow": { o: 0 },
    "hub-light": { o: 0.3 },
    "hub-red": { o: 0 },
  },
  states: {
    rest: {},
    // The slot glows as a sale goes in.
    receiving: { "hub-glow": { o: 1 } },
    working: { "hub-light": { o: 1 } },
    sending: { "hub-light": { o: 1 }, "hub-glow": { o: 1 } },
    failed: { "hub-red": { o: 1 } },
    dimmed: { "hub-light": { o: 0.1 } },
  },
  slots: [],
  shot: { dx: 0, dy: 415, s: 600, sx: 500 },
  // The sale goes into the slot, and out of sight.
  takes: { x: 0, y: 296 },
  // The big gear turns one way, and the two small ones the other, faster.
  notch: { gear1: 30, gear2: -48, gear3: -54 },
} as const satisfies InventoryObject;

const WAITING_TRAY = {
  name: "the waiting tray",
  role: "other",
  line: "A waiting tray with a clock. An update that could not get through waits here while the clock runs, then a round arrow turns and it is tried again.",
  width: 260,
  anchor: 130,
  height: 280,
  points: { in: { x: 0, y: 462 }, out: { x: 0, y: 462 } },
  parts: {
    "tray-fill": { o: 0, d: 0 },
    "tray-hand": {},
    "tray-arrow": { o: 0 },
    "tray-light": { o: 0.3 },
    "tray-red": { o: 0 },
  },
  states: {
    rest: {},
    // Its light comes on as a job lands in it.
    receiving: { "tray-light": { o: 1 } },
    working: { "tray-fill": { o: 1 } },
    sending: { "tray-light": { o: 1 } },
    failed: { "tray-red": { o: 1 } },
    dimmed: { "tray-light": { o: 0.1 } },
  },
  slots: [],
  // Close in: the tray is small, so it fills half the picture.
  shot: { dx: 0, dy: 470, s: 520, sx: 420 },
  clock: {
    at: { x: 0, y: 462 },
    run: { "tray-fill": { o: 1, d: 0.6 }, "tray-hand": { r: 216 } },
    arrow: "tray-arrow",
  },
} as const satisfies InventoryObject;

export const OBJECTS = {
  "count-shelf": COUNT_SHELF,
  "gear-hub": GEAR_HUB,
  "marketplace-a": market("a"),
  "marketplace-b": market("b"),
  "marketplace-c": market("c"),
  "waiting-tray": WAITING_TRAY,
} as const satisfies Record<string, KitObject>;

/** This job's objects, with the fields only they have. */
const OWN: Record<string, InventoryObject> = OBJECTS;

/** A station's object, with its own fields, if it is one of this job's. */
export const ownObject = (object: string): InventoryObject | undefined =>
  Object.hasOwn(OWN, object) ? OWN[object] : undefined;

/**
 * The sale's forms, and where each sits before the first step: a sale
 * ticket, then the new count as a pulse of light. Two more pulses go out
 * with it, one to each other channel.
 */
export const SALE_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.5 },
  ticket: { o: 0 },
  pulse: { o: 0 },
  pulse2: { o: 0, s: 0.5 },
  pulse3: { o: 0, s: 0.5 },
};

/** The job's kind: the sale, with its forms. */
export const KINDS = {
  sale: {
    line: "A sale: a ticket, and then the new count as a pulse of light, with one more pulse for each other channel.",
    forms: ["ticket", "pulse"],
    parts: SALE_PARTS,
  },
} as const satisfies Record<string, JobKindSpec>;
