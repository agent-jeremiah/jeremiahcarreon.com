// The kit objects only SQL reporting uses, with their full contract, and
// its job kind: the report. Each object here is drawn by its own component
// in this folder, about its anchor, with its name on a plate under it.
//
// The database and the easel have fields the shared contract does not:
// where an answer comes out, how the lights crawl when it is slow, the
// part a hand adds, the bars of a chart, and what a job lifts off as it
// leaves. They are in this job's own type, ReportObject, below. So is the
// report kind's own, ReportKind.

import {
  each,
  type JobKindSpec,
  type KitObject,
  type Point,
  type StockItem,
} from "../../kit/kit";
import type { Change, Frame } from "../../lib/stage";

/**
 * The chart on the easel's board, about the board's middle: its bars,
 * each with its middle along the floor and its height, and the line
 * they stand on. The job's chart form draws the same chart, so it can
 * lift off the board without a jump. No numbers on it.
 */
export const CHART = {
  /** The board's middle, from the top of the drawing. */
  y: 355,
  /** The line the bars stand on, from the board's middle. */
  base: 70,
  /** Each bar's width. */
  width: 36,
  bars: [
    { part: "bar1", x: -62, h: 105 },
    { part: "bar2", x: 0, h: 150 },
    { part: "bar3", x: 62, h: 67.5 },
  ],
} as const;

/**
 * The table's rows, each a bar lying down, by its middle from the job's.
 * Each is two thirds of its bar on the chart, which it becomes when it
 * stands up and grows by half.
 */
export const REPORT_ROWS: readonly StockItem[] = [
  { part: "rowbar1", x: 0, y: -25 },
  { part: "rowbar2", x: 15, y: 15 },
  { part: "rowbar3", x: -12.5, y: 55 },
];

/** A kit object with this job's own fields. Each is optional. */
export interface ReportObject extends KitObject {
  /** Where an answer comes out of it, such as the front of a drawer. */
  gives?: Point;
  /** How its lights crawl when it is slow. */
  crawl?: readonly Frame[];
  /**
   * A part a hand adds to it, such as a tab on a drawer. Each rests with
   * the hand, out of sight, and both come in together.
   */
  adds?: { part: string; hand: string };
  /** Its bars, where the rows of a table stand up into a chart. */
  plots?: readonly StockItem[];
  /** What a job lifts off it as it leaves: the form it takes, and the parts that go. */
  lifts?: { form: string; parts: readonly string[] };
}

const ASKER = {
  name: "the person who asks",
  role: "start",
  line: "A person standing, drawn as a round-headed figure in steel. A question comes out of it as a speech bubble.",
  width: 320,
  anchor: 110,
  height: 275,
  points: { in: { x: 20, y: 360 }, out: { x: 60, y: 240 } },
  parts: {
    "asker-arm": {},
    "asker-eyes": {},
    "asker-mouth": { o: 0 },
  },
  states: {
    rest: {},
    // It looks up at what it said.
    receiving: { "asker-eyes": { dx: 5, dy: -6 } },
    // It raises a hand.
    working: { "asker-arm": { r: -140 } },
    // It speaks.
    sending: { "asker-mouth": { o: 1 } },
    failed: { "asker-eyes": { dy: 5 } },
    dimmed: { "asker-eyes": { o: 0.3 } },
  },
  slots: [],
  // Tall enough for the query card over its head.
  shot: { dx: 50, dy: 410, s: 640, sx: 520 },
  motion: {
    // The hand waves once, and comes down.
    working: [
      { pose: { "asker-arm": { r: -152 } }, duration: 200, ease: "out" },
      { pose: { "asker-arm": { r: -128 } }, duration: 150 },
      { pose: { "asker-arm": { r: -152 } }, duration: 150 },
      { pose: { "asker-arm": { r: 0 } }, duration: 300, ease: "inOut" },
    ],
  },
} as const satisfies KitObject;

