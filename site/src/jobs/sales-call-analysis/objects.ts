// The kit objects only sales call analysis uses, with their full
// contract, and its job kind: the call. Each object here is drawn by its
// own component in this folder, about its anchor, with its name on a
// plate under it.
//
// The agent's desk has three fields the shared contract does not: where
// it holds what it gives back, its checklist, and a person's hand. They
// are in its own type, RobotDesk, below.

import {
  each,
  type JobKindSpec,
  type KitObject,
  type Point,
} from "../../kit/kit";
import type { Change } from "../../lib/stage";

/** One item of a checklist: the mark it gets, and the job's line it matches. */
export interface CheckItem {
  /** The part that shows the mark: a tick if ok, a dash if not. */
  mark: string;
  ok: boolean;
  /** The job's part that lights while the item is checked. */
  line: string;
  /** Where the checker looks as it reads that line. */
  look: Record<string, Change>;
}

/** A person's hand that comes to take a thing a station keeps. */
export interface Hand {
  /** The hand, and the thing it takes. Each is a part. */
  part: string;
  item: string;
  /** Where the two go together once the hand has it. */
  lift: { dx: number; dy: number };
}

/** A kit object with this job's own fields. Each is optional. */
export interface CallObject extends KitObject {
  /** Where it holds a job it gives back while it works on it, such as a transcript it reads. */
  holds?: Point;
  /** What it checks a job against, in order. Each item's mark, and the line of the job it matches. */
  checklist?: readonly CheckItem[];
  /** A person's hand that comes to take a thing it keeps, such as a recording, to listen. */
  hand?: Hand;
}

/** The agent at its desk: it holds, it checks, and a hand can come to it. */
interface RobotDesk extends CallObject {
  holds: Point;
  checklist: readonly CheckItem[];
  hand: Hand;
}

const CALL_DESK = {
  name: "the desk phone",
  role: "start",
  line: "A desk phone with a sound wave over it while a call is on, and a recorder beside it. When the call ends, the wave goes flat and a cassette pops out.",
  width: 440,
  anchor: 220,
  // The table, with the phone and the recorder on it.
  height: 202,
  // The recorder's slot, and just over it.
  // The cassette pops out to just over the recorder, clear of the top
  // of its close shot.
  points: { in: { x: 100, y: 385 }, out: { x: 100, y: 352 } },
  parts: {
    wave: {},
    "wave-flat": { o: 0 },
    "rec-light": {},
    eject: {},
    "call-glow": { o: 0 },
    "call-red": { o: 0 },
  },
  states: {
    rest: {},
    // The phone's screen lights as a call comes in.
    receiving: { "call-glow": { o: 1 } },
    // The call ends: the wave starts to fall.
    working: { wave: { sx: 0.6 } },
    // The eject key goes down.
    sending: { eject: { dy: 5 } },
    failed: { "call-red": { o: 1 } },
    dimmed: { "rec-light": { o: 0.3 } },
  },
  slots: [],
  // Close in, so the phone and the recorder read. Room above for the
  // cassette as it rises, and under for the plate.
  shot: { dx: 0, dy: 460, s: 534, sx: 400 },
  motion: {
    // The wave falls flat, and the recorder's light goes out.
    working: [
      { pose: { wave: { sx: 0.35 } }, duration: 300 },
      {
        pose: { wave: { sx: 0.12 }, "rec-light": { o: 0.4 } },
        duration: 300,
      },
      {
        pose: { wave: { sx: 0.04, o: 0 }, "wave-flat": { o: 1 } },
        duration: 300,
      },
      { pose: { "rec-light": { o: 0 } }, duration: 200 },
    ],
  },
} as const satisfies KitObject;

