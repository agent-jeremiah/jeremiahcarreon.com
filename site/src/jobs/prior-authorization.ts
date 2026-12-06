// The prior authorization job, as a scene on the stage: the second pass,
// from the storyboard of 6 December 2026 (direction/01). The drawing is
// in components/PriorAuthScene.astro. This file says where each part is at
// each beat, and how it gets there.
//
// The cast stands on one floor line at y 600, left to right: the front
// desk, the EHR, the agent, the writing desk, and the way out. One sheet,
// the job, is born at the desk and is in sight until it is sent. Every
// beat winds up, moves, gets a reaction, and settles. Things travel on an
// arc. A beat moves for about 2.5 to 3 seconds and holds for at most 0.7.
//
// The camera's pose is a shot: dx and dy are the middle of a box of the
// drawing, and s and sx are its width and height. The player fits the box
// to the screen, so one shot works on a wide screen and a tall phone.

import { arc, type Change, type Frame, type Scene } from "../lib/stage";

/** Where each station stands, as the x of its middle on the floor. */
export const STATIONS = {
  desk: 220,
  ehr: 560,
  agent: 900,
  letter: 1440,
  out: 1830,
} as const;

/** The three ways out, side by side. */
export const OUTS = { mailbox: 1700, fax: 1830, inbox: 1960 } as const;

/** The floor line. Everything stands on it. */
export const FLOOR = 600;

/** The drawing's own box, for its viewBox. The camera moves inside it. */
export const SCREEN = { x: 0, y: 0, width: 1600, height: 760 } as const;

/** The middle of the drawing's box. */
export const VIEW = {
  x: SCREEN.x + SCREEN.width / 2,
  y: SCREEN.y + SCREEN.height / 2,
} as const;

/** Where the job is drawn: inside the desk's monitor. Its moves are from here. */
export const JOB = { x: 155, y: 370 } as const;

/** Where the record stands on the robot's table, and the letter on the desk. */
const RECORD = { x: 805, y: 375 } as const;
const LETTER = { x: 1450, y: 360 } as const;

/** The chips, in a column beside the robot, with the record line each lifts from. */
export const CHIPS = [
  { text: "Pat Example", line: 0 },
  { text: "SAMPLE-0001", line: 1 },
  { text: "Medication A", line: 2 },
  { text: "Tried first: B and C", line: 3 },
] as const;
export const CHIP = { x: 1150, y: 250, gap: 46 } as const;
/** The record's lines, and the letter's blanks, from the top. */
export const RECORD_LINE = { y: 320, gap: 28 } as const;
export const BLANK = { y: 300, gap: 36 } as const;

/** The alert, the same on each device. It names the stuck step and no number. */
export const ALERT = ["Stuck: Ask the EHR.", "Trying again."] as const;

/** What the tape prints for each way out. */
export const SEND_TAPE = {
  mail: "Sent by mail.",
  fax: "Sent by fax.",
  email: "Sent by email.",
} as const;

// The camera's shots. Wide shows every station. Close puts one station
// in the middle, with its neighbours at the edges.
const CLOSE = { width: 640, height: 460, y: 405 };
const close = (x: number): Change => ({
  dx: x,
  dy: CLOSE.y,
  s: CLOSE.width,
  sx: CLOSE.height,
});
const WIDE: Change = { dx: 1000, dy: 430, s: 2080, sx: 480 };
// The end card's wide shot fills the width, with the row of stations in
// the middle of the height left above the end card's buttons.
const END_SHOT: Change = { dx: 1000, dy: 505, s: 2080, sx: 300 };
// The way out, close: the three objects are the buttons, so they fill
// the middle of the screen.
const OUT_SHOT: Change = { dx: 1830, dy: 560, s: 520, sx: 375 };
// The letter, with the chips' column still whole as they fly in.
const LETTER_SHOT: Change = { dx: 1340, dy: 405, s: 760, sx: 460 };
// The wrong person: the desk with its barrier, and the sleeping robot.
const REFUSED_SHOT: Change = { dx: 520, dy: 405, s: 1080, sx: 460 };

