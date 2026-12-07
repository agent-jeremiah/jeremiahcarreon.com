// The kit objects only RMA photo review uses, with their full contract,
// and its job kind: a stack of photos. The label printer stays in the
// shared kit, src/kit/kit.ts, because other jobs use it too. Each object
// here is drawn by its own component in this folder, about its anchor,
// with its name on a plate under it.

import type { JobKindSpec, KitObject, Point } from "../../kit/kit";
import type { Change } from "../../lib/stage";

/** One way out of a station that has more than one, such as a chute. */
export interface Exit {
  x: number;
  y: number;
  light: string;
  dims: readonly string[];
}

/**
 * What this job's objects add to the kit's contract. Only its own verbs
 * read these fields.
 */
export interface RmaObject extends KitObject {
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

/** The agent at its bench: it lays photos out, and holds a glass. */
interface RobotBench extends RmaObject {
  spread: readonly Change[];
  tool: { part: string; x: number; y: number };
  holds: Point;
}

/** The rule book: its lines, ticked in turn. */
interface RuleBook extends RmaObject {
  ticks: readonly { tick: string; doubt: string }[];
}

/** The chutes: its ways out, by name. */
interface Chutes extends RmaObject {
  exits: Record<string, Exit>;
}

const CUSTOMER_PHONE = {
  name: "the customer's phone",
  role: "start",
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
} as const satisfies KitObject;

const ROBOT_BENCH = {
  name: "the robot at a bench",
  role: "agent",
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
} as const satisfies RobotBench;

const RULE_BOOK = {
  name: "the rule book",
  role: "system",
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
} as const satisfies RuleBook;

const CHUTES = {
  name: "the three chutes",
  role: "out",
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
} as const satisfies Chutes;

export const OBJECTS = {
  "customer-phone": CUSTOMER_PHONE,
  "robot-bench": ROBOT_BENCH,
  "rule-book": RULE_BOOK,
  chutes: CHUTES,
} as const satisfies Record<string, KitObject>;

/** The photos' items: three cards, moving as one stack. */
export const CARDS = ["card1", "card2", "card3"] as const;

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

/** The job's kind: a stack of photos, with its forms. */
export const KINDS = {
  photos: {
    line: "A stack of three photos that moves as one: photos, a printed note, or a reply with a tick. A card can be blurred, or have a ring drawn on it.",
    forms: ["photos", "note", "reply"],
    parts: PHOTO_PARTS,
  },
} as const satisfies Record<string, JobKindSpec>;