const ROBOT_DESK = {
  name: "the robot at a desk",
  role: "agent",
  line: "The agent: the site's robot at a desk, with a clipboard. A slot in the desk takes a recording in, and a transcript rolls out. It checks, writes up, and asks a person when it can't tell.",
  width: 600,
  anchor: 300,
  height: 400,
  // Over the slot, and the card's place on the right.
  points: { in: { x: -190, y: 380 }, out: { x: 190, y: 345 } },
  parts: {
    pupils: {},
    "eyes-shut": { o: 0 },
    arm: {},
    "slot-light": { o: 0.3 },
    "slot-red": { o: 0 },
    check1: { o: 0 },
    check2: { o: 0 },
    check3: { o: 0 },
    check4: { o: 0 },
    // The recording it keeps, down in the slot.
    kept: { dy: 70, o: 0 },
    // A person's hand, up out of sight.
    "listen-hand": { dy: -320, o: 0 },
  },
  states: {
    rest: {},
    // The slot's light comes on, and it looks down at it.
    receiving: { "slot-light": { o: 1 }, pupils: { dx: -18, dy: 8 } },
    // Its arm points at the work.
    working: { arm: { r: -35 } },
    // Its arm points the way the job goes.
    sending: { arm: { r: 30 } },
    // It stops, and looks up. The slot's light goes red.
    failed: { "slot-red": { o: 1 }, pupils: { dx: 0, dy: -10 } },
    dimmed: { "eyes-shut": { o: 1 }, pupils: { o: 0 } },
  },
  slots: [],
  shot: { dx: 0, dy: 430, s: 660, sx: 480 },
  // The job goes down into the slot, out of sight. What it gives back
  // starts there too, and rises to where it holds it.
  takes: { x: -190, y: 515 },
  holds: { x: -190, y: 332 },
  motion: {
    // The slot's light blinks while it works.
    working: [
      { pose: { "slot-light": { o: 0.3 } }, duration: 150 },
      { pose: { "slot-light": { o: 1 } }, duration: 150 },
      { pose: { "slot-light": { o: 0.3 } }, duration: 150 },
      { pose: { "slot-light": { o: 1 } }, duration: 150 },
    ],
  },
  watching: [
    { pupils: { dx: -14, dy: -8 } },
    { pupils: { dx: -18, dy: 6 } },
    { pupils: { dx: -10, dy: 2 } },
  ],
  looks: {
    left: { pupils: { dx: -22, dy: -6 } },
    right: { pupils: { dx: 22, dy: -2 } },
    down: { pupils: { dx: 0, dy: 8 } },
  },
  // Down the clipboard, each item against a line of the transcript.
  checklist: [
    {
      mark: "check1",
      ok: true,
      line: "tline1",
      look: { pupils: { dx: -22, dy: -10 } },
    },
    {
      mark: "check2",
      ok: true,
      line: "tline3",
      look: { pupils: { dx: -22, dy: -4 } },
    },
    {
      mark: "check3",
      ok: false,
      line: "tline5",
      look: { pupils: { dx: -22, dy: 2 } },
    },
    {
      mark: "check4",
      ok: true,
      line: "tline6",
      look: { pupils: { dx: -22, dy: 6 } },
    },
  ],
  hand: { part: "listen-hand", item: "kept", lift: { dx: 30, dy: -110 } },
} as const satisfies RobotDesk;

const TEAM_BOARD = {
  name: "the team board",
  role: "out",
  line: "A team board on a stand, with cards pinned to it and one place free, and a manager's phone beside it with a bell. Work that is done is pinned here.",
  width: 460,
  anchor: 200,
  height: 380,
  // The free place on the board.
  points: { in: { x: 59, y: 420 }, out: { x: 59, y: 420 } },
  parts: {
    "board-glow": { o: 0 },
    pin: { o: 0, s: 0.4 },
    "board-bell": {},
    "phone-screen": { o: 0.3 },
    "phone-red": { o: 0 },
  },
  states: {
    rest: {},
    // The free place glows as a card comes to it.
    receiving: { "board-glow": { o: 1 } },
    // The phone's screen lights.
    working: { "phone-screen": { o: 1 } },
    sending: { "board-glow": { o: 0.5 } },
    failed: { "phone-red": { o: 1 } },
    dimmed: { "phone-screen": { o: 0.1 } },
  },
  slots: [],
  // Room on the left, so a card coming from the agent shows as it comes.
  shot: { dx: -63, dy: 430, s: 680, sx: 480 },
  motion: {
    // The pin goes in, and the bell on the phone rings.
    working: [
      { pose: { pin: { o: 1, s: 1.3 } }, duration: 150 },
      { pose: { pin: { s: 1 } }, duration: 150 },
      {
        pose: { "phone-screen": { o: 1 }, "board-bell": { r: 16, s: 1.15 } },
        duration: 110,
      },
      { pose: { "board-bell": { r: -14 } }, duration: 110 },
      { pose: { "board-bell": { r: 10 } }, duration: 110 },
      { pose: { "board-bell": { r: -6 } }, duration: 110 },
      { pose: { "board-bell": { r: 0, s: 1 } }, duration: 120 },
    ],
  },
} as const satisfies KitObject;

export const OBJECTS = {
  "call-desk": CALL_DESK,
  "robot-desk": ROBOT_DESK,
  "team-board": TEAM_BOARD,
} as const satisfies Record<string, CallObject>;

/**
 * A call's forms and marks, and where each sits before the first step: a
 * cassette, a transcript with its lines and its gaps, and a card with its
 * lines, its note chips, and its "unsure" tag. It is drawn at the
 * recorder's slot.
 */
export const CALL_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.5 },
  cassette: { o: 0 },
  transcript: { o: 0 },
  card: { o: 0 },
  ...each(
    Array.from({ length: 7 }, (_, at) => `tline${String(at + 1)}`),
    () => ({ o: 0 }),
  ),
  missing: { o: 0 },
  cline1: { sx: 0 },
  cline2: { sx: 0 },
  cline3: { sx: 0 },
  note1: { o: 0, s: 0.4 },
  note2: { o: 0, s: 0.4 },
  unsure: { o: 0, s: 0.6 },
};

/**
 * What a form builds, part by part, as it is written, and the tag it takes
 * when the work under it had something missing.
 */
export const WRITES: Record<string, { builds: string[]; unsure?: string }> = {
  card: {
    builds: ["cline1", "cline2", "cline3", "note1", "note2"],
    unsure: "unsure",
  },
};

/** The job's kind: the call, with its forms. */
export const KINDS = {
  call: {
    line: "A call: a cassette with the recording, a transcript in two colors, one for each speaker, or a card with a summary and coaching notes.",
    forms: ["cassette", "transcript", "card"],
    parts: CALL_PARTS,
  },
} as const satisfies Record<string, JobKindSpec>;