/** The job's offsets at each place it stops. */
const AT = {
  born: { dx: 0, dy: 0 },
  risen: { dx: 0, dy: -120 },
  overDrawer: { dx: STATIONS.ehr + 70 - JOB.x, dy: -120 },
  inDrawer: { dx: STATIONS.ehr + 70 - JOB.x, dy: -20 },
  outOfDrawer: { dx: STATIONS.ehr + 70 - JOB.x, dy: -70 },
  onTable: { dx: RECORD.x - JOB.x, dy: RECORD.y - JOB.y },
  onDesk: { dx: LETTER.x - JOB.x, dy: LETTER.y - JOB.y },
  inSlot: { dx: OUTS.mailbox - JOB.x, dy: 435 - JOB.y },
  inTray: { dx: 1100 - JOB.x, dy: 500 - JOB.y },
} as const;

const f = (
  pose: Record<string, Change>,
  duration = 300,
  ease?: Frame["ease"],
): Frame =>
  ease === undefined ? { pose, duration } : { pose, duration, ease };
const wait = (duration: number): Frame => ({ pose: {}, duration });
const each = <T>(names: readonly string[], change: (at: number) => T) =>
  Object.fromEntries(names.map((name, at) => [name, change(at)]));

const CHIP_NAMES = CHIPS.map((_, at) => `chip${String(at + 1)}`);
const BLANK_NAMES = CHIPS.map((_, at) => `blank${String(at + 1)}`);
const LINES = ["line1", "line2", "line3"];
const DEVICES = ["dev-slack", "dev-email", "dev-text"];
const BOLTS = ["bolt1", "bolt2", "bolt3"];

/** A chip's offset from its place in the column to where it lifts from. */
const onRecord = (at: number) => ({
  dx: RECORD.x - CHIP.x,
  dy: RECORD_LINE.y + at * RECORD_LINE.gap - (CHIP.y + at * CHIP.gap),
});
/** A chip's offset from the column to its blank in the letter. */
const inBlank = (at: number) => ({
  dx: LETTER.x - CHIP.x,
  dy: BLANK.y + at * BLANK.gap - (CHIP.y + at * CHIP.gap),
});

// The hand that presses the button comes in from the lower left.
const HAND_AWAY: Change = { dx: -260, dy: 170, o: 0 };

/** The opening press, shared by the main run and by a run sent twice. */
const pressFrames: Frame[] = [
  f({ hand: { dx: 0, dy: 0, o: 1 } }, 600, "out"),
  f({ hand: { dy: 8 }, button: { s: 0.8 } }, 150, "in"),
  f({ hand: { dy: 0 }, button: { s: 1 }, ring: { o: 1, s: 1.8 } }, 300),
  f({ ring: { o: 0, s: 2.4 }, card: { o: 1 } }, 300),
  f({ job: { o: 1, s: 1, ...AT.risen }, slip: { o: 1 } }, 600, "out"),
  f({ hand: HAND_AWAY }, 450),
];

/** The slip to the cabinet, into the top drawer, and the lights blink. */
const askFrames: Frame[] = [
  ...arc("job", AT.risen, AT.overDrawer, 70, 900),
  f({ drawer1: { dx: 70 } }, 300, "out"),
  f({ job: { ...AT.inDrawer, o: 0 } }, 300, "in"),
  f({ drawer1: { dx: 0 } }, 300),
  f({ light1: { o: 1 } }, 150),
  f({ light1: { o: 0.3 }, light2: { o: 1 } }, 150),
  f({ light2: { o: 0.3 }, light3: { o: 1 } }, 150),
  f({ light3: { o: 0.3 } }, 150),
];

