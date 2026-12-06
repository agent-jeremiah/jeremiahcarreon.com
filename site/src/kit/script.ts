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
  type Pose,
  type Scene,
  type Trouble,
} from "../lib/stage";
import {
  BOLTS,
  DEVICES,
  each,
  f,
  hold,
  HAND_AWAY,
  JOB_PARTS,
  JOBS,
  KIT,
  SALE_PARTS,
  TICKET_PARTS,
  WATCH_PARTS,
  WAYS,
  type JobKind,
  type KitId,
  type KitObject,
  type State,
} from "./kit";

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
  "reply",
  "sell",
  "count",
  "sync",
  "race",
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
  /** For send: the way out it takes, or the station it rides out on. */
  way?: string;
  /** For send and ask: a station the job passes on its way. */
  via?: string;
  /** For reply: the form that goes back. */
  back?: string;
  /** For sync: the other channels the new count goes to, besides this one. */
  to?: readonly string[];
  /** For race: the station whose hand reaches too, and comes away empty. */
  rival?: string;
  /** For deliver: how many of the station's stock items go. */
  take?: number;
  /** For produce: how many of each stock are left at the start. */
  left?: number;
  /** For press and produce: twice. For pick: a value missing. */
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
  /**
   * The step whose start its beats pick up from, when that is a later one
   * than from. The scene cuts there at once, so its beats play on their own.
   */
  starts?: string;
  goOn?: string;
  beats: ScriptBeat[];
}

export interface Script {
  cast: CastMember[];
  /** What the job is, and so its forms. A sheet if it says nothing. */
  job?: JobKind;
  /** The line that says the demo is scripted. */
  notice?: string;
  /** What the caption says once the run is done. */
  end?: string;
  /** The words the job shows, by slot. */
  words?: Record<string, string>;
  /** The alert's two lines, if a trouble sends one. */
  alert?: readonly string[];
  /**
   * In a trouble, each beat lights its own station. If not, the light
   * stays on the step the trouble started from, as in prior authorization.
   */
  lightEachBeat?: boolean;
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

/** Where a part sits when nothing has moved it. The same as the engine's. */
const REST: Pose = { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 1, d: 1 };

/** A move of the job, from where it is drawn. */
interface Offset {
  dx: number;
  dy: number;
}

/** Where everything is so far, as the beats are compiled in turn. */
interface Now {
  poses: Record<string, Pose>;
  /** The station the last beat happened at. */
  station: string;
}

/** Puts a beat's pose and frames onto the poses, as the engine will. */
function played(
  poses: Record<string, Pose>,
  pose: Record<string, Change> | undefined,
  frames: Frame[],
): Record<string, Pose> {
  const next = { ...poses };
  for (const changes of [pose ?? {}, ...frames.map((one) => one.pose)]) {
    for (const [name, change] of Object.entries(changes)) {
      next[name] = { ...(next[name] ?? REST), ...change };
    }
  }
  return next;
}

/** What changes, part by part, from one set of poses to another. */
function changed(
  from: Record<string, Pose>,
  to: Record<string, Pose>,
): Record<string, Change> {
  const out: Record<string, Change> = {};
  for (const [name, pose] of Object.entries(to)) {
    const was = Object.hasOwn(from, name) ? from[name] : REST;
    const keys = (Object.keys(pose) as (keyof Pose)[]).filter(
      (key) => pose[key] !== was[key],
    );
    if (keys.length > 0) {
      out[name] = Object.fromEntries(keys.map((key) => [key, pose[key]]));
    }
  }
  return out;
}

/** Two sets of changes as one, part by part. The second wins. */
function merged(
  first: Record<string, Change>,
  second: Record<string, Change> | undefined,
): Record<string, Change> {
  const out: Record<string, Change> = { ...first };
  for (const [name, change] of Object.entries(second ?? {})) {
    out[name] = { ...(out[name] ?? {}), ...change };
  }
  return out;
}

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
  const kitOf = (place: Place): KitObject => KIT[place.object];
  const kind: JobKind = script.job ?? "sheet";
  const forms: readonly string[] = JOBS[kind].forms;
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
  // A station's close shot: its own, from its contract, or the usual one.
  const shotAt = (place: Place): Change => {
    const own = kitOf(place).shot;
    if (own === undefined) return close(place.x);
    return { ...own, dx: place.x + (own.dx ?? 0) };
  };
  /** Two stations whole in one close shot, with their names under them. */
  const pairShot = (a: Place, b: Place): Change => {
    const lo = Math.min(a.left, b.left);
    const hi = Math.max(a.left + a.width, b.left + b.width);
    const base = shotAt(a);
    return {
      dx: (lo + hi) / 2,
      dy: base.dy,
      s: Math.max(hi - lo + 30, base.s ?? CLOSE.width),
      sx: base.sx,
    };
  };
  /** Two stations whole in one shot, the first's left edge to the second. */
  const twoShot = (a: Place, b: Place): Change => {
    const lo = a.left - 20;
    const hi = b.x + 160;
    return { dx: (lo + hi) / 2, dy: 405, s: hi - lo, sx: 460 };
  };

