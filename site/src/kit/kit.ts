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
  /** Its wires to the next station, such as a service's line to its dial. */
  wires?: Wires;
  /** Its dials and graph, which the wires of the station before it feed. */
  gauges?: Gauges;
  /** A log it shows in place of its face, with one line that lights. */
  log?: LogStrip;
  /** A person's hand that taps it, and what moves when it does. */
  taps?: Taps;
}

/** One wire: a light it starts at, and a pulse of its own that runs it. */
export interface WireLine {
  /** The light, and the red that shows over it. */
  light: string;
  red: string;
  /** Its own pulse, when the job is not the one that runs it. */
  pulse: string;
  /** The light's middle, from the anchor and from the top. */
  x: number;
  y: number;
}

/**
 * The wires out of a station's right side. Each leaves its port, rises,
 * crosses to the next station at its height less WIRE.lift, and drops into
 * that station's dial. So the station with the dials stands right after.
 */
export interface Wires {
  /** Where the wires leave its right side, from its anchor. */
  port: number;
  lines: readonly WireLine[];
}

/** One dial: its needle, the red ring that shows when it is over. */
export interface Gauge {
  needle: string;
  red: string;
  /** Its middle, from the anchor and from the top. */
  x: number;
  y: number;
}

export interface Gauges {
  /** How big each dial is. */
  r: number;
  /** Where a needle rests, and where its red part starts, in degrees. */
  rest: number;
  red: number;
  lines: readonly Gauge[];
  /** The line graph, which draws, and the spike that draws when one is over. */
  graph: string;
  spike: string;
}

export interface LogStrip {
  /** What it shows at rest, the log that takes its place, and the line that lights. */
  face: string;
  strip: string;
  hit: string;
  /** The line's words, drawn over the job, which move with the strip. */
  words: string;
  /** Where the line starts, from the anchor and from the top. */
  line: Point;
}

export interface Taps {
  /** The hand, the ring where it taps, and the body that buzzes. */
  hand: string;
  ring: string;
  body: string;
}

