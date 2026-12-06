// The prior authorization job, as a scene on the stage. The drawing is in
// components/PriorAuthScene.astro. The owner's yes, on 6 December 2026,
// to bigger changes: one job the eye can follow, a camera, real values
// that move, and a machine that is the control.
//
// The stations sit on one line, left to right, on a screen 1,600 units
// wide and 900 tall, 16 by 9. One sheet of paper, the job, starts at the desk and travels the
// whole line. It changes form as it goes: a request slip, the patient
// record, the record with its fields marked, the letter, and an
// envelope. Its offset at a station is that station's x less the desk's.

import type { Change, Frame, Scene } from "../lib/stage";

export const STATIONS = {
  desk: 190,
  ehr: 500,
  agent: 810,
  letter: 1100,
  out: 1300,
} as const;

/**
 * The way out is three machines side by side. The mailbox is the station
 * itself: a job that plays through ends there.
 */
export const OUTS = {
  mailbox: STATIONS.out,
  fax: 1420,
  inbox: 1535,
} as const;

/**
 * The stage's screen: the part of the drawing in view when the camera is
 * wide, in the drawing's units. Its size and shape live here alone. The
 * drawing's viewBox and the camera's aim both come from it, so a wider
 * screen, such as 16 by 9, is one change.
 */
export const SCREEN = { x: 0, y: 110, width: 1600, height: 900 } as const;

/** The middle of the screen, in the drawing's units. */
export const VIEW = {
  x: SCREEN.x + SCREEN.width / 2,
  y: SCREEN.y + SCREEN.height / 2,
} as const;

/** The forms the job takes, in order. Each is a part inside the job. */
export const FORMS = [
  "slip",
  "record",
  "marks",
  "letterform",
  "envelope",
] as const;

/**
 * The record's real values. Each starts on its row of the record, at the
 * agent, and ends in its blank in the letter. The y values are the row's
 * middle and the blank's middle.
 */
export const VALUES = [
  { part: "value1", text: "Pat Example", row: 468, blank: 436 },
  { part: "value2", text: "SAMPLE-0001", row: 500, blank: 464 },
  { part: "value3", text: "Medication A", row: 532, blank: 492 },
] as const;

const LINES = [
  "line1",
  "line2",
  "line3",
  "line4",
  "line5",
  "line6",
  "line7",
] as const;

/**
 * The camera, moved in on a point of the drawing. It aims a little above
 * the tiles, so the job riding over them stays in the frame, and so do
 * the stations' names under them.
 */
const focus = (x: number, s = 1.6, y = 520): Change => ({
  dx: VIEW.x - s * x,
  dy: VIEW.y - s * y,
  s,
});
const WIDE: Change = { dx: 0, dy: 0, s: 1 };
/**
 * From the letter on, a wide screen splits: the letter on the left, the
 * scene on the right, about as wide as it is tall. So the camera frames
 * these two steps for that. At the letter, the agent and the writing
 * desk. At the end, the writing desk and the three ways out.
 */
const AT_LETTER = focus(STATIONS.letter, 1.35);
const AT_END = focus(1270, 1.25);
const from = (station: keyof typeof STATIONS) =>
  STATIONS[station] - STATIONS.desk;

/**
 * How high the job rides at each station, from where it is drawn. It
 * lies on the desk, pops out of the top of the records cabinet, lands on
 * the agent's table, stands on the writing desk, and drops to the
 * mailbox's slot. So its path arcs as it moves.
 */
const RIDE = {
  desk: 50,
  ehr: -190,
  agent: 30,
  letter: 0,
  out: 85,
} as const;

const each = <T>(names: readonly string[], change: (at: number) => T) =>
  Object.fromEntries(names.map((name, at) => [name, change(at)]));
const values = <T>(change: (at: number) => T) =>
  each(
    VALUES.map((value) => value.part),
    change,
  );

/**
 * The watcher's lights, one per step. Each lights as the job reaches its
 * step, so the watcher shows each step passing.
 */