const DATABASE = {
  name: "the database",
  role: "system",
  line: "A database, drawn as a cabinet of flat drawers with labels. A query goes in the slot on top, and a table of rows comes out of a drawer.",
  width: 360,
  anchor: 150,
  height: 360,
  points: { in: { x: 0, y: 225 }, out: { x: 160, y: 380 } },
  parts: {
    "db-slot-glow": { o: 0 },
    "db-drawer1": {},
    "db-glow1": { o: 0 },
    "db-glow2": { o: 0 },
    "db-light1": { o: 0.3 },
    "db-light2": { o: 0.3 },
    "db-light3": { o: 0.3 },
    "db-light4": { o: 0.3 },
    "db-light5": { o: 0.3 },
    "db-lamp": { o: 0.35 },
    "db-red": { o: 0 },
    // The tab rests with the hand, down and to the left, out of sight.
    "index-tab": { dx: -60, dy: 220, o: 0 },
    "db-hand": { dx: -60, dy: 220, o: 0 },
  },
  states: {
    rest: {},
    // The slot lights to take the query in.
    receiving: { "db-slot-glow": { o: 1 } },
    // Two drawers light: the ones the query reads.
    working: { "db-glow1": { o: 1 }, "db-glow2": { o: 1 } },
    // The top drawer comes out a little.
    sending: { "db-drawer1": { s: 1.05 } },
    // It is slow: a red light.
    failed: { "db-red": { o: 1 } },
    dimmed: { "db-lamp": { o: 0.1 } },
  },
  slots: ["drawer1", "drawer2", "drawer3", "drawer4", "drawer5", "index"],
  // Wide enough for the tab on the left and the table on the right.
  shot: { dx: 20, dy: 410, s: 640, sx: 500 },
  // The query goes into the slot on top, and out of sight.
  takes: { x: 0, y: 262 },
  // The table comes out of the front of the top drawer.
  gives: { x: 60, y: 307 },
  motion: {
    // At work, the two drawers' lights blink, quick.
    working: [
      { pose: { "db-light1": { o: 1 } }, duration: 150 },
      { pose: { "db-light2": { o: 1 } }, duration: 150 },
      {
        pose: { "db-light1": { o: 0.3 }, "db-light2": { o: 0.3 } },
        duration: 150,
      },
      {
        pose: { "db-light1": { o: 1 }, "db-light2": { o: 1 } },
        duration: 150,
      },
    ],
  },
  // Slow, its lights crawl down every drawer, one by one.
  crawl: [
    { pose: { "db-light1": { o: 1 } }, duration: 270, ease: "linear" },
    {
      pose: { "db-light1": { o: 0.3 }, "db-light2": { o: 1 } },
      duration: 270,
      ease: "linear",
    },
    {
      pose: { "db-light2": { o: 0.3 }, "db-light3": { o: 1 } },
      duration: 270,
      ease: "linear",
    },
    {
      pose: { "db-light3": { o: 0.3 }, "db-light4": { o: 1 } },
      duration: 270,
      ease: "linear",
    },
    {
      pose: { "db-light4": { o: 0.3 }, "db-light5": { o: 1 } },
      duration: 270,
      ease: "linear",
    },
    { pose: { "db-light5": { o: 0.3 } }, duration: 270, ease: "linear" },
  ],
  adds: { part: "index-tab", hand: "db-hand" },
} as const satisfies ReportObject;

