// The kit: drawn objects that know how to behave. From direction/07.
//
// Each object keeps one contract:
// - A place to stand: its width, and its anchor, the x of its middle from
//   its left edge. The engine stands the cast along the floor from these.
// - Two points: where the job comes in, and where it goes out. Each is
//   given from the object's anchor, and from the top of the drawing.
// - States: rest, receiving, working, sending, failed, and dimmed. Each is
//   the changes, part by part, that put the object in that state. The
//   verbs in script.ts play them, with the wind-up and settle around them.
// - A line on what it is, for the list a visitor's agent reads.
// - Slots, where it shows words the script gives it.
//
// The drawings are the components in this folder, one per object. The
// parts named here are the parts those drawings carry.

import type { Change, Frame } from "../lib/stage";

export const STATES = [
  "rest",
  "receiving",
  "working",
  "sending",
  "failed",
  "dimmed",
] as const;
export type State = (typeof STATES)[number];

export interface Point {
  /** From the object's anchor, along the floor. */
  x: number;
  /** From the top of the drawing. The floor is at 600. */
  y: number;
}

/** One item of an object's stock, such as a box on a shelf. */
export interface StockItem {
  /** The part that draws it. */
  part: string;
  /** Its middle, from the object's anchor and from the top. */
  x: number;
  y: number;
}

export interface KitObject {
  /** One line on what it is, for a visitor's agent. */
  line: string;
  width: number;
  /** The x of its middle, from its left edge. */
  anchor: number;
  /** How tall it stands above the floor, so a shot can keep it whole. */
  height?: number;
  points: { in: Point; out: Point };
  /** Its parts, and where each sits at rest. */
  parts: Record<string, Change>;
  /** Each state, as changes to its parts. */
  states: Record<State, Record<string, Change>>;
  /** The words it can show, which the script gives it. */
  slots: string[];
  // What follows is optional. The verbs in script.ts read it, so they
  // need not name the object.
  /** Its close shot, from its anchor: a box of the drawing to keep whole. */
  shot?: Change;
  /** Where a job goes into it and out of sight, such as a drawer. */
  takes?: Point;
  /** The small motion a state plays, on top of its changes. */
  motion?: Partial<Record<State, Frame[]>>;
  /** How its eyes follow a job that comes to it: up, down with it, settled. */
  watching?: readonly Record<string, Change>[];
  /** Where it looks: to the left, to the right, and down at its counter. */
  looks?: Record<"left" | "right" | "down", Record<string, Change>>;
  /** Its stock, in the order the items go. */
  stock?: readonly StockItem[];
  /** The marks it puts on a job that passes it, such as a label. */
  marks?: readonly string[];
  /** A job rides it in a straight line, from in to out. What moves meanwhile. */
  ride?: Record<string, Change>;
  /** A cut-out in the shape of a job, where a job is held to check its shape. */
  cutout?: Point;
  /** The job's forms that fit its cut-out. Any other is turned back. */
  fits?: readonly string[];
  /**
   * Its stamp arm: where it comes down on a job that came before, the part
   * that swings, how that part lies when down, and the mark it leaves.
   */
  stamps?: { at: Point; arm: string; down: Change; mark: string };
  /** A tray where a job waits, and the clock on it as it runs. */
  tray?: { at: Point; clock: readonly Frame[] };
}

/** The floor line. Everything stands on it. */
export const FLOOR = 600;

const each = <T>(names: readonly string[], change: (at: number) => T) =>
  Object.fromEntries(names.map((name, at) => [name, change(at)]));

/** States that change nothing, for an object with no such moment. */
const still: Record<State, Record<string, Change>> = {
  rest: {},
  receiving: {},
  working: {},
  sending: {},
  failed: {},
  dimmed: {},
};

// The hand that presses a button comes in from the lower left.
export const HAND_AWAY: Change = { dx: -260, dy: 170, o: 0 };