const WATCH = ["watch1", "watch2", "watch3", "watch4", "watch5", "watch6"];
const light = (step: number) => ({ [WATCH[step] ?? ""]: { o: 1 } });

/** The three channels an alert goes out on. */
const ALERTS = ["alert-slack", "alert-email", "alert-text"] as const;

/**
 * The alert, the same on each channel, one line at a time. It names the
 * stuck step by its title, and says no number.
 */
export const ALERT = [
  "Stuck: Ask the EHR.",
  "No answer from the EHR.",
  "Trying again.",
] as const;

/** Back to the letter, whole and unsent, before a way out plays. */
const reset: Frame = {
  pose: {
    job: { dx: from("letter"), dy: 0, o: 1, s: 1 },
    letterform: { o: 1, s: 1 },
    envelope: { o: 0, s: 1, dy: 0 },
    atsign: { o: 0 },
    flag: { r: 0 },
    page: { o: 0, dx: 0, s: 1 },
    printout: { o: 0, dy: 0 },
    wire: { o: 0 },
    camera: AT_LETTER,
  },
  duration: 0,
};

export const scene: Scene & {
  sends: Record<"mail" | "fax" | "email", Frame[]>;
} = {
  stations: [
    { id: "desk", label: "Front desk" },
    { id: "ehr", label: "The EHR" },
    { id: "agent", label: "The agent" },
    { id: "letter", label: "The letter" },
    { id: "out", label: "Mail, fax, or email" },
  ],
  parts: {
    camera: {},
    job: {},
    ...each(FORMS, () => ({ o: 0 })),
    ...each(LINES, () => ({ d: 0 })),
    ...values(() => ({ o: 0 })),
    atsign: { o: 0 },
    flag: { r: 0 },
    page: { o: 0 },
    printout: { o: 0 },
    wire: { o: 0 },
    // The watcher. Its lights are dim until the job reaches their step.
    ...each(WATCH, () => ({ o: 0.25 })),
    "watch-ok": { o: 1 },
    "watch-stuck": { o: 0 },
    alarm: { o: 0 },
    // The failing run's parts. None shows on a normal run.
    stuck: { o: 0 },
    scrim: { o: 0 },
    ...each(ALERTS, () => ({ o: 0, dy: -30 })),
  },
  // Before the first Play, the whole machine is in view.
  opening: { camera: WIDE },
  steps: [
    {
      id: "press",
      station: "desk",
      pose: {
        ...light(0),
        job: { dy: RIDE.desk },
        slip: { o: 1 },
        camera: focus(STATIONS.desk),
      },
    },
    {
      id: "request",
      station: "ehr",
      pose: {
        ...light(1),
        job: { dx: from("ehr"), dy: RIDE.ehr },
        camera: focus(STATIONS.ehr, 1.6, 420),
      },
    },
    {
      id: "answer",
      station: "agent",
      pose: {
        ...light(2),
        job: { dx: from("agent"), dy: RIDE.agent },
        slip: { o: 0 },
        record: { o: 1 },
        camera: focus(STATIONS.agent),
      },
      delays: { slip: 500, record: 500 },
    },
    {
      // The marked fields lift out of the record, one after another.
      id: "pick",
      station: "agent",
      pose: {
        ...light(3),
        marks: { o: 1 },
        ...values(() => ({ o: 1, dx: 175, dy: -12 })),
        camera: focus(STATIONS.agent, 1.85, 480),
      },
      delays: values((at) => 300 + at * 160),
    },
    {
      // The job carries on to the letter. The values drop into its
      // blanks, and the rest is written in, line by line.
      id: "letter",
      station: "letter",
      pose: {
        ...light(4),
        job: { dx: from("letter"), dy: RIDE.letter },
        record: { o: 0 },
        marks: { o: 0 },
        letterform: { o: 1 },
        ...each(LINES, () => ({ d: 1 })),
        ...Object.fromEntries(
          VALUES.map((value) => [
            value.part,
            {
              dx: STATIONS.letter - STATIONS.agent,
              dy: value.blank - value.row,
              s: 0.78,
            },
          ]),
        ),
        camera: AT_LETTER,
      },
      delays: {
        ...values((at) => 250 + at * 140),
        ...each(LINES, (at) => 700 + at * 150),
      },
    },
    {
      // It folds into an envelope and goes out. The camera pulls back on
      // the writing desk and the three ways out.
      id: "send",
      station: "out",
      pose: {
        ...light(5),
        job: { dx: from("out"), dy: RIDE.out },
        letterform: { o: 0, s: 0.4 },
        envelope: { o: 1 },
        ...values(() => ({ o: 0 })),
        flag: { r: 60 },
        camera: AT_END,
      },
      delays: { envelope: 150, job: 450, flag: 1200 },
    },
  ],
  // From his word on 6 December 2026: monitoring, with alerts on
  // different channels. The EHR gives no answer. The watcher catches it,
  // one alert lands on Slack, email, and text, and the step is tried
  // again and works.
  failure: {
    at: "request",
    beats: [
      {
        caption: "The EHR gives no answer.",
        code: "request",
        pose: { stuck: { o: 1 }, job: { r: -6 } },
      },
      {
        caption: "The watcher sees the step is stuck.",
        code: "watch",
        pose: {
          alarm: { o: 1 },
          "watch-ok": { o: 0 },
          "watch-stuck": { o: 1 },
        },
      },
      {
        caption: "An alert goes out on Slack, email, and text.",
        code: "alert",
        pose: {
          scrim: { o: 0.72 },
          ...each(ALERTS, () => ({ o: 1, dy: 0 })),
        },
        delays: each(ALERTS, (at) => 150 + at * 220),
      },
      {
        caption: "The step is tried again, and the EHR answers.",
        code: "request",
        pose: {
          scrim: { o: 0 },
          ...each(ALERTS, () => ({ o: 0, dy: -30 })),
          stuck: { o: 0 },
          alarm: { o: 0 },
          "watch-ok": { o: 1 },
          "watch-stuck": { o: 0 },
          job: { r: 0 },
        },
      },
    ],
  },
  sends: {
    // The letter folds into an envelope, the envelope rides to the
    // mailbox and drops in, and the flag goes up.
    mail: [
      reset,
      {
        pose: {
          letterform: { o: 0, s: 0.4 },
          envelope: { o: 1 },
          camera: focus(1200),
        },
        duration: 600,
      },
      {
        pose: {
          job: { dx: from("out"), dy: RIDE.out },
          camera: focus(STATIONS.out),
        },
        duration: 900,
      },
      {
        pose: {
          job: { dx: OUTS.mailbox - STATIONS.desk, dy: RIDE.out },
          envelope: { o: 0, s: 0.5, dy: 30 },
          flag: { r: 60 },
        },
        duration: 700,
      },
    ],
    // The page runs down the line into the fax machine, and prints out
    // of its top.
    fax: [
      reset,
      {
        pose: { letterform: { o: 0.3 }, page: { o: 1 } },
        duration: 450,
      },
      {
        pose: {
          wire: { o: 1 },
          page: { dx: OUTS.fax - STATIONS.letter, s: 0.7 },
          camera: focus(1260),
        },
        duration: 1000,
      },
      {
        pose: {
          page: { dx: OUTS.fax - STATIONS.letter, s: 0.7, o: 0 },
          printout: { o: 1, dy: -96 },
          wire: { o: 0 },
          camera: focus(STATIONS.out),
        },
        duration: 900,
      },
    ],
    // The letter folds into an envelope with an @, and it flies off to
    // the inbox.
    email: [
      reset,
      {
        pose: {
          letterform: { o: 0, s: 0.4 },
          envelope: { o: 1 },
          atsign: { o: 1 },
          camera: focus(1200),
        },
        duration: 600,
      },
      {
        pose: {
          job: { dx: OUTS.inbox - STATIONS.desk, dy: -70, s: 0.6, o: 0 },
          camera: focus(STATIONS.out),
        },
        duration: 1100,
      },
    ],
  },
};