const EASEL = {
  name: "the easel",
  role: "out",
  line: "An easel with a board and a small lamp. The rows of a table stand up on it as a bar chart with no numbers.",
  width: 300,
  anchor: 150,
  height: 390,
  points: { in: { x: 0, y: CHART.y }, out: { x: 0, y: CHART.y } },
  parts: {
    "easel-board": {},
    "easel-lamp": { o: 0.35 },
    "easel-red": { o: 0 },
    ...each(
      CHART.bars.map((one) => one.part),
      () => ({ o: 0 }),
    ),
  },
  states: {
    rest: {},
    receiving: { "easel-lamp": { o: 1 } },
    // The board swells a little as the chart takes shape.
    working: { "easel-board": { s: 1.03 } },
    sending: { "easel-board": { dy: -6 } },
    failed: { "easel-red": { o: 1 } },
    dimmed: { "easel-lamp": { o: 0.1 } },
  },
  slots: ["channel1", "channel2", "channel3"],
  shot: { dx: 0, dy: 410, s: 640, sx: 500 },
  // Each bar, where its middle is drawn.
  plots: CHART.bars.map((one) => ({
    part: one.part,
    x: one.x,
    y: CHART.y + CHART.base - one.h / 2,
  })),
  // The chart leaves as a chart, and its bars go with it.
  lifts: { form: "chart", parts: CHART.bars.map((one) => one.part) },
} as const satisfies ReportObject;

const CALENDAR = {
  name: "the wall calendar",
  role: "other",
  line: "A wall calendar on a stand. A page turns when a report is due, and the day it goes out lights.",
  width: 260,
  anchor: 130,
  height: 348,
  points: { in: { x: 0, y: 360 }, out: { x: 0, y: 360 } },
  parts: {
    "cal-page": {},
    "cal-mark": { o: 0 },
    "cal-lamp": { o: 0.35 },
    "cal-red": { o: 0 },
  },
  states: {
    rest: {},
    receiving: { "cal-lamp": { o: 1 } },
    working: { "cal-page": { s: 1.02 } },
    // The page turns, and the day on the next one lights.
    sending: {
      "cal-page": { dy: -80, r: -14, o: 0 },
      "cal-mark": { o: 1 },
    },
    failed: { "cal-red": { o: 1 } },
    dimmed: { "cal-lamp": { o: 0.1 } },
  },
  slots: [],
  shot: { dx: 0, dy: 410, s: 640, sx: 500 },
  motion: {
    // The page lifts at its corner before it turns.
    working: [
      { pose: { "cal-page": { r: 4 } }, duration: 120 },
      { pose: { "cal-page": { r: -3 } }, duration: 120 },
      { pose: { "cal-page": { r: 0 } }, duration: 120 },
    ],
  },
} as const satisfies KitObject;

/** Its own objects, by their names in its kit. */
export const OBJECTS = {
  asker: ASKER,
  database: DATABASE,
  easel: EASEL,
  calendar: CALENDAR,
} as const satisfies Record<string, ReportObject>;

/**
 * The report's forms and marks, and where each sits before the first
 * step. It is drawn at the mouth of the person who asks.
 */
export const REPORT_PARTS: Record<string, Change> = {
  job: { o: 0, s: 0.5 },
  question: { o: 0 },
  query: { o: 0 },
  sql1: { o: 0 },
  sql2: { o: 0 },
  sql3: { o: 0 },
  table: { o: 0 },
  ...each(
    REPORT_ROWS.map((one) => one.part),
    () => ({}),
  ),
  chart: { o: 0 },
  envelope: { o: 0 },
};

/** A job kind with this job's own fields. */
export interface ReportKind extends JobKindSpec {
  /** The table's rows, which stand up into the chart's bars. */
  rows?: readonly StockItem[];
  /** The lines each form writes in turn as it opens. */
  writes?: Readonly<Record<string, readonly string[]>>;
}

/** The report kind: its forms, its rows, and the lines it writes. */
export const REPORT = {
  line: "A question that becomes a report: a speech bubble, a query card, a table of rows, a chart, and an envelope.",
  forms: ["question", "query", "table", "chart", "envelope"],
  parts: REPORT_PARTS,
  // The table's rows, which stand up into the chart's bars.
  rows: REPORT_ROWS,
  // The lines each form writes in turn as it opens.
  writes: { query: ["sql1", "sql2", "sql3"] },
} as const satisfies ReportKind;

/** The job's kind: the report, with its forms. */
export const KINDS = {
  report: REPORT,
} as const satisfies Record<string, ReportKind>;
