// The kit objects only the REST APIs job uses, with their full contract,
// and its job kind: the order, drawn as a parcel. Each object here is
// drawn by its own component in this folder, about its anchor, with its
// name on a plate under it.

import type { JobKindSpec, KitObject, Point } from "../../kit/kit";
import type { Change, Frame } from "../../lib/stage";

/**
 * An API's gate. A job is held to its cut-out to check its shape, and its
 * stamp arm marks a job that came before.
 */
export interface GateObject extends KitObject {
  /** A cut-out in the shape of a job, where a job is held to check its shape. */
  cutout: Point;
  /** The job's forms that fit its cut-out. Any other is turned back. */
  fits: readonly string[];
  /**
   * Its stamp arm: where it comes down on a job that came before, the part
   * that swings, how that part lies when down, and the mark it leaves.
   */
  stamps: { at: Point; arm: string; down: Change; mark: string };
}

/** A station with a tray, where a job waits. */
export interface TrayObject extends KitObject {
  /** A tray where a job waits, and the clock on it as it runs. */
  tray: { at: Point; clock: readonly Frame[] };
}

/** Whether a station is an API's gate, with a cut-out. */
export const isGate = (kit: KitObject): kit is GateObject => "cutout" in kit;

/** Whether a station has a tray where a job waits. */
export const hasTray = (kit: KitObject): kit is TrayObject => "tray" in kit;

const CART_STORE = {
  name: "the shop with a cart",
  role: "start",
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
} as const satisfies KitObject;

const API_GATE = {
  name: "the gate booth",
  role: "agent",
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
} as const satisfies GateObject;

const ERP_CABINET = {
  name: "the ERP cabinet",
  role: "system",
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
} as const satisfies TrayObject;

const ANTENNA = {
  name: "the antenna",
  role: "out",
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
} as const satisfies KitObject;

const WAREHOUSE = {
  name: "the small warehouse",
  role: "system",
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
} as const satisfies KitObject;

const OFFICE = {
  name: "the office building",
  role: "system",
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
} as const satisfies KitObject;

export const OBJECTS = {
  "cart-store": CART_STORE,
  "api-gate": API_GATE,
  "erp-cabinet": ERP_CABINET,
  antenna: ANTENNA,
  // Its kit name is warehouse-building. The data warehouse job has an
  // object named warehouse too, and no two folders may share a name. Its
  // label on stage is still "Warehouse".
  "warehouse-building": WAREHOUSE,
  office: OFFICE,
} as const satisfies Record<string, KitObject>;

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

/** The job's kind: the order, drawn as a parcel, with its forms. */
export const KINDS = {
  parcel: {
    line: "An order, drawn as a flat parcel with a coral star tag: a parcel, one with a corner missing, a pulse of light, or a card that says what is wrong.",
    forms: ["parcel", "notched", "pulse", "card"],
    parts: PARCEL_PARTS,
  },
} as const satisfies Record<string, JobKindSpec>;
