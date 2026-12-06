// The script: who is on stage and what happens, and nothing about pixels.
// From direction/07. The engine turns each beat's verb into motion: the
// camera, the wind-up, the move, the reaction, the settle, the light, and
// a line on the ledger tape.
//
// compile() turns a script into the scene the player plays. Its first
// script is prior authorization, and it compiles to the very scene the
// second pass had, value for value. So the verbs below are that scene's
// choreography, said once, in terms any job can use.

import {
  arc,
  type Change,
  type Frame,
  type Scene,
  type Trouble,
} from "../lib/stage.ts";
import {
  BOLTS,
  DEVICES,
  each,
  f,
  hold,
  HAND_AWAY,
  JOB_PARTS,
  KIT,
  WATCH_PARTS,
  WAYS,
  type KitId,
} from "./kit.ts";

export const VERBS = [
  "press",
  "deliver",
  "work",
  "produce",
  "pick",
  "fill",
  "sign",
  "send",
  "alert",
  "retry",
  "refuse",
  "stamp",
  "wait",
  "ask",
  "look",
] as const;
export type Verb = (typeof VERBS)[number];

/** One of the cast: a station, the kit object that plays it, and its label. */
export interface CastMember {
  id: string;
  object: string;
  label: string;
}

export interface ScriptBeat {
  /** A step's id. A trouble's beats need none. */
  id?: string;
  caption: string;
  verb: Verb;
  /** The station it happens at. */
  at?: string;
  /** For produce and fill: the station the job comes from. */
  from?: string;
  /** For produce: the form the job takes. */
  form?: string;
  /** For send: the way out it takes. */
  way?: string;
  /** For press: pressed twice. For pick: a value missing. */
  twice?: boolean;
  missing?: number;
  /** The marked part of the sample's code this beat runs. */
  code?: string;
  /** What the ledger tape prints. */
  tape?: string[];
  /** The escape hatch: frames of its own, for a moment no verb can do. */
  poses?: Frame[];
}

export interface ScriptStep extends ScriptBeat {
  id: string;
  title: string;
  at: string;
}

export interface ScriptTrouble {
  id: string;
  label: string;
  from: string;
  goOn?: string;
  beats: ScriptBeat[];
}

export interface Script {
  cast: CastMember[];
  /** The values the agent picks, in order. */
  values?: readonly string[];
  beats: ScriptStep[];
  troubles?: ScriptTrouble[];
  /** What the tape prints for each way out. */
  ways?: Record<string, string>;
}

/** Where each of the cast stands: its left edge, and its middle. */
export interface Place {
  id: string;
  object: KitId;
  left: number;
  x: number;
  width: number;
}

const isKit = (id: string): id is KitId => Object.hasOwn(KIT, id);

/** Stands the cast along the floor, left to right, from each object's width. */
export function layout(cast: CastMember[]): Place[] {
  let left = 0;
  return cast.map((member) => {
    if (!isKit(member.object)) {
      throw new Error(`The kit has no ${member.object}.`);
    }
    const object = KIT[member.object];
    const place = {
      id: member.id,
      object: member.object,
      left,
      x: left + object.anchor,
      width: object.width,
    };
    left += object.width;
    return place;
  });
}

// The camera's shots. A shot is a box of the drawing to keep whole: its
// middle (dx, dy) and its size (s, sx). Wide shows every station. Close
// puts one station in the middle, with its neighbours at the edges.
const CLOSE = { width: 640, height: 460, y: 405 };
const close = (x: number): Change => ({
  dx: x,
  dy: CLOSE.y,
  s: CLOSE.width,
  sx: CLOSE.height,
});

