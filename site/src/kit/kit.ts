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
// - A plain name, and a role: what it is to the work. The failure plan
//   reads the role, and so does the scene check, which offers the shared
//   object of the same role when it refuses one from another kit.
// - Slots, where it shows words the script gives it.
//
// The drawings are the components in this folder, one per object. The
// parts named here are the parts those drawings carry.

import type { Change, Frame } from "../lib/stage";
import type { VerbContext } from "./script";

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

/**
 * What a station is to the work: where it starts, a system that holds
 * records, the agent, a person who looks or signs, the way out, or other.
 */
export type Role = "start" | "system" | "agent" | "person" | "out" | "other";

/**
 * The parts a system's troubles move, by what each one does. The verbs in
 * script.ts that show a system's trouble read them, so two systems in one
 * scene never move each other's parts.
 */
export interface TroubleParts {
  /** It opens as it takes a job in, and shakes while a job waits. */
  drawer: string;
  /** The clock ring: its track, the part that fills, and its red. */
  ringTrack: string;
  ringFill: string;
  ringRed: string;
  /** The stamp arm, for a request that comes twice. */
  stamp: string;
  /** Three lights that blink in turn while it works. */
  lights: readonly [string, string, string];
}

export interface KitObject {
  /** One line on what it is, for a visitor's agent. */
  line: string;
  /** What to call it in a sentence, such as the writing desk. */
  name: string;
  role: Role;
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
  /** For a system: which of its parts plays each part of a trouble. */
  troubleParts?: TroubleParts;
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

/** Three lights blink in turn, as a system's do while it works. */
export const blinking = ([
  one,
  two,
  three,
]: TroubleParts["lights"]): Frame[] => [
  { pose: { [one]: { o: 1 } }, duration: 150 },
  { pose: { [one]: { o: 0.3 }, [two]: { o: 1 } }, duration: 150 },
  { pose: { [two]: { o: 0.3 }, [three]: { o: 1 } }, duration: 150 },
  { pose: { [three]: { o: 0.3 } }, duration: 150 },
];

/** What makes one shared system unlike the others. */
interface SystemSpec {
  line: string;
  name: string;
  /** The start of each of its parts' names, so no two systems share one. */
  prefix: string;
  /** Where a job goes into it and out of sight. */
  takes: Point;
  /** The part that opens as it takes a job in, and how it moves. */
  opens: readonly [string, Change];
  /** The part that moves as it sends a job on, and how. */
  sends: readonly [string, Change];
}

/**
 * A system with the records cabinet's kinds of parts, each named with its
 * own prefix: a clock ring, a stamp arm, three lights, and a part each to
 * take a job in and send it on. It stands where the cabinet would, with
 * the cabinet's ways in and out, so the job's arcs work for it too. Its
 * drawing is its own component in this folder.
 */
function system(
  spec: SystemSpec,
): KitObject & Required<Pick<KitObject, "height" | "takes" | "troubleParts">> {
  const { prefix, opens, sends } = spec;
  const trouble: TroubleParts = {
    drawer: opens[0],
    ringTrack: `${prefix}-ring-track`,
    ringFill: `${prefix}-ring-fill`,
    ringRed: `${prefix}-ring-red`,
    stamp: `${prefix}-stamp`,
    lights: [`${prefix}-light1`, `${prefix}-light2`, `${prefix}-light3`],
  };
  return {
    line: spec.line,
    name: spec.name,
    role: "system",
    width: 240,
    height: 398,
    anchor: 120,
    points: { in: { x: 70, y: 250 }, out: { x: 70, y: 300 } },
    parts: {
      [opens[0]]: {},
      [sends[0]]: {},
      ...each(trouble.lights, () => ({ o: 0.3 })),
      [trouble.ringTrack]: { o: 0 },
      [trouble.ringFill]: { d: 0, o: 0 },
      [trouble.ringRed]: { o: 0 },
      [trouble.stamp]: { r: -50, o: 0 },
    },
    states: {
      ...still,
      receiving: { [opens[0]]: opens[1] },
      sending: { [sends[0]]: sends[1] },
      failed: { [trouble.ringRed]: { o: 1 } },
    },
    slots: [],
    takes: spec.takes,
    motion: { working: blinking(trouble.lights) },
    troubleParts: trouble,
  };
}

export const KIT = {
  "front-desk": {
    line: "A desk with a monitor and one big yellow button. A person presses it to start the job.",
    name: "the front desk",
    role: "start",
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
    name: "the records cabinet",
    role: "system",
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
    // The parts its troubles move, by the names they always had.
    troubleParts: {
      drawer: "drawer1",
      ringTrack: "ring-track",
      ringFill: "ring-fill",
      ringRed: "ring-red",
      stamp: "stamp",
      lights: ["light1", "light2", "light3"],
    },
  },
  robot: {
    line: "The agent: the site's robot at its table. It reads, picks values, and asks a person when it must.",
    name: "the robot at its table",
    role: "agent",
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
    name: "the writing desk",
    role: "person",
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
    name: "the way out",
    role: "out",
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

  // Objects more than one job uses, first added by the eBay store agent.
  // The data warehouse job uses the robot at its counter, and RMA photo
  // review uses the label printer. Each is drawn about its anchor, in its
  // own component, and stands its name on a plate under it.
  "robot-counter": {
    line: "The agent: the site's robot behind a shop counter. It takes a job in, reads it, packs it, and hands on what a person must decide.",
    name: "the robot at a counter",
    role: "agent",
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
    name: "the label printer",
    role: "out",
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

  // Four more systems, so a scene can hold two or more, such as a calendar
  // and a price sheet. Each shows the cabinet's troubles with parts of its
  // own. The points below match each one's drawing.
  "wall-calendar": system({
    line: "A wall calendar with a grid of days and three lights: a system that holds dates, such as bookings or a staff rota.",
    name: "the wall calendar",
    prefix: "calendar",
    // The job goes onto a day, and the day lights up.
    takes: { x: 33, y: 411 },
    opens: ["calendar-day", { s: 1.35 }],
    // A note slides out from behind it.
    sends: ["calendar-note", { dx: 40 }],
  }),
  "sheet-board": system({
    line: "A spreadsheet on a board, a grid of cells with three lights: a system that holds a table, such as a price sheet or a stock list.",
    name: "the spreadsheet board",
    prefix: "sheet",
    // The job goes into a cell, and the cell lights up.
    takes: { x: 55, y: 417 },
    opens: ["sheet-cell", { s: 1.35 }],
    // A row slides out to the right.
    sends: ["sheet-row", { dx: 40 }],
  }),
  ledger: system({
    line: "A ledger open on a stand, with three lights: a system that holds money, such as accounts, payroll, or prices.",
    name: "the ledger",
    prefix: "ledger",
    // The job goes onto a line of the page, and the line lights up.
    takes: { x: 44, y: 401 },
    opens: ["ledger-entry", { s: 1.35 }],
    // Its ribbon is pulled down.
    sends: ["ledger-ribbon", { dy: 24 }],
  }),
  "card-index": system({
    line: "A box of index cards on a small table, with three lights: a system that holds customers and contacts, such as a CRM.",
    name: "the card index",
    prefix: "cards",
    // A card lifts, and the job is filed behind it.
    takes: { x: 40, y: 380 },
    opens: ["cards-front", { dy: -40 }],
    // A card at the back lifts out.
    sends: ["cards-back", { dy: -40 }],
  }),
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
/** A second alert's words on each device, hidden until it goes out. */
export const THENS = ["then-slack", "then-email", "then-text"] as const;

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
 * A kind of job: a line on what it is, its forms in order, and where its
 * parts sit before the first step. A kind that names no parts starts as
 * the sheet does. A job's folder may add a kind of its own.
 */
export interface JobKindSpec {
  line: string;
  forms: readonly string[];
  parts?:
    Record<string, Change> | ((ctx: VerbContext) => Record<string, Change>);
}

/** The job's kinds: each with its forms. A script names its kind. */
export const JOBS = {
  sheet: {
    line: "One sheet of paper: a slip, a record, a letter, an envelope, or a paper plane.",
    forms: SHEET_FORMS,
  },
} as const satisfies Record<string, JobKindSpec>;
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