/** The shape of a wire between two stations: up, across, and down. */
export const WIRE = { rise: 24, lift: 34, drop: 30 } as const;
/** The heights of the three wires, from the top, for the rack and the wall. */
export const WIRE_YS = [300, 395, 490] as const;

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

  // The objects monitoring and observability added. Each is drawn about
  // its anchor, in its own component. The rack's wires run to its right
  // edge, and the wall's run on from its left edge to its dials, so the
  // wall stands right after the rack.
  "service-rack": {
    line: "A rack of three small services, each a box with a heartbeat light. Each sends its pulse along a wire to the next station's dials.",
    width: 280,
    anchor: 90,
    height: 380,
    points: { in: { x: -36, y: 395 }, out: { x: 60, y: 395 } },
    parts: {
      "rack-lamp": { o: 0.35 },
      "rack-red": { o: 0 },
      "light-a": {},
      "light-b": {},
      "light-c": {},
      "light-a-red": { o: 0 },
      "light-b-red": { o: 0 },
      "light-c-red": { o: 0 },
      "pulse-a": { o: 0, s: 0.5 },
      "pulse-b": { o: 0, s: 0.5 },
      "pulse-c": { o: 0, s: 0.5 },
    },
    states: {
      rest: {},
      // Its lamp comes on.
      receiving: { "rack-lamp": { o: 1 } },
      // Its lights swell a little.
      working: {
        "light-a": { s: 1.2 },
        "light-b": { s: 1.2 },
        "light-c": { s: 1.2 },
      },
      // Its lights swell as they send.
      sending: {
        "light-a": { s: 1.4 },
        "light-b": { s: 1.4 },
        "light-c": { s: 1.4 },
      },
      // Its lamp goes red.
      failed: { "rack-red": { o: 1 } },
      dimmed: { "rack-lamp": { o: 0.1 } },
    },
    slots: [],
    shot: { dx: 30, dy: 430, s: 600, sx: 460 },
    wires: {
      port: 60,
      lines: [
        {
          light: "light-a",
          red: "light-a-red",
          pulse: "pulse-a",
          x: -36,
          y: WIRE_YS[0],
        },
        {
          light: "light-b",
          red: "light-b-red",
          pulse: "pulse-b",
          x: -36,
          y: WIRE_YS[1],
        },
        {
          light: "light-c",
          red: "light-c-red",
          pulse: "pulse-c",
          x: -36,
          y: WIRE_YS[2],
        },
      ],
    },
  },
  "dashboard-wall": {
    line: "A dashboard on a stand: three dials and a line graph. It can give way to a log strip, where one line lights.",
    width: 420,
    anchor: 210,
    height: 380,
    points: { in: { x: -165, y: 395 }, out: { x: -165, y: 395 } },
    parts: {
      "wall-glow": { o: 0 },
      "wall-lamp": { o: 0.35 },
      "wall-red": { o: 0 },
      "wall-face": {},
      "needle-a": { r: -40 },
      "needle-b": { r: -40 },
      "needle-c": { r: -40 },
      "dial-a-red": { o: 0 },
      "dial-b-red": { o: 0 },
      "dial-c-red": { o: 0 },
      "graph-line": { d: 1 },
      "graph-spike": { d: 0 },
      "log-strip": { o: 0, dy: -30 },
      "log-hit": { o: 0 },
      "log-words": { o: 0, dy: -30 },
    },
    states: {
      rest: {},
      // Its screen glows as word comes in.
      receiving: { "wall-glow": { o: 1 } },
      working: { "wall-lamp": { o: 1 } },
      sending: { "wall-glow": { o: 0.5 } },
      failed: { "wall-red": { o: 1 } },
      dimmed: { "wall-lamp": { o: 0.1 } },
    },
    slots: ["cause"],
    // Sized so its neighbours' words are whole on a wide screen, where
    // they show, and out of the picture on a phone, where they don't.
    shot: { dx: -10, dy: 430, s: 640, sx: 510 },
    gauges: {
      r: 40,
      rest: -40,
      red: 50,
      lines: [
        { needle: "needle-a", red: "dial-a-red", x: -125, y: WIRE_YS[0] },
        { needle: "needle-b", red: "dial-b-red", x: -125, y: WIRE_YS[1] },
        { needle: "needle-c", red: "dial-c-red", x: -125, y: WIRE_YS[2] },
      ],
      graph: "graph-line",
      spike: "graph-spike",
    },
    log: {
      face: "wall-face",
      strip: "log-strip",
      hit: "log-hit",
      words: "log-words",
      line: { x: -150, y: 420 },
    },
  },
  "on-call-phone": {
    line: "A phone on a small table, for the person on call. It buzzes with an alert, and a person's hand taps it to take it.",
    width: 300,
    anchor: 150,
    height: 310,
    points: { in: { x: 0, y: 400 }, out: { x: 0, y: 400 } },
    parts: {
      "phone-body": {},
      "phone-screen": {},
      "phone-glow": { o: 0 },
      "phone-alarm": { o: 0 },
      "phone-on-it": { o: 0 },
      "phone-on-it-words": { o: 0 },
      "tap-hand": { dx: 170, dy: 150, o: 0 },
      "tap-ring": { o: 0, s: 0.4 },
    },
    states: {
      rest: {},
      // Its screen lights.
      receiving: { "phone-glow": { o: 1 } },
      // The hand comes to it.
      working: { "tap-hand": { dx: 0, dy: 0, o: 1 } },
      // It shows that someone has it.
      sending: { "phone-on-it": { o: 1 }, "phone-on-it-words": { o: 1 } },
      // It shows the alarm.
      failed: { "phone-alarm": { o: 1 } },
      dimmed: { "phone-screen": { o: 0.4 } },
    },
    slots: ["taken"],
    shot: { dx: 0, dy: 440, s: 620, sx: 440 },
    taps: { hand: "tap-hand", ring: "tap-ring", body: "phone-body" },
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
 * The heartbeat's forms and where each sits before the first step: a pulse
 * of light, and the same pulse in red when its service is over its limit.
 * It is drawn at the first station's way in.
 */
export const PULSE_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.5 },
  pulse: { o: 0 },
  alarm: { o: 0 },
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
  pulse: {
    line: "A heartbeat: a small pulse of light on a wire, or the same pulse in red when its service is over its limit.",
    forms: ["pulse", "alarm"],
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