export const KIT = {
  "front-desk": {
    line: "A desk with a monitor and one big yellow button. A person presses it to start the job.",
    width: 460,
    height: 316,
    anchor: 220,
    points: { in: { x: -65, y: 370 }, out: { x: -65, y: 250 } },
    parts: {
      hand: HAND_AWAY,
      button: {},
      ring: { o: 0, s: 0.4 },
      card: { o: 0 },
      guest: { o: 0 },
      barrier: { o: 0 },
      lock: {},
    },
    states: {
      ...still,
      // The monitor shows the request's card.
      working: { card: { o: 1 } },
      // Once the job has gone, the card fades.
      sending: { card: { o: 0 } },
    },
    slots: ["card"],
  },
  cabinet: {
    line: "A records cabinet with three drawers and three lights: a system that holds records, such as an EHR.",
    width: 200,
    height: 398,
    anchor: 100,
    points: { in: { x: 70, y: 250 }, out: { x: 70, y: 300 } },
    parts: {
      drawer1: {},
      drawer2: {},
      drawer3: {},
      light1: { o: 0.3 },
      light2: { o: 0.3 },
      light3: { o: 0.3 },
      "ring-track": { o: 0 },
      "ring-fill": { d: 0, o: 0 },
      "ring-red": { o: 0 },
      stamp: { r: -50, o: 0 },
    },
    states: {
      ...still,
      receiving: { drawer1: { dx: 70 } },
      sending: { drawer2: { dx: 70 } },
      failed: { "ring-red": { o: 1 } },
    },
    slots: [],
    // The job goes into the top drawer, and out of sight.
    takes: { x: 70, y: 350 },
    // At work, its three lights blink in turn.
    motion: {
      working: [
        { pose: { light1: { o: 1 } }, duration: 150 },
        { pose: { light1: { o: 0.3 }, light2: { o: 1 } }, duration: 150 },
        { pose: { light2: { o: 0.3 }, light3: { o: 1 } }, duration: 150 },
        { pose: { light3: { o: 0.3 } }, duration: 150 },
      ],
    },
  },
  robot: {
    line: "The agent: the site's robot at its table. It reads, picks values, and asks a person when it must.",
    width: 640,
    height: 395,
    anchor: 240,
    points: { in: { x: -95, y: 375 }, out: { x: -95, y: 375 } },
    parts: {
      pupils: {},
      "eyes-shut": { o: 0 },
      arm: {},
      "record-rest": { o: 0 },
      "needs-person": { o: 0, dy: 30 },
      tray: { o: 0 },
    },
    states: {
      ...still,
      working: { arm: { r: -35 } },
      failed: { "needs-person": { o: 1, dy: 0 } },
      dimmed: { "eyes-shut": { o: 1 }, pupils: { o: 0 } },
    },
    slots: ["needs-person"],
    // Its eyes look up at a job coming from the left, follow it down, and settle.
    watching: [
      { pupils: { dx: -14, dy: -8 } },
      { pupils: { dx: -18, dy: 6 } },
      { pupils: { dx: -10, dy: 2 } },
    ],
  },
  "writing-desk": {
    line: "A coral writing desk with a lamp, where a letter or form is filled in and signed.",
    width: 340,
    height: 288,
    anchor: 140,
    points: { in: { x: 10, y: 360 }, out: { x: 10, y: 360 } },
    parts: {
      "lamp-light": { o: 0 },
      hand2: { dx: 420, o: 0 },
    },
    states: {
      ...still,
      receiving: { "lamp-light": { o: 1 } },
    },
    slots: [],
    // The letter, with the chips' column still whole as they fly in.
    shot: { dx: -100, dy: 405, s: 760, sx: 460 },
  },
  "way-out": {
    line: "The way out: a mailbox, a fax machine, and an inbox, side by side. Each is a button.",
    width: 400,
    height: 205,
    anchor: 190,
    points: { in: { x: -130, y: 435 }, out: { x: -130, y: 435 } },
    parts: {
      flag: { r: 0 },
      tick: { o: 0 },
      wave: { o: 0 },
      "inbox-line": { o: 0 },
      "inbox-dot": { o: 0 },
      "note-mail": { o: 0 },
      "note-fax": { o: 0 },
      "note-email": { o: 0 },
    },
    states: {
      ...still,
      receiving: { flag: { r: -90 } },
    },
    slots: ["mail", "fax", "email"],
    // Close: the three objects are the buttons.
    shot: { dx: 0, dy: 560, s: 520, sx: 375 },
  },

  // The objects the eBay store agent added. Each is drawn about its anchor,
  // in its own component, and stands its name on a plate under it.
  storefront: {
    line: "A shop front with an awning, a bell over the door, and a window row of small boxes that shows the stock. Orders and questions come out of its door.",
    width: 400,
    anchor: 190,
    height: 370,
    points: { in: { x: 110, y: 490 }, out: { x: 230, y: 410 } },
    parts: {
      bell: {},
      door: {},
      "store-glow": { o: 0 },
      "store-lamp": {},
      "sold-out-sign": { o: 0 },
      win1: {},
      win2: {},
      win3: {},
      win4: {},
    },
    states: {
      rest: {},
      // Something comes in: the window glows.
      receiving: { "store-glow": { o: 1 } },
      // The bell swells as it rings.
      working: { bell: { s: 1.15 } },
      // The door opens.
      sending: { door: { o: 0.15 } },
      // A sign in the window says it is out.
      failed: { "sold-out-sign": { o: 1 } },
      dimmed: { "store-lamp": { o: 0.2 } },
    },
    slots: ["sign"],
    shot: { dx: 20, dy: 430, s: 640, sx: 480 },
    motion: {
      // The bell swings, and settles.
      working: [
        { pose: { bell: { r: 16 } }, duration: 110 },
        { pose: { bell: { r: -14 } }, duration: 110 },
        { pose: { bell: { r: 10 } }, duration: 110 },
        { pose: { bell: { r: -6 } }, duration: 110 },
        { pose: { bell: { r: 0, s: 1 } }, duration: 120 },
      ],
    },
    // The window's boxes, the right one first.
    stock: [
      { part: "win4", x: -4, y: 481 },
      { part: "win3", x: -46, y: 481 },
      { part: "win2", x: -88, y: 481 },
      { part: "win1", x: -130, y: 481 },
    ],
  },
  shelf: {
    line: "A shelf of boxes: the stock in the back room. A box lights when it is picked.",
    width: 250,
    anchor: 125,
    height: 320,
    points: { in: { x: 50, y: 371 }, out: { x: 50, y: 371 } },
    parts: {
      box1: {},
      box2: {},
      box3: {},
      box4: {},
      "box1-glow": { o: 0 },
      "box2-glow": { o: 0 },
      "box3-glow": { o: 0 },
      "box4-glow": { o: 0 },
      "shelf-lamp": { o: 0.35 },
      "shelf-red": { o: 0 },
    },
    states: {
      rest: {},
      receiving: { "shelf-lamp": { o: 1 } },
      working: { "shelf-lamp": { o: 1 } },
      sending: { "shelf-lamp": { o: 1 } },
      failed: { "shelf-red": { o: 1 } },
      dimmed: { "shelf-lamp": { o: 0.1 } },
    },
    slots: [],
    shot: { dx: 0, dy: 430, s: 640, sx: 480 },
    // The top right box goes first, the one nearest the agent.
    stock: [
      { part: "box2", x: 50, y: 371 },
      { part: "box1", x: -50, y: 371 },
      { part: "box4", x: 50, y: 511 },
      { part: "box3", x: -50, y: 511 },
    ],
  },
  "robot-counter": {
    line: "The agent: the site's robot behind a shop counter. It takes a job in, reads it, packs it, and hands on what a person must decide.",
    width: 360,
    anchor: 160,
    height: 400,
    points: { in: { x: -95, y: 430 }, out: { x: 15, y: 431 } },
    parts: {
      pupils: {},
      "eyes-shut": { o: 0 },
      arm: {},
    },
    states: {
      rest: {},
      // It looks down at what came in.
      receiving: { pupils: { dy: 8 } },
      // Its arm reaches.
      working: { arm: { r: -35 } },
      // Its arm points the way the job goes.
      sending: { arm: { r: 30 } },
      // It stops, and looks up.
      failed: { pupils: { dx: 0, dy: -8 }, arm: { r: 10 } },
      dimmed: { "eyes-shut": { o: 1 }, pupils: { o: 0 } },
    },
    slots: [],
    shot: { dx: -10, dy: 430, s: 640, sx: 480 },
    watching: [
      { pupils: { dx: -14, dy: -8 } },
      { pupils: { dx: -18, dy: 6 } },
      { pupils: { dx: -10, dy: 2 } },
    ],
    looks: {
      left: { pupils: { dx: -22, dy: -4 } },
      right: { pupils: { dx: 22, dy: -2 } },
      down: { pupils: { dx: 0, dy: 8 } },
    },
  },
  "label-printer": {
    line: "A label printer on a small stand. It feeds a label out of its top, and the label sticks to what passes.",
    width: 220,
    anchor: 110,
    height: 196,
    points: { in: { x: 0, y: 372 }, out: { x: 0, y: 372 } },
    parts: {
      label: { dy: 60 },
      "printer-light": { o: 0.3 },
      "printer-red": { o: 0 },
    },
    states: {
      rest: {},
      receiving: { "printer-light": { o: 1 } },
      // The label feeds up out of the slot.
      working: { label: { dy: 0 }, "printer-light": { o: 1 } },
      // The label leaves it.
      sending: { label: { o: 0 } },
      failed: { "printer-red": { o: 1 } },
      dimmed: { "printer-light": { o: 0.1 } },
    },
    slots: [],
    // Close in: the printer is small, so it fills half the picture.
    shot: { dx: 0, dy: 500, s: 520, sx: 390 },
    marks: ["parcel-label"],
  },
  conveyor: {
    line: "A short belt that carries a box into a bay with a sign over it. The sign is the label the script gives it.",
    width: 400,
    anchor: 180,
    height: 198,
    points: { in: { x: -150, y: 459 }, out: { x: 170, y: 459 } },
    parts: {
      belt: {},
      "out-light": { o: 0.25 },
      "out-red": { o: 0 },
    },
    states: {
      rest: {},
      // The bay's light comes on as a box arrives.
      receiving: { "out-light": { o: 1 } },
      working: { belt: { dx: -28 } },
      sending: { "out-light": { o: 1 } },
      failed: { "out-red": { o: 1 } },
      dimmed: { "out-light": { o: 0 } },
    },
    slots: ["sign"],
    // Close in: the belt is low, so it fills half the picture. Wide
    // enough for the whole belt and its Out bay.
    shot: { dx: 10, dy: 500, s: 560, sx: 390 },
    // The belt's marks run back under the box as it rides.
    ride: { belt: { dx: -84 } },
  },
  "person-desk": {
    line: "A person at a desk, drawn as a round-headed figure, with a hand that holds a stamp. Decisions that need a person go here.",
    width: 320,
    anchor: 150,
    height: 320,
    points: { in: { x: -40, y: 420 }, out: { x: -40, y: 420 } },
    parts: {
      // The hand rests on its ink pad.
      "stamp-hand": { dx: 135, dy: 60 },
      "person-eyes": {},
    },
    states: {
      rest: {},
      // The person looks at what came in.
      receiving: { "person-eyes": { dx: -6, dy: 3 } },
      // The hand brings the stamp down.
      working: { "stamp-hand": { dx: 0, dy: 0 } },
      sending: { "person-eyes": { dx: 6 } },
      failed: { "person-eyes": { dy: 5 } },
      dimmed: { "person-eyes": { o: 0.3 } },
    },
    slots: [],
    shot: { dx: 0, dy: 430, s: 640, sx: 480 },
    marks: ["stamped"],
  },

  // The objects the REST APIs job added. Each is drawn about its anchor, in
  // its own component, and stands its name on a plate under it.
  "cart-store": {
    line: "A small shop with an awning, and a cart in front of it. Orders roll out of the cart, and receipts come back to it.",
    width: 250,
    anchor: 125,
    height: 330,
    points: { in: { x: 75, y: 515 }, out: { x: 75, y: 440 } },
    parts: {
      cart: {},
      "cart-front": {},
      "store-glow": { o: 0 },
      "store-lamp": {},
      "store-red": { o: 0 },
    },
    states: {
      rest: {},
      // Something comes back: the window glows.
      receiving: { "store-glow": { o: 1 } },
      // The cart hops.
      working: { cart: { dy: -8 }, "cart-front": { dy: -8 } },
      // The cart tips forward, toward the next station.
      sending: { cart: { r: 8 }, "cart-front": { r: 8 } },
      failed: { "store-red": { o: 1 } },
      dimmed: { "store-lamp": { o: 0.2 } },
    },
    slots: [],
    shot: { dx: 0, dy: 430, s: 640, sx: 480 },
    motion: {
      working: [
        {
          pose: { cart: { dy: -12 }, "cart-front": { dy: -12 } },
          duration: 120,
        },
        { pose: { cart: { dy: 0 }, "cart-front": { dy: 0 } }, duration: 120 },
      ],
    },
  },
  "api-gate": {
    line: "An API's gate: a booth with a cut-out in the shape of an order, a barrier arm, and a stamp arm. It lets in a request of the right shape, once.",
    width: 420,
    anchor: 200,
    height: 310,
    points: { in: { x: -150, y: 480 }, out: { x: 175, y: 480 } },
    parts: {
      "barrier-arm": {},
      "stamp-arm": { r: 30 },
      "cutout-glow": { o: 0 },
      "cutout-good": { o: 0 },
      "cutout-red": { o: 0 },
      "gate-light": { o: 0.35 },
    },
    states: {
      rest: {},
      // A job comes up to it: the cut-out lights.
      receiving: { "cutout-glow": { o: 1 } },
      // It checks: the shape fits, and the light comes on.
      working: { "cutout-good": { o: 1 }, "gate-light": { o: 1 } },
      // The barrier arm lifts.
      sending: { "barrier-arm": { r: -80 } },
      // The shape does not fit.
      failed: { "cutout-red": { o: 1 } },
      dimmed: { "gate-light": { o: 0.1 } },
    },
    slots: [],
    shot: { dx: 0, dy: 430, s: 640, sx: 480 },
    cutout: { x: -10, y: 480 },
    fits: ["parcel"],
    stamps: {
      at: { x: -150, y: 480 },
      arm: "stamp-arm",
      down: { r: 0 },
      mark: "twin-seen",
    },
  },
  "erp-cabinet": {
    line: "The ERP: a tall cabinet of records with a ledger book open on top, a slot to take orders in, and a tray with a clock where an order waits.",
    width: 300,
    anchor: 150,
    height: 400,
    points: { in: { x: 0, y: 285 }, out: { x: 0, y: 285 } },
    parts: {
      "slot-glow": { o: 0 },
      "erp-light1": { o: 0.3 },
      "erp-light2": { o: 0.3 },
      "erp-light3": { o: 0.3 },
      "ledger-line": { d: 0 },
      "erp-red": { o: 0 },
      "tray-clock": { o: 0, s: 0.6 },
      "clock-hand": {},
      "clock-fill": { d: 0 },
    },
    states: {
      rest: {},
      // The slot lights to take the order in.
      receiving: { "slot-glow": { o: 1 }, "erp-red": { o: 0 } },
      working: { "erp-light1": { o: 1 } },
      // What waited leaves the tray: the clock goes.
      sending: { "tray-clock": { o: 0, s: 0.6 } },
      // It is slow: a red light.
      failed: { "erp-red": { o: 1 } },
      dimmed: {
        "erp-light1": { o: 0.1 },
        "erp-light2": { o: 0.1 },
        "erp-light3": { o: 0.1 },
      },
    },
    slots: [],
    // A little taller than most, so the ledger on top clears the edge.
    shot: { dx: 0, dy: 412, s: 664, sx: 500 },
    // The order goes into the slot, and out of sight.
    takes: { x: 0, y: 306 },
    motion: {
      // At work, its lights blink in turn, and a line draws itself in the ledger.
      working: [
        { pose: { "erp-light1": { o: 1 } }, duration: 150 },
        {
          pose: { "erp-light1": { o: 0.3 }, "erp-light2": { o: 1 } },
          duration: 150,
        },
        {
          pose: { "erp-light2": { o: 0.3 }, "erp-light3": { o: 1 } },
          duration: 150,
        },
        {
          pose: { "erp-light3": { o: 0.3 }, "ledger-line": { d: 1 } },
          duration: 600,
          ease: "inOut",
        },
      ],
    },
    tray: {
      at: { x: -30, y: 520 },
      clock: [
        {
          pose: { "tray-clock": { o: 1, s: 1.1 } },
          duration: 300,
          ease: "out",
        },
        { pose: { "tray-clock": { s: 1 } }, duration: 150 },
        {
          pose: { "clock-fill": { d: 1 }, "clock-hand": { r: 360 } },
          duration: 900,
          ease: "linear",
        },
      ],
    },
  },
  antenna: {
    line: "An antenna on a mast. It sends word out, in rings that pulse from its tip.",
    width: 180,
    anchor: 90,
    height: 330,
    points: { in: { x: 0, y: 290 }, out: { x: 0, y: 290 } },
    parts: {
      "antenna-tip": {},
      "wave-a": { o: 0, s: 0.5 },
      "wave-b": { o: 0, s: 0.5 },
      "antenna-light": { o: 0.3 },
      "antenna-red": { o: 0 },
    },
    states: {
      rest: {},
      // Word reaches its tip, which swells.
      receiving: { "antenna-tip": { s: 1.3 } },
      working: { "antenna-light": { o: 1 } },
      sending: { "antenna-tip": { s: 1.15 }, "antenna-light": { o: 1 } },
      failed: { "antenna-red": { o: 1 } },
      dimmed: { "antenna-light": { o: 0.1 } },
    },
    slots: [],
    shot: { dx: 0, dy: 430, s: 640, sx: 480 },
    motion: {
      // It pulses twice.
      working: [
        {
          pose: { "antenna-light": { o: 1 }, "wave-a": { o: 1, s: 0.6 } },
          duration: 100,
        },
        { pose: { "wave-a": { o: 0, s: 2.2 } }, duration: 400, ease: "out" },
        {
          pose: { "wave-a": { s: 0.5 }, "wave-b": { o: 1, s: 0.6 } },
          duration: 100,
        },
        { pose: { "wave-b": { o: 0, s: 2.2 } }, duration: 400, ease: "out" },
        { pose: { "wave-b": { s: 0.5 } }, duration: 0 },
      ],
    },
  },
  warehouse: {
    line: "A small warehouse with a roller door. Its windows light when word reaches it.",
    width: 230,
    anchor: 115,
    height: 250,
    points: { in: { x: 0, y: 380 }, out: { x: 0, y: 380 } },
    parts: {
      "warehouse-lit": { o: 0 },
      "warehouse-lamp": { o: 0.35 },
      "warehouse-red": { o: 0 },
      roller: {},
    },
    states: {
      rest: {},
      receiving: { "warehouse-lit": { o: 1 }, "warehouse-lamp": { o: 1 } },
      // The roller door rolls up a little.
      working: { roller: { dy: -24 } },
      sending: { "warehouse-lamp": { o: 1 } },
      failed: { "warehouse-red": { o: 1 } },
      dimmed: { "warehouse-lamp": { o: 0.1 } },
    },
    slots: [],
    shot: { dx: 0, dy: 430, s: 640, sx: 480 },
  },
  office: {
    line: "A small office building with rows of windows, such as accounts. Its windows light when word reaches it.",
    width: 200,
    anchor: 100,
    height: 290,
    points: { in: { x: 0, y: 330 }, out: { x: 0, y: 330 } },
    parts: {
      "office-lit": { o: 0 },
      "office-lamp": { o: 0.35 },
      "office-red": { o: 0 },
      "office-door": {},
    },
    states: {
      rest: {},
      receiving: { "office-lit": { o: 1 }, "office-lamp": { o: 1 } },
      // The door opens.
      working: { "office-door": { o: 0.4 } },
      sending: { "office-lamp": { o: 1 } },
      failed: { "office-red": { o: 1 } },
      dimmed: { "office-lamp": { o: 0.1 } },
    },
    slots: [],
    shot: { dx: 0, dy: 430, s: 640, sx: 480 },
  },
} as const satisfies Record<string, KitObject>;