  // The job is born at the first station's way in: for prior authorization,
  // inside the front desk's monitor. Its moves are offsets from there.
  const first = places.at(0);
  if (first === undefined) throw new Error("The cast is empty.");
  const desk = places.find((one) => one.object === "front-desk") ?? first;
  const born = {
    x: first.x + kitOf(first).points.in.x,
    y: kitOf(first).points.in.y,
  };
  const to = (x: number, y: number) => ({ dx: x - born.x, dy: y - born.y });
  const point = (place: Place, which: "in" | "out") => {
    const one = KIT[place.object].points[which];
    return to(place.x + one.x, one.y);
  };
  const risen = point(desk, "out");

  // What the contract gives each verb: a state's way back to rest, the
  // stock that is left, and the form the job has now.
  /** The changes that put a station's parts back from a state to rest. */
  const restFrom = (place: Place, state: State): Record<string, Change> => {
    const kit = kitOf(place);
    return Object.fromEntries(
      Object.entries(kit.states[state]).map(([name, change]) => {
        const rest: Change = Object.hasOwn(kit.parts, name)
          ? kit.parts[name]
          : {};
        return [
          name,
          Object.fromEntries(
            Object.keys(change).map((key) => {
              const k = key as keyof Pose;
              return [k, rest[k] ?? REST[k]];
            }),
          ),
        ];
      }),
    );
  };
  const remaining = (now: Now, place: Place) =>
    (kitOf(place).stock ?? []).filter(
      (item) =>
        !Object.hasOwn(now.poses, item.part) || now.poses[item.part].o > 0,
    );
  const formOf = (now: Now) =>
    forms
      .filter(
        (name) => Object.hasOwn(now.poses, name) && now.poses[name].o === 1,
      )
      .at(-1) ??
    forms.at(0) ??
    "";
  const jobOf = (now: Now, part = "job"): Offset => ({
    dx: Object.hasOwn(now.poses, part) ? now.poses[part].dx : 0,
    dy: Object.hasOwn(now.poses, part) ? now.poses[part].dy : 0,
  });
  /** How long a crossing takes: longer the further it goes. */
  const span = (a: Offset, b: Offset) =>
    Math.round(
      Math.min(
        1100,
        Math.max(600, 500 + 0.6 * Math.hypot(b.dx - a.dx, b.dy - a.dy)),
      ) / 10,
    ) * 10;

  /**
   * A crossing on an arc: the part lifts, crosses, and drops. The camera,
   * if it moves, gets there as the part tops the arc. A second job, if one
   * shows, rides along at the same distance.
   */
  const travel = (
    now: Now,
    part: string,
    from: Offset,
    dest: Offset,
    lift: number,
    duration: number,
    more: { camera?: Change; with?: Record<string, Change> } = {},
  ): Frame[] => {
    const mid = {
      dx: (from.dx + dest.dx) / 2,
      dy: Math.min(from.dy, dest.dy) - lift,
    };
    const top: Record<string, Change> = { [part]: mid };
    const end: Record<string, Change> = { ...more.with, [part]: dest };
    if (more.camera !== undefined) top.camera = more.camera;
    if (
      part === "job" &&
      Object.hasOwn(now.poses, "job2") &&
      now.poses.job2.o > 0
    ) {
      const second = jobOf(now, "job2");
      const gap = { dx: second.dx - from.dx, dy: second.dy - from.dy };
      top.job2 = { dx: mid.dx + gap.dx, dy: mid.dy + gap.dy };
      end.job2 = { dx: dest.dx + gap.dx, dy: dest.dy + gap.dy };
    }
    return [
      { pose: top, duration: duration / 2, ease: "out" },
      { pose: end, duration: duration / 2, ease: "in" },
    ];
  };
  /** Where a second job waits, from the first: up and to the right. */
  const TWIN = { dx: 40, dy: -90 };
  /** The job takes a new form, at a station's way out, as the station sends it. */
  const sendFrom = (now: Now, place: Place, form: string): Frame =>
    f(
      {
        ...kitOf(place).states.sending,
        job: { ...point(place, "out"), o: 1, s: 1 },
        [formOf(now)]: { o: 0 },
        [form]: { o: 1 },
      },
      300,
      "out",
    );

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

  /** A records cabinet's lights blink in turn. */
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