export function compile(
  script: Script,
  options: { visitor?: boolean } = {},
): Scene & { sends: Record<string, Frame[]> } {
  const places = layout(script.cast);
  const placeOf = (id: string | undefined): Place => {
    const place = places.find((one) => one.id === id);
    if (place === undefined) throw new Error(`No station ${String(id)}.`);
    return place;
  };
  const ofKind = (object: KitId) => {
    const place = places.find((one) => one.object === object);
    if (place === undefined) throw new Error(`The cast has no ${object}.`);
    return place;
  };
  const left = places[0]?.left ?? 0;
  const last = places.at(-1);
  const right = last === undefined ? 0 : last.left + last.width;

  // The shots, from where the cast stands.
  const WIDE: Change = {
    dx: (left - 40 + right) / 2,
    dy: 430,
    s: right - left + 40,
    sx: 480,
  };
  const END: Change = { ...WIDE, dy: 505, sx: 300 };
  const shotAt = (place: Place): Change => {
    if (place.object === "writing-desk") {
      // The letter, with the chips' column still whole as they fly in.
      return { dx: place.x - 100, dy: 405, s: 760, sx: 460 };
    }
    if (place.object === "way-out") {
      // The way out, close: the three objects are the buttons.
      return { dx: place.x, dy: 560, s: 520, sx: 375 };
    }
    return close(place.x);
  };
  /** Two stations whole in one shot, the first's left edge to the second. */
  const twoShot = (a: Place, b: Place): Change => {
    const lo = a.left - 20;
    const hi = b.x + 160;
    return { dx: (lo + hi) / 2, dy: 405, s: hi - lo, sx: 460 };
  };

  // The job is born at the front desk, inside its monitor. Its moves are
  // offsets from there.
  const desk = ofKind("front-desk");
  const born = { x: desk.x + KIT["front-desk"].points.in.x, y: 370 };
  const to = (x: number, y: number) => ({ dx: x - born.x, dy: y - born.y });
  const point = (place: Place, which: "in" | "out") => {
    const one = KIT[place.object].points[which];
    return to(place.x + one.x, one.y);
  };
  const risen = point(desk, "out");

  // The agent's chips: the values, lifted off the record into a column.
  const agent = places.find((one) => one.object === "robot");
  const values = script.values ?? [];
  const CHIP = { x: (agent?.x ?? 0) + 250, y: 250, gap: 46 };
  const RECORD_LINE = { y: 320, gap: 28 };
  const BLANK = { y: 300, gap: 36 };
  const chipNames = values.map((_, at) => `chip${String(at + 1)}`);
  const markNames = values.map((_, at) => `mark${String(at + 1)}`);
  const blankNames = values.map((_, at) => `blank${String(at + 1)}`);
  const LINES = ["line1", "line2", "line3"];
  const record =
    agent === undefined
      ? { x: 0, y: 0 }
      : {
          x: agent.x + KIT.robot.points.in.x,
          y: KIT.robot.points.in.y,
        };
  const writing = places.find((one) => one.object === "writing-desk");
  const letter =
    writing === undefined
      ? { x: 0, y: 0 }
      : {
          x: writing.x + KIT["writing-desk"].points.in.x,
          y: KIT["writing-desk"].points.in.y,
        };
  const onRecord = (at: number) => ({
    dx: record.x - CHIP.x,
    dy: RECORD_LINE.y + at * RECORD_LINE.gap - (CHIP.y + at * CHIP.gap),
  });
  const inBlank = (at: number) => ({
    dx: letter.x - CHIP.x,
    dy: BLANK.y + at * BLANK.gap - (CHIP.y + at * CHIP.gap),
  });

  // Where the job stops, by name.
  const ehr = places.find((one) => one.object === "cabinet");
  const AT = {
    risen,
    overDrawer: ehr === undefined ? risen : point(ehr, "in"),
    inDrawer:
      ehr === undefined ? risen : to(ehr.x + KIT.cabinet.points.in.x, 350),
    outOfDrawer: ehr === undefined ? risen : point(ehr, "out"),
    onTable: to(record.x, record.y),
    onDesk: to(letter.x, letter.y),
    inTray: to((agent?.x ?? 0) + 200, 500),
  };
  const out = places.find((one) => one.object === "way-out");
  const wayAt = (way: keyof typeof WAYS) => (out?.x ?? 0) + WAYS[way].x;

  /** The press: the hand comes in, presses, the ring spreads, the card shows. */
  const press = (beat: ScriptBeat): Frame[] => {
    if (beat.twice === true) {
      return [
        f({ hand: { dx: 0, dy: 0, o: 1 } }, 500, "out"),
        f({ hand: { dy: 8 }, button: { s: 0.8 } }, 120, "in"),
        f({ hand: { dy: 0 }, button: { s: 1 }, card: { o: 1 } }, 150),
        f({ hand: { dy: 8 }, button: { s: 0.8 } }, 120, "in"),
        f({ hand: { dy: 0 }, button: { s: 1 }, ring: { o: 1, s: 1.8 } }, 200),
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
      ];
    }
    return [
      f({ hand: { dx: 0, dy: 0, o: 1 } }, 600, "out"),
      f({ hand: { dy: 8 }, button: { s: 0.8 } }, 150, "in"),
      f({ hand: { dy: 0 }, button: { s: 1 }, ring: { o: 1, s: 1.8 } }, 300),
      f({ ring: { o: 0, s: 2.4 }, ...KIT["front-desk"].states.working }, 300),
      f({ job: { o: 1, s: 1, ...AT.risen }, slip: { o: 1 } }, 600, "out"),
      f({ hand: HAND_AWAY }, 450),
    ];
  };

  /** The cabinet takes the job into its top drawer, and its lights blink. */
  const intoDrawer = (lift = 70, travel = 900): Frame[] => [
    ...arc("job", AT.risen, AT.overDrawer, lift, travel),
    f(KIT.cabinet.states.receiving, 300, "out"),
    f({ job: { ...AT.inDrawer, o: 0 } }, 300, "in"),
    f({ drawer1: { dx: 0 } }, 300),
  ];
  const blink: Frame[] = [
    f({ light1: { o: 1 } }, 150),
    f({ light1: { o: 0.3 }, light2: { o: 1 } }, 150),
    f({ light2: { o: 0.3 }, light3: { o: 1 } }, 150),
    f({ light3: { o: 0.3 } }, 150),
  ];

  /** The agent reads, points, and the values lift off as chips. */
  const pick = (count: number, settle: Frame): Frame[] => [
    f(
      { camera: close((agent?.x ?? 0) + 100), pupils: { dx: -22, dy: -6 } },
      400,
    ),
    f({ pupils: { dx: -6, dy: -6 } }, 250),
    ...(count === values.length
      ? [f({ pupils: { dx: -22, dy: 4 } }, 250)]
      : []),
    f(KIT.robot.states.working, 300, "out"),
    ...chipNames
      .slice(0, count)
      .map((name, at) =>
        f(
          { [markNames[at] ?? ""]: { o: 1 }, [name]: { dx: 0, dy: 0, o: 1 } },
          350,
          "out",
        ),
      ),
    settle,
  ];

  /** The frames a beat plays, from its verb. */
  const framesOf = (beat: ScriptBeat): Frame[] => {
    if (beat.poses !== undefined) {
      if (options.visitor === true) {
        throw new Error("A visitor's script may not carry poses.");
      }
      return beat.poses;
    }
    const at = beat.at === undefined ? undefined : placeOf(beat.at);
    switch (beat.verb) {
      case "press":
        return press(beat);
      case "deliver":
        return [
          f(
            { camera: close(at?.x ?? 0), ...KIT["front-desk"].states.sending },
            600,
          ),
          ...intoDrawer(),
          ...blink,
        ];
      case "produce":
        return [
          f(KIT.cabinet.states.sending, 300, "out"),
          f(
            {
              job: { ...AT.outOfDrawer, o: 1 },
              slip: { o: 0 },
              [beat.form ?? "record"]: { o: 1 },
            },
            450,
            "out",
          ),
          f({ drawer2: { dx: 0 } }, 300),
          f({ camera: close(at?.x ?? 0), pupils: { dx: -14, dy: -8 } }, 500),
          ...arc("job", AT.outOfDrawer, AT.onTable, 60, 900, {
            pupils: { dx: -18, dy: 6 },
          }),
          f({ pupils: { dx: -10, dy: 2 } }, 250),
        ];
      case "pick":
        return pick(
          values.length - (beat.missing === undefined ? 0 : 1),
          beat.missing === undefined
            ? f({ arm: { r: 0 }, pupils: { dx: 16, dy: -4 } }, 300)
            : f({ pupils: { dx: -22, dy: 6 } }, 300),
        );
      case "fill":
        return [
          f(
            {
              camera: shotAt(at ?? desk),
              ...KIT["writing-desk"].states.receiving,
              "record-rest": { o: 1 },
              record: { o: 0 },
              letterform: { o: 1 },
              ...each(markNames, () => ({ o: 0 })),
            },
            500,
          ),
          ...arc("job", AT.onTable, AT.onDesk, 50, 600),
          ...chipNames.map((name, index) =>
            f(
              {
                [name]: { ...inBlank(index), s: 0.6 },
                [blankNames[index] ?? ""]: { o: 0 },
              },
              260,
              "inOut",
            ),
          ),
          ...LINES.map((name) => f({ [name]: { d: 1 } }, 150)),
          f({ "tag-waiting": { o: 1 } }, 250),
        ];
      case "sign":
        return [
          f({ pupils: { dx: 22, dy: 0 } }, 300),
          f({ hand2: { dx: 0, o: 1 } }, 700, "out"),
          f({ signature: { d: 1 }, hand2: { dx: 90 } }, 700, "inOut"),
          f({ "tag-waiting": { o: 0 }, "tag-signed": { o: 1 } }, 300),
          f({ hand2: { dx: 420, o: 0 } }, 600, "in"),
        ];
      case "send":
        return [
          f(
            {
              letterform: { o: 0, s: 0.4 },
              envelope: { o: 1 },
              ...each(chipNames, () => ({ o: 0 })),
            },
            400,
          ),
          f({ camera: shotAt(at ?? desk) }, 500),
          ...arc(
            "job",
            AT.onDesk,
            { dx: wayAt("mail") - born.x, dy: WAYS.mail.slot - born.y - 40 },
            70,
            900,
          ),
          f(
            {
              job: { ...to(wayAt("mail"), WAYS.mail.slot), o: 0, s: 0.5 },
            },
            300,
            "in",
          ),
          f(
            { ...KIT["way-out"].states.receiving, "note-mail": { o: 1 } },
            400,
            "out",
          ),
        ];
      case "wait":
        // The job waits at the station, and a clock fills, then turns red.
        return [
          f(
            { camera: close(at?.x ?? 0), ...KIT["front-desk"].states.sending },
            400,
          ),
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
            {
              ...KIT.cabinet.states.failed,
              stuck: { o: 1 },
              job: { dy: -110 },
            },
            200,
          ),
          f({ job: { dy: -126 } }, 200),
        ];
      case "alert":
        // The beacon turns, and a bolt flies to each device, which shakes.
        // The camera pulls back a little, and aims right of the station, so
        // the stuck job sits below the devices on a wide screen, and to the
        // left of them on a phone.
        return [
          f(
            {
              camera: { dx: (at?.x ?? 0) + 250, dy: 350, s: 900, sx: 700 },
              "beacon-red": { o: 1 },
              job: { dy: -112 },
            },
            300,
          ),
          ...BOLTS.flatMap((bolt, index) => {
            const device = DEVICES.at(index);
            if (device === undefined) throw new Error("A bolt with no device.");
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
          f({ ...each(BOLTS, () => ({ o: 0 })), job: { dy: -124 } }, 300),
          hold(200),
        ];
      case "retry":
        // The round arrow turns once, and the step is tried again.
        return [
          f(
            {
              camera: close(at?.x ?? 0),
              "retry-arrow": { o: 1 },
              job: { dy: -120 },
            },
            200,
          ),
          f({ "retry-arrow": { r: 360 } }, 500, "inOut"),
          f(
            {
              "retry-arrow": { o: 0, r: 0 },
              stuck: { o: 0 },
              "ring-red": { o: 0 },
              "ring-fill": { o: 0, d: 0 },
              "ring-track": { o: 0 },
              ...KIT.cabinet.states.receiving,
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
        ];
      case "stamp":
        // The job goes in once. The second is stopped, stamped, and fades.
        return [
          f(
            {
              camera: close(at?.x ?? 0),
              slip2: { dx: 150, dy: -110 },
              ...KIT["front-desk"].states.sending,
            },
            500,
          ),
          ...arc("job", AT.risen, AT.overDrawer, 70, 700, {
            slip2: { dx: AT.overDrawer.dx - 150, dy: -110 },
          }),
          f(KIT.cabinet.states.receiving, 250, "out"),
          f({ job: { ...AT.inDrawer, o: 0 } }, 250, "in"),
          f({ drawer1: { dx: 0 }, slip2: { dx: AT.overDrawer.dx - 40 } }, 300),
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
        ];
      case "refuse":
        // The hand presses, the barrier stays down, and the lock shakes.
        return [
          f({ hand: { dx: 0, dy: 0, o: 1 } }, 700, "out"),
          f({ hand: { dy: 8 }, button: { s: 0.8 } }, 150, "in"),
          f({ hand: { dy: 0 }, button: { s: 1 } }, 300),
          f({ lock: { r: -12 } }, 120),
          f({ lock: { r: 12 } }, 120),
          f({ lock: { r: -8 } }, 120),
          f({ lock: { r: 0 } }, 120),
          hold(500),
        ];
      case "look": {
        // The camera turns to hold two stations whole: the one the beat is
        // at, and the one it says is never asked.
        const other = placeOf(beat.from);
        return [
          f({ camera: twoShot(at ?? desk, other) }, 900, "inOut"),
          hold(900),
          f({ hand: HAND_AWAY }, 400),
        ];
      }
      case "ask":
        // The agent stops, raises its flag, and the job goes to a person.
        return [
          f(
            { arm: { r: 0 }, ...KIT.robot.states.failed, tray: { o: 1 } },
            500,
            "out",
          ),
          ...arc("job", AT.onTable, AT.inTray, 50, 900, {
            job: { ...AT.inTray, s: 0.7 },
          }),
          hold(400),
        ];
      case "work":
        return blink;
      default:
        throw new Error(`No verb ${String(beat.verb)}.`);
    }
  };

  /** What a beat changes at once, before its frames. */
  const poseOf = (beat: ScriptBeat): Record<string, Change> | undefined => {
    const at = beat.at === undefined ? undefined : placeOf(beat.at);
    if (beat.verb === "press" && beat.twice === true) {
      return { camera: close(at?.x ?? 0), star: { o: 1 } };
    }
    if (beat.verb === "press") return { camera: close(at?.x ?? 0) };
    if (beat.verb === "refuse") {
      return {
        camera: close(at?.x ?? 0),
        ...KIT.robot.states.dimmed,
        guest: { o: 1 },
        barrier: { o: 1 },
      };
    }
    if (beat.verb === "pick" && beat.missing !== undefined) {
      return { missing: { o: 1 } };
    }
    return undefined;
  };

  const check = (beat: ScriptBeat) => {
    if (!(VERBS as readonly string[]).includes(beat.verb)) {
      throw new Error(`No verb ${beat.verb}.`);
    }
  };

  const steps = script.beats.map((beat) => {
    check(beat);
    const pose = poseOf(beat);
    return {
      id: beat.id,
      station: beat.at,
      ...(pose === undefined ? {} : { pose }),
      frames: framesOf(beat),
      tape: beat.tape ?? [],
    };
  });

  const troubles: Trouble[] = (script.troubles ?? []).map((trouble) => ({
    id: trouble.id,
    label: trouble.label,
    from: trouble.from,
    ...(trouble.goOn === undefined ? {} : { goOn: trouble.goOn }),
    beats: trouble.beats.map((beat) => {
      check(beat);
      const pose = poseOf(beat);
      return {
        caption: beat.caption,
        ...(beat.code === undefined ? {} : { code: beat.code }),
        ...(pose === undefined ? {} : { pose }),
        frames: framesOf(beat),
        ...(beat.tape === undefined ? {} : { tape: beat.tape }),
      };
    }),
  }));

  // The ways out: each starts again from the letter on the desk.
  const reset = (extra: Record<string, Change>): Record<string, Change> => ({
    camera: shotAt(out ?? desk),
    job: { ...AT.onDesk, o: 1, s: 1 },
    flag: { r: 0 },
    "note-mail": { o: 0 },
    "note-fax": { o: 0 },
    "note-email": { o: 0 },
    tick: { o: 0 },
    "inbox-dot": { o: 0 },
    "inbox-line": { o: 0 },
    ...each(chipNames, () => ({ o: 0 })),
    ...extra,
  });
  const sends: Record<string, Frame[]> = {
    mail: [
      f(reset({ letterform: { o: 0, s: 0.4 }, envelope: { o: 1 } }), 400),
      ...arc(
        "job",
        AT.onDesk,
        { dx: wayAt("mail") - born.x, dy: WAYS.mail.slot - born.y - 40 },
        70,
        900,
      ),
      f(
        { job: { ...to(wayAt("mail"), WAYS.mail.slot), o: 0, s: 0.5 } },
        300,
        "in",
      ),
      f(
        { ...KIT["way-out"].states.receiving, "note-mail": { o: 1 } },
        400,
        "out",
      ),
    ],
    fax: [
      f(reset({ letterform: { o: 1, s: 1 }, envelope: { o: 0 } }), 400),
      ...arc("job", AT.onDesk, to(wayAt("fax"), WAYS.fax.slot), 80, 900),
      f({ job: { dy: WAYS.fax.feed - born.y, o: 0, s: 0.6 } }, 400, "in"),
      f({ wave: { o: 1, dx: 0 } }, 100),
      f({ wave: { dx: 240 } }, 600, "linear"),
      f({ wave: { o: 0 }, tick: { o: 1 }, "note-fax": { o: 1 } }, 300, "out"),
    ],
    email: [
      f(
        reset({
          letterform: { o: 0, s: 0.4 },
          envelope: { o: 0 },
          plane: { o: 1 },
        }),
        400,
      ),
      ...arc("job", AT.onDesk, to(wayAt("email"), WAYS.email.slot), 120, 1100),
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
  };

  const parts: Record<string, Change> = {
    camera: WIDE,
    ...places.reduce<Record<string, Change>>(
      (all, one) => ({ ...all, ...KIT[one.object].parts }),
      {},
    ),
    ...JOB_PARTS,
    plane: { o: 0 },
    ...each(chipNames, (at) => ({ ...onRecord(at), o: 0 })),
    ...each(markNames, () => ({ o: 0 })),
    ...each(blankNames, () => ({ o: 1 })),
    ...each(LINES, () => ({ d: 0 })),
    "tag-waiting": { o: 0 },
    "tag-signed": { o: 0 },
    signature: { d: 0 },
    ...WATCH_PARTS,
  };

  return {
    stations: script.cast.map((member) => ({
      id: member.id,
      label: member.label,
    })),
    parts,
    opening: { camera: WIDE },
    steps,
    end: [
      f(
        {
          camera: END,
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
    troubles,
    sends,
  };
}
