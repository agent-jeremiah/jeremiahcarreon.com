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
  /** The paths a job's items leave it by, one per item, such as pipes. */
  lanes?: readonly Lane[];
  /** Where a job's items line up to pass through it, front first. */
  queue?: readonly Point[];
  /** How far the items ride as they pass through it. They change at its middle. */
  through?: number;
  /** Where it stores a job's items, one per item, such as shelves. */
  racks?: readonly Point[];
  /** Its drawers, one per item, each with the card that shows it is filled. */
  drawers?: readonly Drawer[];
  /** The messages it can show, by name, and the part that shows each. */
  says?: Record<string, string>;
  /** The small tags an answer it shows carries. */
  tags?: readonly string[];
}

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

  // The objects the data warehouse job added. Each is drawn about its
  // anchor, in its own component, and stands its name on a plate under it.
  sources: {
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
  },
  "wash-arch": {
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
  },
  warehouse: {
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
  },
  "card-catalog": {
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
  },
  "chat-window": {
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

/** The crates' items: three, one from each source. */
const CRATES = ["crate1", "crate2", "crate3"] as const;

/**
 * Crates of data, and then a question: the parts that start the same in
 * every scene. Each crate has a raw shape, its own, and a clean one, the
 * same for all. Each has a card that indexes it, and a thread from its
 * card to its shelf, with a lit copy over it. Where each crate and card
 * starts is from the cast, so compile() puts those.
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
  crates: {
    line: "Crates of data, three at first, each its own shape until they are cleaned. Each gets a card. Then a question, and its answer.",
    forms: ["question", "answer"],
    items: CRATES,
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
