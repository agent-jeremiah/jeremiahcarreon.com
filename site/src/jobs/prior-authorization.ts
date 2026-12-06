// The prior authorization job, as a scene on the stage. The drawing is in
// components/PriorAuthScene.astro. The owner's yes, on 6 December 2026,
// to bigger changes: one job the eye can follow, a camera, real values
// that move, and a machine that is the control.
//
// The stations sit on one line, left to right, in a drawing 1,000 units
// wide. One sheet of paper, the job, starts at the desk and travels the
// whole line. It changes form as it goes: a request slip, the patient
// record, the record with its fields marked, the letter, and an
// envelope. Its offset at a station is that station's x less the desk's.

import type { Change, Frame, Scene } from "../lib/stage";

export const STATIONS = {
  desk: 90,
  ehr: 310,
  agent: 530,
  letter: 750,
  out: 940,
} as const;

/**
 * The stage's screen: the part of the drawing in view when the camera is
 * wide, in the drawing's units. Its size and shape live here alone. The
 * drawing's viewBox and the camera's aim both come from it, so a wider
 * screen, such as 16 by 9, is one change.
 */
export const SCREEN = { x: 0, y: -24, width: 1000, height: 324 } as const;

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
  { part: "value1", text: "Pat Example", row: -19, blank: -20 },
  { part: "value2", text: "SAMPLE-0001", row: -7, blank: -10 },
  { part: "value3", text: "Medication A", row: 5, blank: 0 },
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
const focus = (x: number, s = 1.35, y = 64): Change => ({
  dx: VIEW.x - s * x,
  dy: VIEW.y - s * y,
  s,
});
const WIDE: Change = { dx: 0, dy: 0, s: 1 };
const from = (station: keyof typeof STATIONS) =>
  STATIONS[station] - STATIONS.desk;

const each = <T>(names: readonly string[], change: (at: number) => T) =>
  Object.fromEntries(names.map((name, at) => [name, change(at)]));
const values = <T>(change: (at: number) => T) =>
  each(
    VALUES.map((value) => value.part),
    change,
  );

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
    camera: focus(STATIONS.letter),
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
  },
  // Before the first Play, the whole machine is in view.
  opening: { camera: WIDE },
  steps: [
    {
      id: "press",
      station: "desk",
      pose: { slip: { o: 1 }, camera: focus(STATIONS.desk) },
    },
    {
      id: "request",
      station: "ehr",
      pose: { job: { dx: from("ehr") }, camera: focus(STATIONS.ehr) },
    },
    {
      id: "answer",
      station: "agent",
      pose: {
        job: { dx: from("agent") },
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
        marks: { o: 1 },
        ...values(() => ({ o: 1, dx: 72, dy: -4 })),
        camera: focus(STATIONS.agent, 1.6, 52),
      },
      delays: values((at) => 300 + at * 160),
    },
    {
      // The job carries on to the letter. The values drop into its
      // blanks, and the rest is written in, line by line.
      id: "letter",
      station: "letter",
      pose: {
        job: { dx: from("letter") },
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
              s: 0.62,
            },
          ]),
        ),
        camera: focus(STATIONS.letter),
      },
      delays: {
        ...values((at) => 250 + at * 140),
        ...each(LINES, (at) => 700 + at * 150),
      },
    },
    {
      // It folds into an envelope and goes out. The camera pulls back on
      // the whole path.
      id: "send",
      station: "out",
      pose: {
        job: { dx: from("out") },
        letterform: { o: 0, s: 0.4 },
        envelope: { o: 1 },
        ...values(() => ({ o: 0 })),
        flag: { r: 60 },
        camera: WIDE,
      },
      delays: { envelope: 150, job: 450, flag: 1200 },
    },
  ],
  sends: {
    // The letter folds into an envelope, the envelope rides to the
    // mailbox and goes in, and the flag goes up.
    mail: [
      reset,
      {
        pose: {
          letterform: { o: 0, s: 0.4 },
          envelope: { o: 1 },
          camera: focus(845, 1.5),
        },
        duration: 600,
      },
      {
        pose: { job: { dx: from("out") }, camera: focus(STATIONS.out) },
        duration: 900,
      },
      {
        pose: {
          job: { dx: from("out") },
          envelope: { o: 0, s: 0.5, dy: 14 },
          flag: { r: 60 },
        },
        duration: 600,
      },
    ],
    // The page feeds into the line, runs down it, and prints out of the
    // machine at the far end.
    fax: [
      reset,
      {
        pose: { letterform: { o: 0.3 }, page: { o: 1 } },
        duration: 450,
      },
      {
        pose: {
          wire: { o: 1 },
          page: { dx: 90, s: 0.8 },
          camera: focus(845, 1.5),
        },
        duration: 700,
      },
      {
        pose: {
          page: { dx: from("out") - from("letter") - 20, s: 0.6, o: 0 },
          camera: focus(STATIONS.out),
        },
        duration: 600,
      },
      {
        pose: {
          page: { o: 0 },
          printout: { o: 1, dy: -46 },
          wire: { o: 0 },
        },
        duration: 900,
      },
    ],
    // The letter folds into an envelope with an @, and it flies off.
    email: [
      reset,
      {
        pose: {
          letterform: { o: 0, s: 0.4 },
          envelope: { o: 1 },
          atsign: { o: 1 },
          camera: focus(845, 1.5),
        },
        duration: 600,
      },
      {
        pose: {
          job: { dx: from("out") + 60, dy: -90, s: 0.6, o: 0 },
          camera: focus(STATIONS.out),
        },
        duration: 1100,
      },
    ],
  },
};
