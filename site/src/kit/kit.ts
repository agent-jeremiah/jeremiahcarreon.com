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

import type { Change, Frame } from "../lib/stage.ts";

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

export interface KitObject {
  /** One line on what it is, for a visitor's agent. */
  line: string;
  width: number;
  /** The x of its middle, from its left edge. */
  anchor: number;
  points: { in: Point; out: Point };
  /** Its parts, and where each sits at rest. */
  parts: Record<string, Change>;
  /** Each state, as changes to its parts. */
  states: Record<State, Record<string, Change>>;
  /** The words it can show, which the script gives it. */
  slots: string[];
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
  },
  robot: {
    line: "The agent: the site's robot at its table. It reads, picks values, and asks a person when it must.",
    width: 640,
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
  },
  "writing-desk": {
    line: "A coral writing desk with a lamp, where a letter or form is filled in and signed.",
    width: 340,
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
  },
  "way-out": {
    line: "The way out: a mailbox, a fax machine, and an inbox, side by side. Each is a button.",
    width: 400,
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
  },
} as const satisfies Record<string, KitObject>;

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
