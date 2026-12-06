// The prior authorization job, as a scene on the stage. The drawing is in
// components/PriorAuthScene.astro. Its parts sit on one line, left to
// right, in a drawing 1,000 units wide:
//
//   desk 90   ehr 310   agent 530   letter 750   out 940
//
// So the job travels 220 units from the desk to the EHR, and from the
// EHR to the agent, and 190 from the letter to the way out.

import type { Frame, Scene } from "../lib/stage";

export const STATIONS = {
  desk: 90,
  ehr: 310,
  agent: 530,
  letter: 750,
  out: 940,
} as const;

const LINES = [
  "line1",
  "line2",
  "line3",
  "line4",
  "line5",
  "line6",
  "line7",
] as const;

// Each line is a pen stroke: none of it drawn, then all of it.
const filled = Object.fromEntries(LINES.map((line) => [line, { d: 1 }]));
const empty = Object.fromEntries(LINES.map((line) => [line, { d: 0 }]));
// One line after another, as if written.
const writing = Object.fromEntries(
  LINES.map((line, at) => [line, 300 + at * 160]),
);

/** Back to the letter, whole and unsent, before a way out plays. */
const reset: Frame = {
  pose: {
    sheet: { o: 1, s: 1, dx: 0 },
    envelope: { o: 0, dx: 0, dy: 0, s: 1 },
    atsign: { o: 0, dx: 0, dy: 0 },
    flag: { r: 0 },
    page: { o: 0, dx: 0, s: 1 },
    printout: { o: 0, dy: 0 },
    wire: { o: 0 },
  },
  duration: 0,
  follow: ["letter"],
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
    request: { o: 0 },
    record: { o: 0 },
    chips: { o: 0, dy: -12 },
    sheet: { o: 0.25 },
    ...empty,
    envelope: { o: 0 },
    atsign: { o: 0 },
    flag: { r: 0 },
    page: { o: 0 },
    printout: { o: 0 },
    wire: { o: 0 },
  },
  steps: [
    { id: "press", station: "desk", pose: {} },
    {
      id: "request",
      station: "ehr",
      pose: { request: { o: 1, dx: STATIONS.ehr - STATIONS.desk } },
    },
    {
      id: "answer",
      station: "agent",
      pose: {
        request: { o: 0 },
        record: { o: 1, dx: STATIONS.agent - STATIONS.ehr },
      },
    },
    {
      id: "pick",
      station: "agent",
      pose: { record: { o: 0 }, chips: { o: 1, dy: 0 } },
    },
    {
      id: "letter",
      station: "letter",
      pose: { chips: { o: 0, dx: 110 }, sheet: { o: 1, s: 1.04 }, ...filled },
      delays: writing,
    },
    {
      id: "send",
      station: "out",
      pose: {
        sheet: { o: 0, s: 0.3 },
        envelope: { o: 1, dx: STATIONS.out - STATIONS.letter, s: 0.8 },
        flag: { r: 60 },
      },
      delays: { envelope: 350, flag: 1100 },
    },
  ],
  sends: {
    // The letter folds into the envelope, and the envelope goes into the
    // mailbox. The flag goes up.
    mail: [
      reset,
      {
        pose: { sheet: { o: 0, s: 0.3 }, envelope: { o: 1 } },
        duration: 600,
        follow: ["letter", "out"],
      },
      {
        pose: {
          envelope: { dx: STATIONS.out - STATIONS.letter, s: 0.8 },
          flag: { r: 60 },
        },
        duration: 1000,
        follow: ["out"],
      },
    ],
    // The page feeds into the line, runs down it, and prints out of the
    // machine at the far end.
    fax: [
      reset,
      {
        pose: { sheet: { o: 0.25 }, page: { o: 1 } },
        duration: 450,
        follow: ["letter"],
      },
      {
        pose: { wire: { o: 1 }, page: { dx: 90, s: 0.8 } },
        duration: 700,
        follow: ["letter", "out"],
      },
      {
        pose: {
          page: { dx: STATIONS.out - STATIONS.letter - 20, s: 0.6, o: 0 },
        },
        duration: 600,
        follow: ["out"],
      },
      {
        pose: {
          page: { dx: STATIONS.out - STATIONS.letter - 20, o: 0 },
          printout: { o: 1, dy: -46 },
          wire: { o: 0 },
        },
        duration: 900,
        follow: ["out"],
      },
    ],
    // The letter folds into an envelope with an @, and it flies off.
    email: [
      reset,
      {
        pose: {
          sheet: { o: 0, s: 0.3 },
          envelope: { o: 1 },
          atsign: { o: 1 },
        },
        duration: 600,
        follow: ["letter", "out"],
      },
      {
        pose: {
          envelope: { dx: 260, dy: -90, s: 0.6, o: 0 },
          atsign: { dx: 260, dy: -90, o: 0 },
        },
        duration: 1100,
        follow: ["out"],
      },
    ],
  },
};