/** The drawing's own box, for its viewBox. The camera moves inside it. */
export const SCREEN = { x: 0, y: 0, width: 1600, height: 760 } as const;

export type KitId = keyof typeof KIT;

/** The three ways out, each from the way-out's anchor. */
export const WAYS = {
  mail: { x: -130, slot: 435 },
  fax: { x: 0, slot: 440, feed: 480 },
  email: { x: 130, slot: 425 },
} as const;

// The parts that go with no one station: the beacon and its alert, the
// cable, and the job's own forms and marks.
export const BOLTS = ["bolt1", "bolt2", "bolt3"] as const;
export const DEVICES = ["dev-slack", "dev-email", "dev-text"] as const;

/** The job's forms and marks, and where each sits before the first step. */
export const JOB_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.6 },
  slip: { o: 0 },
  record: { o: 0 },
  letterform: { o: 0 },
  envelope: { o: 0 },
  star: { o: 0 },
  stuck: { o: 0 },
  missing: { o: 0 },
  "retry-arrow": { o: 0 },
  slip2: { o: 0, s: 0.6 },
  seen: { o: 0 },
};

/** The sheet's forms, in the order prior authorization uses them. */
const SHEET_FORMS = ["slip", "record", "letterform", "envelope", "plane"];

/**
 * The order ticket's forms and marks, and where each sits before the first
 * step. It is drawn at the door of the first station. A second ticket
 * rides with it when two buyers want the same box.
 */