  /**
   * deliver: the job travels from the station it is at to this one, on an
   * arc, and this one receives it. A station next door gets the camera
   * first. One further off has the camera follow the job. A station that
   * takes jobs in hides it. With a form, the job leaves in that form. With
   * take, items of the station's stock go as it arrives.
   */
  const deliver = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const from = placeOf(beat.from ?? now.station);
    const kit = kitOf(at);
    const frames: Frame[] = [];
    let start = jobOf(now);
    if (beat.form !== undefined) {
      start = point(from, "out");
      frames.push(
        // The camera goes to where the job leaves from, as it takes its form.
        f(
          { ...sendFrom(now, from, beat.form).pose, camera: shotAt(from) },
          400,
          "out",
        ),
        // The job gathers itself before it goes.
        f({ job: { s: 1.3 } }, 200, "out"),
        f({ job: { s: 1 } }, 200, "in"),
      );
    }
    const items = remaining(now, at).slice(0, beat.take ?? 0);
    const firstItem = items.at(0);
    const target =
      firstItem === undefined
        ? point(at, "in")
        : to(at.x + firstItem.x, firstItem.y);
    const near = Math.abs(places.indexOf(at) - places.indexOf(from)) <= 1;
    if (near) {
      frames.push(
        f({ camera: shotAt(at), ...kitOf(from).states.sending }, 600),
        ...arc("job", start, target, 70, 900),
      );
    } else {
      frames.push(
        ...travel(now, "job", start, target, 90, span(start, target), {
          camera: shotAt(at),
          with: restFrom(from, "sending"),
        }),
      );
    }
    // The reaction: the station receives it, and any stock it loses pops.
    const popping = each(
      items.map((item) => item.part),
      () => ({ s: 1.25 }),
    );
    frames.push(
      f(
        items.length === 0
          ? kit.states.receiving
          : { ...kit.states.receiving, ...popping, job: { o: 0, s: 1.6 } },
        300,
        "out",
      ),
    );
    if (kit.takes !== undefined) {
      frames.push(
        f({ job: { ...to(at.x + kit.takes.x, kit.takes.y), o: 0 } }, 300, "in"),
      );
    }
    if (items.length > 0) {
      frames.push(
        f(
          each(
            items.map((item) => item.part),
            () => ({ o: 0, s: 0.4 }),
          ),
          250,
          "in",
        ),
      );
    }
    frames.push(
      f(restFrom(at, "receiving"), 300),
      ...(kit.motion?.working ?? []),
    );
    return frames;
  };

  /**
   * produce: the job comes out in a new form. From another station: that
   * one sends it out of its way out, and it travels here while this
   * station's eyes, if it has any, follow it. With no other station: this
   * one works, opens, and the job pops out of its way in to its way out.
   * Twice: two jobs pop out.
   */
  const produce = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    if (beat.from !== undefined) {
      const from = placeOf(beat.from);
      const look = kit.watching ?? [];
      const outOf = point(from, "out");
      return [
        f(kitOf(from).states.sending, 300, "out"),
        f(
          {
            job: { ...outOf, o: 1 },
            [formOf(now)]: { o: 0 },
            [beat.form ?? "record"]: { o: 1 },
          },
          450,
          "out",
        ),
        f(restFrom(from, "sending"), 300),
        f({ camera: shotAt(at), ...look[0] }, 500),
        ...arc("job", outOf, point(at, "in"), 60, 900, look[1]),
        f(look[2] ?? {}, 250),
      ];
    }
    const form = beat.form ?? forms.at(0) ?? "";
    const door = point(at, "in");
    const out = point(at, "out");
    const twice = beat.twice === true;
    const ring = [
      f(kit.states.working, 150, "out"),
      ...(kit.motion?.working ?? []),
    ];
    const top = {
      dx: (door.dx + out.dx) / 2,
      dy: Math.min(door.dy, out.dy) - 50,
    };
    const SECOND = TWIN;
    return [
      f({ camera: shotAt(at) }, 600, "inOut"),
      ...ring,
      ...(twice ? ring : []),
      f(kit.states.sending, 250, "out"),
      // Out of the open door it comes, small at first.
      f(
        {
          job: { ...door, o: 1, s: 0.4 },
          [formOf(now)]: { o: 0 },
          [form]: { o: 1 },
          ...(twice ? { job2: { ...door, o: 1, s: 0.4 } } : {}),
        },
        0,
      ),
      f(
        {
          job: { ...top, s: 0.8 },
          ...(twice
            ? {
                job2: {
                  dx: top.dx + SECOND.dx,
                  dy: top.dy + SECOND.dy,
                  s: 0.8,
                },
              }
            : {}),
        },
        300,
        "out",
      ),
      f(
        {
          ...restFrom(at, "sending"),
          job: { ...out, s: 1 },
          ...(twice
            ? {
                job2: { dx: out.dx + SECOND.dx, dy: out.dy + SECOND.dy, s: 1 },
              }
            : {}),
        },
        300,
        "in",
      ),
      ...(twice
        ? []
        : [
            f({ job: { dy: out.dy + 6 } }, 150),
            f({ job: { dy: out.dy } }, 150),
          ]),
    ];
  };

  /**
   * pick, from a station's stock: the job travels to the agent, the agent
   * looks at the stock, one item lights and crosses into its hands, and
   * the job becomes that item.
   */
  const pickFrom = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const from = placeOf(beat.from);
    const kit = kitOf(at);
    const item = remaining(now, from).at(0);
    if (item === undefined) throw new Error(`${from.id} has nothing left.`);
    const hands = point(at, "out");
    const landing = point(at, "in");
    const look = (from.x < at.x ? kit.looks?.left : kit.looks?.right) ?? {};
    const glow = `${item.part}-glow`;
    const crossing = {
      dx: at.x + kit.points.out.x - (from.x + item.x),
      dy: kit.points.out.y - item.y,
    };
    return [
      ...travel(now, "job", jobOf(now), landing, 70, 900, {
        camera: pairShot(from, at),
      }),
      f(kit.states.receiving, 250, "out"),
      f(look, 300),
      f({ [glow]: { o: 1 }, [item.part]: { s: 1.08 } }, 250, "out"),
      ...arc(
        item.part,
        { dx: 0, dy: 0 },
        crossing,
        60,
        700,
        kit.states.working,
      ),
      f(
        {
          [glow]: { o: 0 },
          [item.part]: { s: 1 },
          ...restFrom(at, "working"),
          ...kit.looks?.down,
        },
        150,
      ),
      ...arc("job", landing, hands, 30, 400, {
        [item.part]: { o: 0 },
        [formOf(now)]: { o: 0 },
        [beat.form ?? forms.at(1) ?? ""]: { o: 1 },
      }),
    ];
  };

  /**
   * send, on a station: the job passes the beat's station, which works on
   * it and puts its marks on it, then rides the other one out.
   */
  const sendOn = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const out = placeOf(beat.way);
    const kit = kitOf(at);
    const rides = kitOf(out);
    const stand = point(at, "in");
    const above = { dx: stand.dx, dy: stand.dy - 70 };
    return [
      ...travel(now, "job", jobOf(now), above, 60, 700, {
        camera: pairShot(at, out),
      }),
      f(kit.states.working, 300, "out"),
      f(
        {
          ...kit.states.sending,
          ...each(kit.marks ?? [], () => ({ o: 1 })),
          job: { ...stand, s: 0.94 },
        },
        200,
        "in",
      ),
      f({ ...restFrom(at, "working"), job: { s: 1 } }, 100),
      ...arc("job", stand, point(out, "in"), 50, 500),
      f({ ...rides.ride, job: point(out, "out") }, 800, "linear"),
      f(
        {
          ...rides.states.receiving,
          ...restFrom(at, "sending"),
          job: { o: 0, s: 0.8 },
        },
        250,
        "out",
      ),
    ];
  };

  /**
   * reply: a message leaves a station and crosses to the agent. The agent
   * reads it, it turns into the reply, and the reply goes back.
   */
  const reply = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const from = placeOf(beat.from ?? first.id);
    const kit = kitOf(at);
    const form = beat.form ?? "";
    const back = beat.back ?? form;
    const out = point(from, "out");
    const landing = point(at, "in");
    return [
      sendFrom(now, from, form),
      ...travel(now, "job", out, landing, 70, 750, {
        camera: shotAt(at),
        with: restFrom(from, "sending"),
      }),
      f(kit.states.receiving, 150),
      f(kit.looks?.left ?? {}, 120),
      f(kit.looks?.right ?? {}, 120),
      f(
        {
          [form]: { o: 0 },
          [back]: { o: 1 },
          job: { s: 1.12 },
          ...kit.states.working,
        },
        250,
        "out",
      ),
      f({ ...restFrom(at, "working"), job: { s: 1 } }, 150),
      ...travel(now, "job", landing, point(from, "in"), 70, 750, {
        with: kit.looks?.left,
      }),
      f({ ...kitOf(from).states.receiving, job: { o: 0, s: 0.6 } }, 250, "out"),
      f(restFrom(from, "receiving"), 200),
    ];
  };

  /**
   * ask, at a person's station: the job comes from a station, stops at the
   * agent, which looks up, and goes on to the person, who acts on it and
   * puts their mark on it.
   */
  const askPerson = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const from = placeOf(beat.from ?? now.station);
    const frames: Frame[] = [];
    let start = jobOf(now);
    if (beat.form !== undefined) {
      start = point(from, "out");
      frames.push(sendFrom(now, from, beat.form));
    }
    if (beat.via !== undefined) {
      const via = placeOf(beat.via);
      const viaKit = kitOf(via);
      const stop = point(via, "in");
      frames.push(
        ...travel(now, "job", start, stop, 70, 800, {
          camera: shotAt(via),
          with: restFrom(from, "sending"),
        }),
        // The agent stops. This one is not its to decide.
        f(viaKit.states.failed, 300, "out"),
      );
      frames.push(
        ...travel(now, "job", stop, point(at, "in"), 60, 900, {
          camera: shotAt(at),
          with: { ...restFrom(via, "failed"), ...viaKit.looks?.right },
        }),
      );
    } else {
      frames.push(
        ...travel(now, "job", start, point(at, "in"), 60, 900, {
          camera: shotAt(at),
        }),
      );
    }
    frames.push(
      f({ ...kit.states.receiving, ...kit.states.working }, 250, "in"),
      f({ ...each(kit.marks ?? [], () => ({ o: 1 })), job: { s: 0.95 } }, 100),
      f(
        {
          ...restFrom(at, "working"),
          ...restFrom(at, "receiving"),
          job: { s: 1 },
        },
        300,
        "out",
      ),
    );
    return frames;
  };

  /**
   * refuse, at a station with no barrier: the second job that waits is
   * told no, shakes, and goes back. The station shows it is out, and its
   * last stock goes.
   */
  const refuseSecond = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const items = remaining(now, at).map((item) => item.part);
    const second = jobOf(now, "job2");
    const home = point(at, "out");
    const back = { dx: home.dx + TWIN.dx, dy: home.dy + TWIN.dy };
    return [
      f({ "sold-out": { o: 1, s: 1 } }, 300, "out"),
      f({ job2: { r: -8 } }, 100),
      f({ job2: { r: 8 } }, 100),
      f({ job2: { r: -5 } }, 100),
      f({ job2: { r: 0 } }, 100),
      ...travel(now, "job2", second, back, 40, 900, { camera: shotAt(at) }),
      f(
        { ...kit.states.failed, ...each(items, () => ({ s: 1.25 })) },
        250,
        "out",
      ),
      f(
        each(items, () => ({ o: 0, s: 0.4 })),
        250,
        "in",
      ),
      f({ "sold-out": { s: 1.08 } }, 150),
      f({ "sold-out": { s: 1 } }, 150),
    ];
  };

  // The verbs inventory sync added. It has no robot: a hub of gears does
  // the work. They read the contract's notch, clock, reach, empty, and
  // stock, so any job can use them.
  /** How far above a station's way in the job hangs while it waits there. */
  const HOVER = 90;
  /** The pulses that go out with the job, one to each other channel. */
  const SPARES = ["pulse2", "pulse3"] as const;
  /** A station's gears, turned on from where they are by a share of a notch. */
  const notched = (
    now: Now,
    place: Place,
    share: number,
  ): Record<string, Change> =>
    Object.fromEntries(
      Object.entries(kitOf(place).notch ?? {}).map(([name, turn]) => {
        const was = Object.hasOwn(now.poses, name) ? now.poses[name].r : 0;
        return [name, { r: Math.round((was + turn * share) * 10) / 10 }];
      }),
    );
  /** The changes that put some of a station's parts back to rest. */
  const backOf = (
    place: Place,
    changes: Record<string, Change>,
  ): Record<string, Change> => {
    const kit = kitOf(place);
    return Object.fromEntries(
      Object.entries(changes).map(([name, change]) => {
        const rest: Change = Object.hasOwn(kit.parts, name)
          ? kit.parts[name]
          : {};
        return [
          name,
          Object.fromEntries(
            Object.keys(change).map((key) => {
              const k = key as keyof Pose;
              return [k, rest[k] ?? REST[k]];
            }),
          ),
        ];
      }),
    );
  };
  /** A station's next item of stock, or a mistake if it has none. */
  const nextOf = (now: Now, place: Place): string => {
    const item = remaining(now, place).at(0);
    if (item === undefined) throw new Error(`${place.id} has nothing left.`);
    return item.part;
  };

  /**
   * sell: a sale on a shop. Its bell rings, its door opens, and a ticket
   * pops out and crosses on an arc to this station, which takes it in.
   */
  const sell = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const shop = placeOf(beat.from);
    const kit = kitOf(at);
    const store = kitOf(shop);
    const door = point(shop, "out");
    const up = { dx: door.dx, dy: door.dy - 60 };
    const landing = point(at, "in");
    const inside =
      kit.takes === undefined ? landing : to(at.x + kit.takes.x, kit.takes.y);
    const form = beat.form ?? forms.at(0) ?? "";
    return [
      f({ camera: pairShot(at, shop) }, 400, "inOut"),
      f(store.states.working, 150, "out"),
      ...(store.motion?.working ?? []),
      f(store.states.sending, 200, "out"),
      // Out of the open door it comes, small at first.
      f(
        {
          job: { ...door, o: 1, s: 0.4 },
          [formOf(now)]: { o: 0 },
          [form]: { o: 1 },
        },
        0,
      ),
      f({ job: { ...up, s: 1 } }, 300, "out"),
      ...travel(now, "job", up, landing, 40, 700, {
        with: restFrom(shop, "sending"),
      }),
      f({ ...kit.states.receiving, job: { s: 0.9 } }, 250, "out"),
      f({ job: { ...inside, o: 0, s: 0.5 } }, 250, "in"),
      f(restFrom(at, "receiving"), 200),
    ];
  };

  /**
   * count: this station's gears turn a notch, and one item of the other
   * station's stock lights, lifts, and leaves. The count drops once, in
   * one place.
   */
  const countDown = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const shelf = placeOf(beat.from);
    const kit = kitOf(at);
    const item = nextOf(now, shelf);
    const glow = `${item}-glow`;
    return [
      f({ camera: pairShot(shelf, at), ...kit.states.working }, 600, "inOut"),
      // The gears turn a notch, a little past, and click back.
      f(notched(now, at, 1.15), 400, "out"),
      f(notched(now, at, 1), 200, "inOut"),
      f(
        {
          ...kitOf(shelf).states.receiving,
          [glow]: { o: 1 },
          [item]: { s: 1.08 },
        },
        250,
        "out",
      ),
      f({ [item]: { dx: 24, dy: -70, s: 1.1 } }, 300, "out"),
      f({ [item]: { dx: 90, dy: -130, o: 0, s: 0.6 } }, 300, "in"),
      f(
        {
          ...restFrom(at, "working"),
          ...restFrom(shelf, "receiving"),
          [glow]: { o: 0 },
        },
        400,
      ),
    ];
  };

  /**
   * sync: the new count leaves the sender as one pulse per channel. The
   * first channel's pulse lands first, and its stock loses one. The camera
   * goes on to the rest, which land the same way. The job is the pulse
   * for this station: it stops at its door, and the next beat says what
   * this station does with it.
   */
  const sync = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const from = placeOf(beat.from);
    const sender = kitOf(from);
    const channels = (beat.to ?? []).map((id) => placeOf(id));
    const firstChannel = channels.at(0);
    const lastChannel = channels.at(-1);
    if (
      firstChannel === undefined ||
      lastChannel === undefined ||
      channels.length > SPARES.length
    ) {
      throw new Error("A sync goes to one or two other channels.");
    }
    const spares = SPARES.slice(0, channels.length);
    const [spare, ...laterSpares] = spares;
    const later = channels.slice(1);
    const items = channels.map((place) => nextOf(now, place));
    const [item, ...laterItems] = items;
    const out = point(from, "out");
    const lifted = { dx: out.dx, dy: out.dy - 20 };
    const door = point(at, "in");
    const hover = { dx: door.dx, dy: door.dy - HOVER };
    const lands = channels.map((place) => point(place, "in"));
    const top = (dest: Offset, lift: number): Offset => ({
      dx: (lifted.dx + dest.dx) / 2,
      dy: Math.min(lifted.dy, dest.dy) - lift,
    });
    const laterOf = (change: (at: number) => Change) =>
      Object.fromEntries(laterSpares.map((name, at) => [name, change(at)]));
    const form = beat.form ?? forms.at(-1) ?? "";
    return [
      f(
        { camera: pairShot(from, firstChannel), ...sender.states.sending },
        350,
        "inOut",
      ),
      // Out of the top they come, small at first, and rise together.
      f(
        {
          job: { ...out, o: 1, s: 0.4 },
          [formOf(now)]: { o: 0 },
          [form]: { o: 1 },
          ...each(spares, () => ({ ...out, o: 1, s: 0.4 })),
        },
        0,
      ),
      f(
        {
          job: { ...lifted, s: 1 },
          ...each(spares, () => ({ ...lifted, s: 1 })),
        },
        300,
        "out",
      ),
      // The first channel's pulse lands, and its window loses one.
      f({ [spare]: top(lands[0] ?? lifted, 36) }, 250, "out"),
      f({ [spare]: lands[0] ?? lifted }, 250, "in"),
      f(
        {
          ...kitOf(firstChannel).states.receiving,
          [item]: { s: 1.25 },
          [spare]: { o: 0, s: 1.6 },
        },
        300,
        "out",
      ),
      // The rest set off, and the camera goes with them.
      f(
        {
          [item]: { o: 0, s: 0.4 },
          ...laterOf((at) => top(lands[at + 1] ?? lifted, 36)),
          job: top(hover, 36),
        },
        250,
        "out",
      ),
      // They land. The job stops at this station's door.
      f(
        {
          ...laterOf((at) => lands[at + 1] ?? lifted),
          job: hover,
          camera: pairShot(lastChannel, at),
        },
        500,
        "inOut",
      ),
      f(
        {
          ...later.reduce<Record<string, Change>>(
            (all, place) => ({ ...all, ...kitOf(place).states.receiving }),
            {},
          ),
          ...each(laterItems, () => ({ s: 1.25 })),
          ...laterOf(() => ({ o: 0, s: 1.6 })),
          ...restFrom(firstChannel, "receiving"),
        },
        300,
        "out",
      ),
      f(
        each(laterItems, () => ({ o: 0, s: 0.4 })),
        250,
        "in",
      ),
      f(
        {
          ...later.reduce<Record<string, Change>>(
            (all, place) => ({ ...all, ...restFrom(place, "receiving") }),
            {},
          ),
          ...restFrom(from, "sending"),
          job: { dy: hover.dy + 6 },
        },
        150,
      ),
      f({ job: { dy: hover.dy } }, 150),
    ];
  };

  /**
   * wait, at a station with a clock: the station the job waits at the
   * door of is down. Its shutters come down, the job bounces off, lands in
   * this tray, and the clock starts.
   */
  const waitOnClock = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const clock = kit.clock;
    if (clock === undefined) throw new Error(`${at.id} has no clock.`);
    const down = placeOf(beat.from ?? now.station);
    const door = point(down, "in");
    const off = { dx: door.dx + 40, dy: door.dy - 30 };
    const tray = to(at.x + clock.at.x, clock.at.y);
    return [
      f({ camera: pairShot(down, at) }, 400, "inOut"),
      f(kitOf(down).states.failed, 300, "in"),
      f({ job: { ...door, s: 0.9 } }, 250, "in"),
      f({ job: { ...off, s: 1.1 } }, 150, "out"),
      ...arc("job", off, tray, 80, 700),
      f({ ...kit.states.receiving, job: { s: 0.85 } }, 250, "out"),
      f(clock.run, 600, "linear"),
    ];
  };

  /**
   * retry, from a station with a clock: the round arrow turns once, this
   * station comes back up, and the job leaves the tray on an arc and lands
   * here. It takes the update, and its stock loses one.
   */
  const retryFromClock = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const tray = placeOf(beat.from);
    const clock = kitOf(tray).clock;
    if (clock === undefined) throw new Error(`${tray.id} has no clock.`);
    const item = remaining(now, at).at(0)?.part;
    const landing = point(at, "in");
    return [
      f({ camera: pairShot(at, tray), [clock.arrow]: { o: 1 } }, 400, "inOut"),
      f({ [clock.arrow]: { r: 360 } }, 500, "inOut"),
      f(
        {
          ...restFrom(at, "failed"),
          ...backOf(tray, clock.run),
          ...restFrom(tray, "receiving"),
          [clock.arrow]: { o: 0 },
        },
        400,
        "out",
      ),
      ...arc("job", jobOf(now), landing, 70, 700, {
        [clock.arrow]: { r: 0 },
      }),
      f(
        {
          ...kit.states.receiving,
          ...(item === undefined ? {} : { [item]: { s: 1.25 } }),
          job: { o: 0, s: 1.6 },
        },
        300,
        "out",
      ),
      ...(item === undefined
        ? []
        : [f({ [item]: { o: 0, s: 0.4 } }, 250, "in")]),
      f(restFrom(at, "receiving"), 300),
    ];
  };

  /**
   * race: two buyers reach for the last item at once, one at this station
   * and one at its rival. Each station's stock runs down to its last item
   * first. This one's hand gets it. The count drops everywhere, any gears
   * turn a notch, and the rival shows it has none left.
   */
  const race = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const rival = placeOf(beat.rival);
    const kit = kitOf(at);
    const other = kitOf(rival);
    const mine = kit.reach;
    const theirs = other.reach;
    if (mine === undefined || theirs === undefined) {
      throw new Error("A race needs two stations with a hand.");
    }
    const extra = places.flatMap((place) =>
      remaining(now, place)
        .slice(0, -1)
        .map((one) => one.part),
    );
    const lastOf = (place: Place) => remaining(now, place).at(-1)?.part;
    const won = lastOf(at);
    if (won === undefined) throw new Error(`${at.id} has nothing left.`);
    const gone = places
      .filter((place) => place !== at)
      .map(lastOf)
      .filter((part): part is string => part !== undefined);
    const gears = places.reduce<Record<string, Change>>(
      (all, place) => ({ ...all, ...notched(now, place, 1) }),
      {},
    );
    return [
      f({ camera: pairShot(at, rival) }, 500, "inOut"),
      // Later that day: each count runs down to its last box.
      f(
        each(extra, () => ({ o: 0, s: 0.4 })),
        300,
        "inOut",
      ),
      // Both hands reach. This one is a moment ahead.
      f(
        {
          [mine.hand]: mine.to,
          [theirs.hand]: { ...theirs.to, dy: (theirs.to.dy ?? 0) + 50 },
        },
        400,
        "out",
      ),
      f(
        {
          [theirs.hand]: theirs.to,
          [won]: { s: 1.2 },
          ...kit.states.receiving,
        },
        200,
        "out",
      ),
      // It takes the box away. The count drops everywhere else.
      f(
        {
          ...backOf(at, { [mine.hand]: mine.to }),
          [won]: { dy: 140, o: 0, s: 0.7 },
          ...gears,
          ...each(gone, () => ({ s: 1.25 })),
        },
        350,
        "in",
      ),
      f(
        {
          ...each(gone, () => ({ o: 0, s: 0.4 })),
          ...restFrom(at, "receiving"),
        },
        250,
        "in",
      ),
      // The other hand finds none, and its window says so.
      f({ ...other.empty, [theirs.hand]: { r: -10 } }, 300, "out"),
      f({ [theirs.hand]: { r: 8 } }, 100),
      f({ [theirs.hand]: { r: 0 } }, 100),
      f(backOf(rival, { [theirs.hand]: theirs.to }), 350, "in"),
    ];
  };

  /** The frames a beat plays, from its verb. */
  const framesOf = (beat: ScriptBeat, now: Now): Frame[] => {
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
        return deliver(beat, now);
      case "produce":
        return produce(beat, now);
      case "reply":
        return reply(beat, now);
      case "pick":
        if (beat.from !== undefined) return pickFrom(beat, now);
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
        // On a station of the cast: the job rides it out. Otherwise one of
        // the way-out's ways.
        if (places.some((one) => one.id === beat.way)) {
          return sendOn(beat, now);
        }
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
        // At a station with a clock: the job bounces off a channel that is
        // down, and waits in the tray.
        if (at !== undefined && kitOf(at).clock !== undefined) {
          return waitOnClock(beat, now);
        }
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
            const device = DEVICES[index];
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
        // From a station with a clock: the job leaves the tray, and lands.
        if (
          beat.from !== undefined &&
          kitOf(placeOf(beat.from)).clock !== undefined
        ) {
          return retryFromClock(beat, now);
        }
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
        // At a station with no lock, the second job that waits is told no.
        if (at !== undefined && !Object.hasOwn(kitOf(at).parts, "lock")) {
          return refuseSecond(beat, now);
        }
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
        // To a person's own station: the job goes there, by way of the agent.
        if (beat.from !== undefined || beat.via !== undefined) {
          return askPerson(beat, now);
        }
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
      case "sell":
        return sell(beat, now);
      case "count":
        return countDown(beat, now);
      case "sync":
        return sync(beat, now);
      case "race":
        return race(beat, now);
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
    if (beat.left !== undefined) {
      // Each station's stock starts with only so many left.
      const gone = places.flatMap((place) =>
        (kitOf(place).stock ?? []).slice(beat.left).map((item) => item.part),
      );
      return each(gone, () => ({ o: 0 }));
    }
    return undefined;
  };

  const check = (beat: ScriptBeat) => {
    if (!(VERBS as readonly string[]).includes(beat.verb)) {
      throw new Error(`No verb ${beat.verb}.`);
    }
  };

  // Each part where it sits before the first step: the cast's, and the
  // job's, by its kind.
  const jobParts: Record<string, Change> =
    kind === "ticket"
      ? TICKET_PARTS
      : kind === "sale"
        ? SALE_PARTS
        : {
            ...JOB_PARTS,
            plane: { o: 0 },
            ...each(chipNames, (at) => ({ ...onRecord(at), o: 0 })),
            ...each(markNames, () => ({ o: 0 })),
            ...each(blankNames, () => ({ o: 1 })),
            ...each(LINES, () => ({ d: 0 })),
            "tag-waiting": { o: 0 },
            "tag-signed": { o: 0 },
            signature: { d: 0 },
          };
  const parts: Record<string, Change> = {
    camera: WIDE,
    ...places.reduce<Record<string, Change>>(
      (all, one) => ({ ...all, ...KIT[one.object].parts }),
      {},
    ),
    ...jobParts,
    ...WATCH_PARTS,
  };

  // The beats are compiled in turn, each from where the ones before left
  // everything. A trouble starts from where the run is before its step.
  /** The stations a beat works besides its own, for the verbs that use two. */
  const alsoOf = (beat: ScriptBeat): string[] => {
    if (beat.verb === "pick" && beat.from !== undefined) return [beat.from];
    if (beat.verb === "send" && places.some((one) => one.id === beat.way)) {
      return [beat.way ?? ""];
    }
    if (beat.verb === "ask" && beat.via !== undefined) return [beat.via];
    if (beat.verb === "reply" && beat.from !== undefined) return [beat.from];
    if (beat.verb === "deliver" && beat.form !== undefined) {
      return beat.from === undefined ? [] : [beat.from];
    }
    if (beat.verb === "sell" || beat.verb === "count") {
      return beat.from === undefined ? [] : [beat.from];
    }
    // A sync lights the sender and the channel the camera ends on. A
    // channel left at the edge of the last shot would show half its plate.
    if (beat.verb === "sync") {
      return [
        ...(beat.from === undefined ? [] : [beat.from]),
        ...(beat.to ?? []).slice(-1),
      ];
    }
    if (
      (beat.verb === "wait" || beat.verb === "retry") &&
      beat.from !== undefined
    ) {
      return [beat.from];
    }
    if (beat.verb === "race" && beat.rival !== undefined) return [beat.rival];
    return [];
  };
  const compileBeat = (beat: ScriptBeat, now: Now) => {
    check(beat);
    const pose = poseOf(beat);
    const posed: Now = { ...now, poses: played(now.poses, pose, []) };
    const frames = framesOf(beat, posed);
    const next: Now = {
      poses: played(now.poses, pose, frames),
      station: beat.at ?? now.station,
    };
    return { pose, frames, next };
  };
  let now: Now = {
    poses: Object.fromEntries(
      Object.entries(parts).map(([name, start]) => [
        name,
        { ...REST, ...start },
      ]),
    ),
    station: first.id,
  };
  const before: Now[] = [];
  const steps = script.beats.map((beat) => {
    before.push(now);
    const { pose, frames, next } = compileBeat(beat, now);
    now = next;
    const also = alsoOf(beat);
    return {
      id: beat.id,
      station: beat.at,
      ...(also.length === 0 ? {} : { also }),
      ...(pose === undefined ? {} : { pose }),
      frames,
      tape: beat.tape ?? [],
    };
  });

  const troubles: Trouble[] = (script.troubles ?? []).map((trouble) => {
    const from = script.beats.findIndex((beat) => beat.id === trouble.from);
    let here = before.at(from) ?? before.at(0) ?? now;
    // A trouble whose beats start at a later step cuts there at once.
    let cut: Record<string, Change> | undefined;
    if (trouble.starts !== undefined) {
      const later = before.at(
        script.beats.findIndex((beat) => beat.id === trouble.starts),
      );
      if (
        later === undefined ||
        !script.beats.some((beat) => beat.id === trouble.starts)
      ) {
        throw new Error(`No step ${trouble.starts}.`);
      }
      cut = changed(here.poses, later.poses);
      here = later;
    }
    return {
      id: trouble.id,
      label: trouble.label,
      from: trouble.from,
      ...(trouble.goOn === undefined ? {} : { goOn: trouble.goOn }),
      beats: trouble.beats.map((beat, index) => {
        const compiled = compileBeat(beat, here);
        const { frames, next } = compiled;
        const pose =
          index === 0 && cut !== undefined
            ? merged(cut, compiled.pose)
            : compiled.pose;
        here = next;
        const also = alsoOf(beat);
        const lit =
          script.lightEachBeat === true && beat.at !== undefined
            ? { station: beat.at, ...(also.length === 0 ? {} : { also }) }
            : {};
        return {
          caption: beat.caption,
          ...lit,
          ...(beat.code === undefined ? {} : { code: beat.code }),
          ...(pose === undefined ? {} : { pose }),
          frames,
          ...(beat.tape === undefined ? {} : { tape: beat.tape }),
        };
      }),
    };
  });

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
  const sends: Record<string, Frame[]> =
    out === undefined
      ? {}
      : {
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
            f(
              { wave: { o: 0 }, tick: { o: 1 }, "note-fax": { o: 1 } },
              300,
              "out",
            ),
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
            ...arc(
              "job",
              AT.onDesk,
              to(wayAt("email"), WAYS.email.slot),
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
          ...(out === undefined
            ? {}
            : {
                "note-mail": { o: 0 },
                "note-fax": { o: 0 },
                "note-email": { o: 0 },
              }),
        },
        900,
        "inOut",
      ),
    ],
    troubles,
    sends,
  };
}