export const scene: Scene & {
  sends: Record<"mail" | "fax" | "email", Frame[]>;
} = {
  stations: [
    { id: "desk", label: "Front desk" },
    { id: "ehr", label: "The EHR" },
    { id: "agent", label: "The agent" },
    { id: "letter", label: "The writing desk" },
    { id: "out", label: "Mail, fax, or email" },
  ],
  parts: {
    camera: WIDE,
    // The front desk.
    hand: HAND_AWAY,
    button: {},
    ring: { o: 0, s: 0.4 },
    card: { o: 0 },
    guest: { o: 0 },
    barrier: { o: 0 },
    lock: {},
    // The job, and its forms.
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
    stamp: { r: -50, o: 0 },
    // The EHR.
    drawer1: {},
    drawer2: {},
    drawer3: {},
    light1: { o: 0.3 },
    light2: { o: 0.3 },
    light3: { o: 0.3 },
    "ring-track": { o: 0 },
    "ring-fill": { d: 0, o: 0 },
    "ring-red": { o: 0 },
    // The agent.
    pupils: {},
    "eyes-shut": { o: 0 },
    arm: {},
    "record-rest": { o: 0 },
    ...each(CHIP_NAMES, (at) => ({ ...onRecord(at), o: 0 })),
    ...each(["mark1", "mark2", "mark3", "mark4"], () => ({ o: 0 })),
    "needs-person": { o: 0, dy: 30 },
    tray: { o: 0 },
    // The writing desk.
    "lamp-light": { o: 0 },
    ...each(BLANK_NAMES, () => ({ o: 1 })),
    ...each(LINES, () => ({ d: 0 })),
    "tag-waiting": { o: 0 },
    "tag-signed": { o: 0 },
    hand2: { dx: 420, o: 0 },
    signature: { d: 0 },
    // The way out.
    flag: { r: 0 },
    tick: { o: 0 },
    wave: { o: 0 },
    plane: { o: 0 },
    "inbox-line": { o: 0 },
    "inbox-dot": { o: 0 },
    "note-mail": { o: 0 },
    "note-fax": { o: 0 },
    "note-email": { o: 0 },
    "cable-lit": { o: 0 },
    // The beacon, and the alert.
    "beacon-red": { o: 0 },
    ...each(BOLTS, () => ({ d: 0, o: 0 })),
    ...each(DEVICES, () => ({ dx: 520, o: 0 })),
  },
  // Before the first Play, the whole machine is in view.
  opening: { camera: WIDE },
  steps: [
    {
      id: "press",
      station: "desk",
      pose: { camera: close(STATIONS.desk) },
      frames: pressFrames,
      tape: ["Request made."],
    },
    {
      id: "request",
      station: "ehr",
      frames: [
        f({ camera: close(STATIONS.ehr), card: { o: 0 } }, 600),
        ...askFrames,
      ],
      tape: ["Asked the EHR."],
    },
    {
      id: "answer",
      station: "agent",
      frames: [
        f({ drawer2: { dx: 70 } }, 300, "out"),
        f(
          {
            job: { ...AT.outOfDrawer, o: 1 },
            slip: { o: 0 },
            record: { o: 1 },
          },
          450,
          "out",
        ),
        f({ drawer2: { dx: 0 } }, 300),
        f({ camera: close(STATIONS.agent), pupils: { dx: -14, dy: -8 } }, 500),
        ...arc("job", AT.outOfDrawer, AT.onTable, 60, 900, {
          pupils: { dx: -18, dy: 6 },
        }),
        f({ pupils: { dx: -10, dy: 2 } }, 250),
      ],
      tape: ["Got the record."],
    },
    {
      // The robot reads the record line by line, points, and the four
      // values lift off it into a column.
      id: "pick",
      station: "agent",
      frames: [
        f({ camera: close(1000), pupils: { dx: -22, dy: -6 } }, 400),
        f({ pupils: { dx: -6, dy: -6 } }, 250),
        f({ pupils: { dx: -22, dy: 4 } }, 250),
        f({ arm: { r: -35 } }, 300, "out"),
        ...CHIP_NAMES.map((name, at) =>
          f(
            {
              [`mark${String(at + 1)}`]: { o: 1 },
              [name]: { dx: 0, dy: 0, o: 1 },
            },
            350,
            "out",
          ),
        ),
        f({ arm: { r: 0 }, pupils: { dx: 16, dy: -4 } }, 300),
      ],
      tape: ["Picked 4 fields."],
    },
    {
      // The lamp comes on. The job becomes the letter, a clean sheet with
      // blanks, and slides onto the desk. The record stays on the table.
      // The chips drop into the blanks, and the rest is written in.
      id: "letter",
      station: "letter",
      frames: [
        f(
          {
            camera: LETTER_SHOT,
            "lamp-light": { o: 1 },
            "record-rest": { o: 1 },
            record: { o: 0 },
            letterform: { o: 1 },
            ...each(["mark1", "mark2", "mark3", "mark4"], () => ({ o: 0 })),
          },
          500,
        ),
        ...arc("job", AT.onTable, AT.onDesk, 50, 600),
        ...CHIP_NAMES.map((name, at) =>
          f(
            {
              [name]: { ...inBlank(at), s: 0.6 },
              [`blank${String(at + 1)}`]: { o: 0 },
            },
            260,
            "inOut",
          ),
        ),
        ...LINES.map((name) => f({ [name]: { d: 1 } }, 150)),
        f({ "tag-waiting": { o: 1 } }, 250),
      ],
      tape: ["Drafted the letter."],
    },
    {
      // A person reads it and signs. The robot only watches.
      id: "sign",
      station: "letter",
      frames: [
        f({ pupils: { dx: 22, dy: 0 } }, 300),
        f({ hand2: { dx: 0, o: 1 } }, 700, "out"),
        f({ signature: { d: 1 }, hand2: { dx: 90 } }, 700, "inOut"),
        f({ "tag-waiting": { o: 0 }, "tag-signed": { o: 1 } }, 300),
        f({ hand2: { dx: 420, o: 0 } }, 600, "in"),
      ],
      tape: ["Signed by a person."],
    },
    {
      // The letter folds into an envelope, and on its own the run mails
      // it: into the slot, and the flag goes up.
      id: "send",
      station: "out",
      frames: [
        f(
          {
            letterform: { o: 0, s: 0.4 },
            envelope: { o: 1 },
            ...each(CHIP_NAMES, () => ({ o: 0 })),
          },
          400,
        ),
        f({ camera: OUT_SHOT }, 500),
        ...arc(
          "job",
          AT.onDesk,
          { dx: AT.inSlot.dx, dy: AT.inSlot.dy - 40 },
          70,
          900,
        ),
        f({ job: { ...AT.inSlot, o: 0, s: 0.5 } }, 300, "in"),
        f({ flag: { r: -90 }, "note-mail": { o: 1 } }, 400, "out"),
      ],
      tape: [SEND_TAPE.mail],
    },
  ],
  // The end card: the camera pulls back, and the cable is lit.
  end: [
    f(
      {
        camera: END_SHOT,
        "cable-lit": { o: 1 },
        // The note under the way out was for a moment. The caption says it now.
        "note-mail": { o: 0 },
        "note-fax": { o: 0 },
        "note-email": { o: 0 },
      },
      900,
      "inOut",
    ),
  ],
  troubles: [
    {
      id: "ehr-down",
      label: "The EHR is down",
      from: "request",
      goOn: "answer",
      beats: [
        {
          caption: "The EHR gives no answer.",
          code: "ehr-down",
          frames: [
            f({ camera: close(STATIONS.ehr), card: { o: 0 } }, 400),
            ...arc("job", AT.risen, AT.overDrawer, 70, 700),
            f(
              {
                drawer1: { dx: 8 },
                "ring-fill": { o: 1 },
                "ring-track": { o: 1 },
              },
              100,
            ),
            f({ drawer1: { dx: -6 } }, 100),
            f({ drawer1: { dx: 6 } }, 100),
            f({ drawer1: { dx: 0 }, "ring-fill": { d: 1 } }, 600, "linear"),
            f(
              { "ring-red": { o: 1 }, stuck: { o: 1 }, job: { dy: -110 } },
              200,
            ),
            f({ job: { dy: -126 } }, 200),
          ],
          tape: ["No answer."],
        },
        {
          caption: "The watcher sees it and sends the alert.",
          code: "alert",
          frames: [
            f({ "beacon-red": { o: 1 }, job: { dy: -112 } }, 300),
            ...BOLTS.flatMap((bolt, at) => {
              const device = DEVICES[at] ?? "";
              return [
                f(
                  { [bolt]: { d: 1, o: 1 }, [device]: { dx: 0, o: 1 } },
                  300,
                  "out",
                ),
                f({ [device]: { r: 6 } }, 70),
                f({ [device]: { r: -5 } }, 70),
                f({ [device]: { r: 0 } }, 70),
              ];
            }),
            f(
              {
                ...each(BOLTS, () => ({ o: 0 })),
                job: { dy: -124 },
              },
              300,
            ),
            wait(200),
          ],
          tape: ["Alert sent: Slack, email, text."],
        },
        {
          caption: "It tries again, and the EHR answers.",
          code: "retry",
          frames: [
            f({ "retry-arrow": { o: 1 }, job: { dy: -120 } }, 200),
            f({ "retry-arrow": { r: 360 } }, 500, "inOut"),
            f(
              {
                "retry-arrow": { o: 0, r: 0 },
                stuck: { o: 0 },
                "ring-red": { o: 0 },
                "ring-fill": { o: 0, d: 0 },
                "ring-track": { o: 0 },
                drawer1: { dx: 70 },
              },
              300,
            ),
            f({ job: { ...AT.inDrawer, o: 0 } }, 300, "in"),
            f(
              {
                drawer1: { dx: 0 },
                ...each(DEVICES, () => ({ dx: 520, o: 0 })),
                ...each(BOLTS, () => ({ d: 0 })),
                "beacon-red": { o: 0 },
              },
              500,
            ),
            f({ light1: { o: 1 } }, 150),
            f({ light1: { o: 0.3 } }, 150),
          ],
          tape: ["Tried again."],
        },
      ],
    },
    {
      id: "sent-twice",
      label: "Sent twice",
      from: "press",
      goOn: "answer",
      beats: [
        {
          caption: "The same request arrives twice.",
          code: "sent-twice",
          pose: { camera: close(STATIONS.desk), star: { o: 1 } },
          frames: [
            f({ hand: { dx: 0, dy: 0, o: 1 } }, 500, "out"),
            f({ hand: { dy: 8 }, button: { s: 0.8 } }, 120, "in"),
            f({ hand: { dy: 0 }, button: { s: 1 }, card: { o: 1 } }, 150),
            f({ hand: { dy: 8 }, button: { s: 0.8 } }, 120, "in"),
            f(
              { hand: { dy: 0 }, button: { s: 1 }, ring: { o: 1, s: 1.8 } },
              200,
            ),
            f(
              {
                ring: { o: 0, s: 2.4 },
                job: { o: 1, s: 1, ...AT.risen },
                slip: { o: 1 },
              },
              500,
              "out",
            ),
            f({ slip2: { o: 1, s: 1, dy: -60 }, hand: HAND_AWAY }, 500, "out"),
          ],
          tape: ["Request made."],
        },
        {
          caption: "It is answered once.",
          code: "sent-twice",
          frames: [
            f(
              {
                camera: close(STATIONS.ehr),
                slip2: { dx: 150, dy: -110 },
                card: { o: 0 },
              },
              500,
            ),
            ...arc("job", AT.risen, AT.overDrawer, 70, 700, {
              slip2: { dx: AT.overDrawer.dx - 150, dy: -110 },
            }),
            f({ drawer1: { dx: 70 } }, 250, "out"),
            f({ job: { ...AT.inDrawer, o: 0 } }, 250, "in"),
            f(
              { drawer1: { dx: 0 }, slip2: { dx: AT.overDrawer.dx - 40 } },
              300,
            ),
            f({ stamp: { r: 0, o: 1 } }, 150, "in"),
            f({ seen: { o: 1 }, stamp: { r: -50 } }, 250),
            f({ stamp: { o: 0 } }, 150),
            f({ slip2: { o: 0, dy: -150 }, light1: { o: 1 } }, 400),
            f(
              {
                light1: { o: 0.3 },
                star: { o: 0 },
                seen: { o: 0 },
                slip2: { o: 0, dx: 0, dy: 0, s: 0.6 },
              },
              150,
            ),
          ],
          tape: ["Same request again. Not run twice."],
        },
      ],
    },
    {
      id: "wrong-person",
      label: "The wrong person",
      from: "press",
      beats: [
        {
          caption: "This person may not send letters.",
          code: "wrong-person",
          pose: {
            camera: close(STATIONS.desk),
            "eyes-shut": { o: 1 },
            pupils: { o: 0 },
            guest: { o: 1 },
            barrier: { o: 1 },
          },
          frames: [
            f({ hand: { dx: 0, dy: 0, o: 1 } }, 700, "out"),
            f({ hand: { dy: 8 }, button: { s: 0.8 } }, 150, "in"),
            f({ hand: { dy: 0 }, button: { s: 1 } }, 300),
            f({ lock: { r: -12 } }, 120),
            f({ lock: { r: 12 } }, 120),
            f({ lock: { r: -8 } }, 120),
            f({ lock: { r: 0 } }, 120),
            wait(500),
          ],
          tape: ["Refused: not allowed."],
        },
        {
          caption: "The platform says no. The agent is never asked.",
          code: "wrong-person",
          frames: [
            f({ camera: REFUSED_SHOT }, 900, "inOut"),
            wait(900),
            f({ hand: HAND_AWAY }, 400),
          ],
        },
      ],
    },
    {
      id: "missing-field",
      label: "A field is missing",
      from: "pick",
      beats: [
        {
          caption: "A field is missing.",
          code: "missing-field",
          pose: { missing: { o: 1 } },
          frames: [
            f({ camera: close(1000), pupils: { dx: -22, dy: -6 } }, 400),
            f({ pupils: { dx: -6, dy: -6 } }, 250),
            f({ arm: { r: -35 } }, 300, "out"),
            ...CHIP_NAMES.slice(0, 3).map((name, at) =>
              f(
                {
                  [`mark${String(at + 1)}`]: { o: 1 },
                  [name]: { dx: 0, dy: 0, o: 1 },
                },
                350,
                "out",
              ),
            ),
            f({ pupils: { dx: -22, dy: 6 } }, 300),
          ],
          tape: ["Missing: what was tried first."],
        },
        {
          caption: "It stops and asks a person. It does not guess.",
          code: "missing-field",
          frames: [
            f(
              {
                arm: { r: 0 },
                "needs-person": { o: 1, dy: 0 },
                tray: { o: 1 },
              },
              500,
              "out",
            ),
            ...arc("job", AT.onTable, AT.inTray, 50, 900, {
              job: { ...AT.inTray, s: 0.7 },
            }),
            wait(400),
          ],
          tape: ["Sent to a person."],
        },
      ],
    },
  ],
  sends: {
    mail: [
      f(
        {
          camera: OUT_SHOT,
          job: { ...AT.onDesk, o: 1, s: 1 },
          letterform: { o: 0, s: 0.4 },
          envelope: { o: 1 },
          flag: { r: 0 },
          "note-mail": { o: 0 },
          "note-fax": { o: 0 },
          "note-email": { o: 0 },
          tick: { o: 0 },
          "inbox-dot": { o: 0 },
          "inbox-line": { o: 0 },
          ...each(CHIP_NAMES, () => ({ o: 0 })),
        },
        400,
      ),
      ...arc(
        "job",
        AT.onDesk,
        { dx: AT.inSlot.dx, dy: AT.inSlot.dy - 40 },
        70,
        900,
      ),
      f({ job: { ...AT.inSlot, o: 0, s: 0.5 } }, 300, "in"),
      f({ flag: { r: -90 }, "note-mail": { o: 1 } }, 400, "out"),
    ],
    fax: [
      f(
        {
          camera: OUT_SHOT,
          job: { ...AT.onDesk, o: 1, s: 1 },
          letterform: { o: 1, s: 1 },
          envelope: { o: 0 },
          flag: { r: 0 },
          "note-mail": { o: 0 },
          "note-fax": { o: 0 },
          "note-email": { o: 0 },
          tick: { o: 0 },
          "inbox-dot": { o: 0 },
          "inbox-line": { o: 0 },
          ...each(CHIP_NAMES, () => ({ o: 0 })),
        },
        400,
      ),
      ...arc(
        "job",
        AT.onDesk,
        { dx: OUTS.fax - JOB.x, dy: 440 - JOB.y },
        80,
        900,
      ),
      f({ job: { dy: 480 - JOB.y, o: 0, s: 0.6 } }, 400, "in"),
      f({ wave: { o: 1, dx: 0 } }, 100),
      f({ wave: { dx: 240 } }, 600, "linear"),
      f({ wave: { o: 0 }, tick: { o: 1 }, "note-fax": { o: 1 } }, 300, "out"),
    ],
    email: [
      f(
        {
          camera: OUT_SHOT,
          job: { ...AT.onDesk, o: 1, s: 1 },
          letterform: { o: 0, s: 0.4 },
          envelope: { o: 0 },
          plane: { o: 1 },
          flag: { r: 0 },
          "note-mail": { o: 0 },
          "note-fax": { o: 0 },
          "note-email": { o: 0 },
          tick: { o: 0 },
          "inbox-dot": { o: 0 },
          "inbox-line": { o: 0 },
          ...each(CHIP_NAMES, () => ({ o: 0 })),
        },
        400,
      ),
      ...arc(
        "job",
        AT.onDesk,
        { dx: OUTS.inbox - JOB.x, dy: 425 - JOB.y },
        120,
        1100,
      ),
      f({ job: { o: 0, s: 0.4 }, plane: { o: 0 } }, 250, "in"),
      f(
        {
          "inbox-line": { o: 1 },
          "inbox-dot": { o: 1 },
          "note-email": { o: 1 },
        },
        350,
        "out",
      ),
    ],
  },
};
