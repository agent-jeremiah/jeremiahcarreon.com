// The kit objects only monitoring and observability uses, with their full
// contract, and its job kind: the heartbeat. Each object here is drawn by
// its own component in this folder, about its anchor, with its name on a
// plate under it. The rack's wires run to its right edge, and the wall's
// run on from its left edge to its dials, so the wall stands right after
// the rack.

import type { JobKindSpec, KitObject, Point } from "../../kit/kit";
import type { Change } from "../../lib/stage";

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

/** A station with wires to the next station, such as a service's line to its dial. */
export interface WiredObject extends KitObject {
  wires: Wires;
}

/** A station with dials and a graph, which the wires of the one before feed. */
export interface GaugedObject extends KitObject {
  gauges: Gauges;
  /** A log it shows in place of its face, with one line that lights. */
  log: LogStrip;
}

/** A station a person's hand taps. */
export interface TappedObject extends KitObject {
  taps: Taps;
}

/** The shape of a wire between two stations: up, across, and down. */
export const WIRE = { rise: 24, lift: 34, drop: 30 } as const;
/** The heights of the three wires, from the top, for the rack and the wall. */
export const WIRE_YS = [300, 395, 490] as const;

const SERVICE_RACK = {
  name: "the service rack",
  role: "system",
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
} as const satisfies WiredObject;

const DASHBOARD_WALL = {
  name: "the dashboard",
  role: "system",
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
} as const satisfies GaugedObject;

const ON_CALL_PHONE = {
  name: "the on-call phone",
  role: "person",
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
} as const satisfies TappedObject;

export const OBJECTS = {
  "service-rack": SERVICE_RACK,
  "dashboard-wall": DASHBOARD_WALL,
  "on-call-phone": ON_CALL_PHONE,
} as const satisfies Record<string, KitObject>;

// What a station of the cast has, from its contract. The verbs ask these,
// so a station without wires, dials, a log, or a hand says so.
const isWired = (kit: KitObject): kit is WiredObject => "wires" in kit;
const isGauged = (kit: KitObject): kit is GaugedObject =>
  "gauges" in kit && "log" in kit;
const isTapped = (kit: KitObject): kit is TappedObject => "taps" in kit;

/** A station's wires, if it has them. */
export const wiresOf = (kit: KitObject): Wires | undefined =>
  isWired(kit) ? kit.wires : undefined;
/** A station's dials, if it has them. */
export const gaugesOf = (kit: KitObject): Gauges | undefined =>
  isGauged(kit) ? kit.gauges : undefined;
/** A station's log, if it has one. */
export const logOf = (kit: KitObject): LogStrip | undefined =>
  isGauged(kit) ? kit.log : undefined;
/** The hand that taps a station, if one does. */
export const tapsOf = (kit: KitObject): Taps | undefined =>
  isTapped(kit) ? kit.taps : undefined;

/**
 * The heartbeat's forms and where each sits before the first step: a pulse
 * of light, and the same pulse in red when its service is over its limit.
 * It is drawn at the first station's way in. The big beacon's amber light
 * starts off too: it comes on when someone takes the alert.
 */
export const PULSE_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.5 },
  pulse: { o: 0 },
  alarm: { o: 0 },
  "beacon-amber": { o: 0 },
};

/** The job's kind: the heartbeat, with its forms. */
export const KINDS = {
  pulse: {
    line: "A heartbeat: a small pulse of light on a wire, or the same pulse in red when its service is over its limit.",
    forms: ["pulse", "alarm"],
    parts: PULSE_PARTS,
  },
} as const satisfies Record<string, JobKindSpec>;
