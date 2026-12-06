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
  /** How it lays out a job's items that land on it, such as photos on a table: one pose per item. */
  spread?: readonly Change[];
  /** A tool it holds, such as a glass: its part, and the tool's middle at rest. */
  tool?: { part: string; x: number; y: number };
  /** Where it holds an item up to look at it closely. */
  holds?: Point;
  /** The lines it ticks in turn, such as rules in a book. Each has a tick, and a question mark for a line that is not met. */
  ticks?: readonly { tick: string; doubt: string }[];
  /** Its ways out by name, such as chutes: where each takes a job in, its light, and the parts that dim when another is used. */
  exits?: Record<string, Exit>;
}

/** One way out of a station that has more than one, such as a chute. */
export interface Exit {
  x: number;
  y: number;
  light: string;
  dims: readonly string[];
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

  // The objects RMA photo review added.
  "customer-phone": {
    line: "A customer's phone on a small stand. It flashes as it takes photos and sends them, and shows a tick when it hears back.",
    // Room to its right, so its name and the agent's never sit on a shot's edge.
    width: 300,
    anchor: 130,
    height: 290,
    // Photos come out of its screen and rise above it. A message that
    // comes back goes into the screen. One with words waits above it.
    points: { in: { x: 0, y: 437 }, out: { x: 0, y: 278 } },
    parts: {
      "phone-flash": { o: 0, s: 0.6 },
      "phone-glow": { o: 0 },
      "phone-screen": {},
      "phone-tick": { o: 0, s: 0.4 },
      "phone-red": { o: 0 },
    },
    states: {
      rest: {},
      // Something comes in: the screen lights.
      receiving: { "phone-glow": { o: 1 } },
      // It takes photos: the screen lights, and the flash goes.
      working: { "phone-glow": { o: 1 } },
      sending: { "phone-glow": { o: 0.6 } },
      failed: { "phone-red": { o: 1 } },
      dimmed: { "phone-screen": { o: 0.4 } },
    },
    slots: [],
    shot: { dx: -60, dy: 430, s: 640, sx: 490 },
    motion: {
      // The flash goes three times.
      working: [
        { pose: { "phone-flash": { o: 1, s: 1 } }, duration: 100 },
        { pose: { "phone-flash": { o: 0, s: 0.6 } }, duration: 150 },
        { pose: { "phone-flash": { o: 1, s: 1 } }, duration: 100 },
        { pose: { "phone-flash": { o: 0, s: 0.6 } }, duration: 150 },
        { pose: { "phone-flash": { o: 1, s: 1 } }, duration: 100 },
        { pose: { "phone-flash": { o: 0, s: 0.6 } }, duration: 150 },
      ],
    },
    // When word comes back, the screen shows a tick.
    marks: ["phone-tick"],
  },
  "robot-bench": {
    line: "The agent: the site's robot behind a wide table, with a magnifying glass. Photos or papers are laid out on the table for it to look at.",
    width: 560,
    anchor: 280,
    height: 400,
    points: { in: { x: -90, y: 416 }, out: { x: 165, y: 300 } },
    parts: {
      bot: {},
      pupils: {},
      "eyes-shut": { o: 0 },
      arm: {},
      glass: {},
      "bench-red": { o: 0 },
    },
    states: {
      rest: {},
      // It looks down at what came in.
      receiving: { pupils: { dx: -14, dy: 8 } },
      // It lifts its glass, and its arm reaches.
      working: { glass: { dy: -24, s: 1.1 }, arm: { r: 40 } },
      // It looks the way the job goes.
      sending: { pupils: { dx: 22, dy: -2 } },
      // It stops, and looks up.
      failed: { pupils: { dx: 0, dy: -8 }, "bench-red": { o: 1 } },
      dimmed: { "eyes-shut": { o: 1 }, pupils: { o: 0 } },
    },
    slots: [],
    shot: { dx: 60, dy: 430, s: 660, sx: 490 },
    motion: {
      // It shakes its head: it sways side to side, and its eyes go with it.
      failed: [
        { pose: { bot: { r: -5 }, pupils: { dx: -12 } }, duration: 120 },
        { pose: { bot: { r: 5 }, pupils: { dx: 12 } }, duration: 120 },
        { pose: { bot: { r: -3 }, pupils: { dx: -8 } }, duration: 120 },
        { pose: { bot: { r: 0 }, pupils: { dx: 0 } }, duration: 120 },
      ],
    },
    looks: {
      left: { pupils: { dx: -22, dy: -4 } },
      right: { pupils: { dx: 22, dy: -2 } },
      down: { pupils: { dx: -10, dy: 8 } },
    },
    // Three items, left to right, on the table.
    spread: [
      { dx: -115, dy: 2, r: -6 },
      { dx: 0, dy: -4, r: 0 },
      { dx: 115, dy: 2, r: 5 },
    ],
    tool: { part: "glass", x: 238, y: 398 },
    holds: { x: 40, y: 330 },
  },
  "rule-book": {
    line: "A rule book open on a stand. Its lines get a tick, one by one, as a job is checked against them, or a question mark when one does not fit.",
    // Room to its right, so the chutes' signs never sit on its shot's edge.
    width: 360,
    anchor: 150,
    height: 310,
    points: { in: { x: 0, y: 380 }, out: { x: 0, y: 380 } },
    parts: {
      "book-closed": {},
      "book-open": { o: 0, sx: 0.3 },
      "book-glow": { o: 0 },
      "book-red": { o: 0 },
      tick1: { o: 0, s: 0.4 },
      tick2: { o: 0, s: 0.4 },
      tick3: { o: 0, s: 0.4 },
      doubt1: { o: 0, s: 0.4 },
      doubt2: { o: 0, s: 0.4 },
      doubt3: { o: 0, s: 0.4 },
    },
    states: {
      rest: {},
      receiving: { "book-glow": { o: 1 } },
      // It opens.
      working: {
        "book-closed": { o: 0, sx: 0.3 },
        "book-open": { o: 1, sx: 1 },
        "book-glow": { o: 1 },
      },
      sending: { "book-glow": { o: 0.5 } },
      failed: { "book-red": { o: 1 } },
      dimmed: { "book-closed": { o: 0.4 } },
    },
    slots: [],
    shot: { dx: 80, dy: 430, s: 660, sx: 490 },
    ticks: [
      { tick: "tick1", doubt: "doubt1" },
      { tick: "tick2", doubt: "doubt2" },
      { tick: "tick3", doubt: "doubt3" },
    ],
  },
  chutes: {
    line: "Three chutes side by side, each with a sign, such as Approve, Deny, and Ask a person. A job drops down the one that is chosen, and the others dim.",
    width: 660,
    anchor: 330,
    height: 290,
    points: { in: { x: -215, y: 318 }, out: { x: -215, y: 560 } },
    parts: {
      "chute-approve": {},
      "chute-deny": {},
      "chute-person": {},
      "front-approve": {},
      "front-deny": {},
      "front-person": {},
      "light-approve": { o: 0 },
      "light-deny": { o: 0 },
      "light-person": { o: 0 },
      "chutes-glow": { o: 0 },
      "chutes-red": { o: 0 },
    },
    states: {
      rest: {},
      // The mouths light as a job comes.
      receiving: { "chutes-glow": { o: 1 } },
      working: { "chutes-glow": { o: 1 } },
      sending: { "chutes-glow": { o: 0.5 } },
      failed: { "chutes-red": { o: 1 } },
      dimmed: {
        "chute-approve": { o: 0.5 },
        "chute-deny": { o: 0.5 },
        "chute-person": { o: 0.5 },
      },
    },
    // Its signs are its words. They are its label, so it has no plate.
    slots: ["approve", "deny", "person"],
    shot: { dx: 0, dy: 430, s: 660, sx: 490 },
    exits: {
      approve: {
        x: -215,
        y: 318,
        light: "light-approve",
        dims: ["chute-approve", "front-approve"],
      },
      deny: {
        x: 0,
        y: 318,
        light: "light-deny",
        dims: ["chute-deny", "front-deny"],
      },
      person: {
        x: 215,
        y: 318,
        light: "light-person",
        dims: ["chute-person", "front-person"],
      },
    },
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

/** The photos' items: three cards, moving as one stack. */
const CARDS = ["card1", "card2", "card3"] as const;

/**
 * A stack of photos' forms, items, and marks, and where each sits before
 * the first step. It is drawn at the first station's way in. Each card
 * has a sharp photo, a blurred one, and a ring the agent can draw. The
 * ask is a bubble of its own, so the photos can stay where they are.
 */
export const PHOTO_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.5 },
  photos: { o: 0 },
  note: { o: 0 },
  reply: { o: 0 },
  // The stack: a little apart, as a hand would hold it.
  card1: { dx: -8, dy: -6, r: -5 },
  card2: {},
  card3: { dx: 8, dy: 6, r: 4 },
  ...Object.fromEntries(
    CARDS.flatMap((card) => [
      [`${card}-sharp`, {}],
      [`${card}-blur`, { o: 0 }],
      [`${card}-ring`, { d: 0 }],
    ]),
  ),
  ask: { o: 0, s: 0.4 },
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
  photos: {
    line: "A stack of three photos that moves as one: photos, a printed note, or a reply with a tick. A card can be blurred, or have a ring drawn on it.",
    forms: ["photos", "note", "reply"],
    items: CARDS,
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