export const TICKET_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.5 },
  ticket: { o: 0 },
  parcel: { o: 0 },
  "parcel-label": { o: 0 },
  pulse: { o: 0 },
  bubble: { o: 0 },
  reply: { o: 0 },
  refund: { o: 0 },
  stamped: { o: 0 },
  job2: { o: 0, s: 0.5 },
  "sold-out": { o: 0, s: 0.4 },
};

/**
 * The parcel's forms and marks, and where each sits before the first
 * step. It is drawn in the cart of the first station. A twin rides with
 * it when the same order comes twice, a receipt goes back, and a second
 * pulse goes out when word goes to two places.
 */
export const PARCEL_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.6 },
  parcel: { o: 0 },
  notched: { o: 0 },
  pulse: { o: 0 },
  card: { o: 0 },
  job2: { o: 0, s: 0.6 },
  "twin-seen": { o: 0 },
  receipt: { o: 0, s: 0.6 },
  pulse2: { o: 0, s: 0.6 },
};

/** The job's kinds: each with its forms. A script names its kind. */
export const JOBS = {
  sheet: {
    line: "One sheet of paper: a slip, a record, a letter, an envelope, or a paper plane.",
    forms: SHEET_FORMS,
  },
  ticket: {
    line: "An order ticket: a ticket, a parcel with its label, a pulse of light, a question, a reply, or a refund with a coin on it.",
    forms: ["ticket", "parcel", "pulse", "bubble", "reply", "refund"],
  },
  parcel: {
    line: "An order, drawn as a flat parcel with a coral star tag: a parcel, one with a corner missing, a pulse of light, or a card that says what is wrong.",
    forms: ["parcel", "notched", "pulse", "card"],
  },
} as const;
export type JobKind = keyof typeof JOBS;

/** The beacon, the bolts, the devices, and the cable. */
export const WATCH_PARTS: Record<string, Change> = {
  "beacon-red": { o: 0 },
  ...each(BOLTS, () => ({ d: 0, o: 0 })),
  ...each(DEVICES, () => ({ dx: 520, o: 0 })),
  "cable-lit": { o: 0 },
};

/** A frame: changes, and how long the move to them takes. */
export const f = (
  pose: Record<string, Change>,
  duration = 300,
  ease?: Frame["ease"],
): Frame =>
  ease === undefined ? { pose, duration } : { pose, duration, ease };

/** A frame that holds still. */
export const hold = (duration: number): Frame => ({ pose: {}, duration });

export { each };
