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
  CRATE_PARTS,
  DEVICES,
  each,
  f,
  hold,
  HAND_AWAY,
  JOB_PARTS,
  JOBS,
  KIT,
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
  "flow",
  "clean",
  "shelve",
  "index",
  "chat",
  "cite",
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
  /** For deliver: how many of the station's stock items go. */
  take?: number;
  /** For produce: how many of each stock are left at the start. */
  left?: number;
  /** For chat and cite: the message a window shows. */
  says?: string;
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

/** Where a thread runs, from an item on its shelf to its card's drawer. */
export interface Link {
  shelf: { x: number; y: number };
  drawer: { x: number; y: number };
}

/**
 * Where each item's thread runs: from its shelf, at the side of the item,
 * to where its drawer ties it. From the first station with shelves and
 * the first with drawers. None if the cast has no such two.
 */
export function linksOf(places: Place[]): Link[] {
  const kit = (place: Place): KitObject => KIT[place.object];
  const store = places.find((one) => kit(one).racks !== undefined);
  const catalog = places.find((one) => kit(one).drawers !== undefined);
  if (store === undefined || catalog === undefined) return [];
  const racks = kit(store).racks ?? [];
  const drawers = kit(catalog).drawers ?? [];
  return racks.flatMap((rack, at) => {
    const drawer = drawers.at(at);
    if (drawer === undefined) return [];
    return [
      {
        shelf: { x: store.x + rack.x + 30, y: rack.y },
        drawer: { x: catalog.x + drawer.tie.x, y: drawer.tie.y },
      },
    ];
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

  // The verbs the data warehouse job added. Each reads only the contract,
  // so any job whose cast has such objects can use them.
  /** The job's items, such as three crates, and the card that indexes each. */
  const jobKind: { forms: readonly string[]; items?: readonly string[] } =
    JOBS[kind];
  const items = jobKind.items ?? [];
  const cards = items.map((_, at) => `card${String(at + 1)}`);
  const threads = items.map((_, at) => `thread${String(at + 1)}`);
  /** The top of an arc from one place to another. */
  const topOf = (a: Offset, b: Offset, lift: number): Offset => ({
    dx: (a.dx + b.dx) / 2,
    dy: Math.min(a.dy, b.dy) - lift,
  });
  /**
   * Items cross one after another, each on its own arc: as one lands, the
   * next tops its arc. With one frame more than there are items.
   */
  const stagger = (
    moves: { part: string; from: Offset; dest: Offset }[],
    lift: number,
    duration: number,
  ): Frame[] =>
    Array.from({ length: moves.length + 1 }, (_, at) => {
      const pose: Record<string, Change> = {};
      const landing = moves.at(at - 1);
      const rising = moves.at(at);
      if (at > 0 && landing !== undefined) pose[landing.part] = landing.dest;
      if (at < moves.length && rising !== undefined) {
        pose[rising.part] = topOf(rising.from, rising.dest, lift);
      }
      const ease = at === 0 ? "out" : at === moves.length ? "in" : "inOut";
      return f(pose, duration, ease);
    });
  /** A shot from a station's shelves to the right edge of another. */
  const shelvesTo = (store: Place, upTo: number, parts: string[]): Change => {
    const kit = kitOf(store);
    const xs = (kit.racks ?? [])
      .filter((_, at) => parts.includes(items[at] ?? ""))
      .map((rack) => store.x + rack.x);
    const lo = Math.min(...xs) - 60;
    return { dx: (lo + upTo) / 2, dy: 430, s: upTo - lo, sx: 480 };
  };
  const storeOf = () => places.find((one) => kitOf(one).racks !== undefined);

  /**
   * flow: the station's windows light, and an item comes out at the top
   * of each of its lanes and rolls down it.
   */
  const flow = (beat: ScriptBeat): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const lanes = kit.lanes ?? [];
    /** Where an item stops, at the bottom of its lane. */
    const end = (index: number): Offset => {
      const one = lanes.at(index);
      return one === undefined
        ? { dx: 0, dy: 0 }
        : to(at.x + one.to.x, one.to.y);
    };
    return [
      f({ camera: shotAt(at), ...kit.states.receiving }, 600, "inOut"),
      ...(kit.motion?.working ?? []),
      // Out of the hatch at the top of its pipe, each one pops.
      f(
        { ...kit.states.sending, ...each(items, () => ({ o: 1, s: 1.1 })) },
        300,
        "out",
      ),
      f(
        each(items, () => ({ s: 1 })),
        150,
      ),
      // Down the pipes they roll, faster as they go.
      f(each(items, end), 700, "in"),
      // Each bumps against the end of its pipe, and settles.
      f(
        {
          ...each(items, (index) => ({ dx: end(index).dx - 6 })),
        },
        120,
        "out",
      ),
      f(
        {
          ...each(items, end),
          ...restFrom(at, "sending"),
          ...restFrom(at, "receiving"),
        },
        130,
      ),
    ];
  };

  /**
   * clean: the items drop into line at the station, and ride through it
   * under its spray. Each takes the clean shape as it passes the middle.
   */
  const clean = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const queue = kit.queue ?? [];
    const spot = (index: number, shift: number): Offset => {
      const one = queue.at(index);
      return one === undefined
        ? { dx: 0, dy: 0 }
        : to(at.x + one.x + shift, one.y);
    };
    const row = (shift: number) => each(items, (index) => spot(index, shift));
    const lifts = [70, 50, 30];
    const frames: Frame[] = [
      f({ camera: shotAt(at), ...kit.states.receiving }, 500, "inOut"),
      // Off the ends of the pipes, and into line on the belt.
      f(
        each(items, (index) => ({
          ...topOf(
            jobOf(now, items[index] ?? ""),
            spot(index, 0),
            lifts[index] ?? 30,
          ),
          r: 0,
        })),
        250,
        "out",
      ),
      f(row(0), 250, "in"),
      f(kit.states.working, 250, "out"),
    ];
    // The row rides through. Each item changes as it passes the middle.
    const through = kit.through ?? 0;
    const passes = queue.map((one) => -one.x).filter((one) => one > 0);
    let shift = 0;
    for (const [index, pass] of [...passes, through].entries()) {
      const ride = Math.round((pass - shift) * 4.5);
      shift = pass;
      frames.push(
        f({ ...row(shift), ...kit.ride }, ride, "linear"),
        // The marks repeat, so they go back with no jump to see.
        f(
          Object.fromEntries(
            Object.keys(kit.ride ?? {}).map((name) => [
              name,
              { dx: kit.parts[name].dx ?? 0 },
            ]),
          ),
          0,
        ),
      );
      const item = items.at(index);
      if (index < passes.length && item !== undefined) {
        frames.push(
          f(
            {
              [`${item}-raw`]: { o: 0 },
              [`${item}-clean`]: { o: 1 },
              [item]: { s: 1.12 },
              ...(index > 0 ? { [items[index - 1] ?? ""]: { s: 1 } } : {}),
            },
            120,
            "out",
          ),
        );
      }
    }
    frames.push(
      f(
        {
          ...each(items, () => ({ s: 1 })),
          ...restFrom(at, "working"),
          ...restFrom(at, "receiving"),
        },
        300,
      ),
    );
    return frames;
  };

  /** shelve: the items cross one after another, each to its own shelf. */
  const shelve = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const racks = kit.racks ?? [];
    const moves = items.map((part, index) => {
      const rack = racks.at(index);
      return {
        part,
        from: jobOf(now, part),
        dest: rack === undefined ? jobOf(now, part) : to(at.x + rack.x, rack.y),
      };
    });
    const arcs = stagger(moves, 90, 400);
    const firstArc = arcs.at(0);
    if (firstArc !== undefined) {
      arcs[0] = { ...firstArc, pose: { ...firstArc.pose, camera: shotAt(at) } };
    }
    return [
      f(kit.states.receiving, 500, "inOut"),
      // A small crouch before the hop.
      f(
        each(items, () => ({ s: 0.92 })),
        150,
        "out",
      ),
      f(
        each(items, () => ({ s: 1 })),
        0,
      ),
      ...arcs,
      // Each settles on its shelf.
      f(
        { ...each(items, () => ({ s: 1.08 })), ...kit.states.working },
        150,
        "out",
      ),
      f(
        {
          ...each(items, () => ({ s: 1 })),
          ...restFrom(at, "working"),
          ...restFrom(at, "receiving"),
        },
        250,
      ),
    ];
  };

  /**
   * index: a card lifts off each item where it is stored, and crosses into
   * its drawer at this station. The drawers shut, and a thread draws from
   * each drawer back to its item's shelf.
   */
  const index = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const from = placeOf(beat.from);
    const drawers = kit.drawers ?? [];
    const lifted = (part: string) => {
      const here = jobOf(now, part);
      return { dx: here.dx, dy: here.dy - 50 };
    };
    const moves = cards.map((card, at2) => {
      const drawer = drawers.at(at2);
      return {
        part: card,
        from: lifted(card),
        dest:
          drawer === undefined
            ? lifted(card)
            : to(at.x + drawer.in.x, drawer.in.y),
      };
    });
    const right = at.left + at.width + 20;
    return [
      f(
        {
          camera: shelvesTo(from, right, [...items]),
          ...kit.states.receiving,
          ...kitOf(from).states.working,
        },
        450,
        "inOut",
      ),
      // A card lifts off each item.
      f(
        each(cards, (at2) => ({ ...lifted(cards[at2] ?? ""), o: 1, s: 1 })),
        300,
        "out",
      ),
      ...stagger(moves, 70, 300),
      // Into its drawer each one goes, and the drawer's label shows it.
      f(
        {
          ...each(cards, () => ({ o: 0, s: 0.6 })),
          ...each(
            drawers.map((one) => one.card),
            () => ({ o: 1 }),
          ),
        },
        200,
        "in",
      ),
      // The drawers shut, and the threads draw back to the shelves.
      f(
        {
          ...restFrom(at, "receiving"),
          ...restFrom(from, "working"),
          ...each(threads, () => ({ d: 1 })),
        },
        500,
        "inOut",
      ),
      f(kit.states.working, 150, "out"),
      f(restFrom(at, "working"), 150),
    ];
  };

  /**
   * chat: a window shows a message, such as someone's question. The job
   * leaves the message, and crosses to the agent, who looks at it.
   */
  const chat = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const from = placeOf(beat.from);
    const window = kitOf(from);
    const says = window.says ?? {};
    const shown = says[beat.says ?? ""] ?? "";
    const others = Object.values(says).filter((one) => one !== shown);
    const out = point(from, "out");
    const look = kit.watching ?? [];
    return [
      f({ camera: shotAt(from), ...window.states.receiving }, 500, "inOut"),
      f(
        { [shown]: { o: 1, s: 1 }, ...each(others, () => ({ o: 0 })) },
        300,
        "out",
      ),
      hold(400),
      // The question, small, comes out of its bubble.
      f(
        { job: { ...out, o: 0, s: 0.4 }, question: { o: 1 }, answer: { o: 0 } },
        0,
      ),
      f({ job: { o: 1, s: 1 }, ...look[0] }, 250, "out"),
      ...travel(now, "job", out, point(at, "in"), 80, 800, {
        camera: shotAt(at),
        with: { ...restFrom(from, "receiving"), ...look[1] },
      }),
      f({ ...kit.states.receiving, ...look[2] }, 250, "out"),
      f(restFrom(at, "receiving"), 250),
    ];
  };

  /**
   * cite: the agent opens a station's drawers for cards on the question.
   * With cards: their threads light back to the shelves, the cards cross to
   * the agent, and the answer goes to the window with a tag for each. With
   * none: the agent finds no card, shakes its head, and the window says so.
   */
  const cite = (beat: ScriptBeat, now: Now): Frame[] => {
    const at = placeOf(beat.at);
    const kit = kitOf(at);
    const from = placeOf(beat.from);
    const shelf = kitOf(from);
    const via = placeOf(beat.via);
    const agentKit = kitOf(via);
    const says = kit.says ?? {};
    const shown = says[beat.says ?? ""] ?? "";
    const tags = kit.tags ?? [];
    const drawers = shelf.drawers ?? [];
    const take = beat.take ?? 0;
    const held = jobOf(now);
    const answer: Frame[] = [
      ...travel(now, "job", held, point(at, "in"), 80, 700, {
        camera: shotAt(at),
        with: { ...agentKit.looks?.right },
      }),
      f(
        {
          job: { o: 0, s: 0.6 },
          [shown]: { o: 1, s: 1 },
          ...kit.states.receiving,
        },
        300,
        "out",
      ),
    ];
    if (take === 0) {
      const all = drawers.map((one) => one.part);
      return [
        f(
          { camera: pairShot(from, via), ...agentKit.looks?.left },
          450,
          "inOut",
        ),
        f(
          { ...each(all, () => ({ dx: -46 })), ...shelf.states.working },
          250,
          "out",
        ),
        // It looks into each drawer, and finds no card.
        f({ pupils: { dx: -22, dy: 8 } }, 250),
        // It shakes its head.
        f({ pupils: { dx: -14, dy: 0 }, ...shelf.states.failed }, 120),
        f({ pupils: { dx: 14 } }, 120),
        f({ pupils: { dx: -10 } }, 120),
        f({ pupils: { dx: 10 } }, 120),
        f(
          {
            pupils: { dx: 0, dy: 0 },
            ...each(all, () => ({ dx: 0 })),
            ...restFrom(from, "working"),
          },
          250,
        ),
        // What it has is a reply that it has nothing.
        f(
          { question: { o: 0 }, answer: { o: 1 }, job: { s: 1.15 } },
          200,
          "out",
        ),
        ...answer,
        f(restFrom(at, "receiving"), 150),
      ];
    }
    // The cards nearest the top go first.
    const picked = [...cards.keys()].reverse().slice(0, take);
    const pulled = picked.map((one) => cards[one] ?? "");
    const opened = picked.map((one) => drawers[one]?.part ?? "");
    const lit = picked.map((one) => `${threads[one] ?? ""}-lit`);
    const rise = (one: number): Offset => {
      const drawer = drawers.at(one);
      return drawer === undefined
        ? held
        : to(from.x + drawer.in.x - 46, drawer.in.y - 40);
    };
    const store = storeOf();
    const link =
      store === undefined
        ? pairShot(from, via)
        : shelvesTo(
            store,
            via.x + 20,
            picked.map((one) => items[one] ?? ""),
          );
    return [
      f({ camera: link, ...agentKit.looks?.left }, 450, "inOut"),
      f(
        { ...each(opened, () => ({ dx: -46 })), ...shelf.states.working },
        200,
        "out",
      ),
      // The cards rise out of their drawers, and their threads light.
      f(
        {
          ...Object.fromEntries(
            picked.map((one) => [
              cards[one] ?? "",
              { ...rise(one), o: 1, s: 1 },
            ]),
          ),
          ...each(lit, () => ({ o: 1 })),
        },
        300,
        "out",
      ),
      // They cross to the agent, which reaches for them.
      f(
        {
          camera: pairShot(from, via),
          ...Object.fromEntries(
            picked.map((one, order) => [
              cards[one] ?? "",
              topOf(rise(one), held, 60 + order * 20),
            ]),
          ),
        },
        300,
        "out",
      ),
      f(
        {
          ...Object.fromEntries(
            picked.map((one, order) => [
              cards[one] ?? "",
              { dx: held.dx + order * 12, dy: held.dy - order * 12 },
            ]),
          ),
          ...each(opened, () => ({ dx: 0 })),
          ...restFrom(from, "working"),
          ...agentKit.states.working,
        },
        300,
        "in",
      ),
      // The cards go into the answer.
      f(
        {
          ...each(pulled, () => ({ o: 0, s: 0.6 })),
          question: { o: 0 },
          answer: { o: 1 },
          job: { s: 1.15 },
          ...restFrom(via, "working"),
        },
        200,
        "out",
      ),
      ...answer,
      // Its tags pop, one for each card.
      f(
        each(tags, () => ({ s: 1.15 })),
        150,
        "out",
      ),
      f({ ...each(tags, () => ({ s: 1 })), ...restFrom(at, "receiving") }, 150),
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
      case "flow":
        return flow(beat);
      case "clean":
        return clean(beat, now);
      case "shelve":
        return shelve(beat, now);
      case "index":
        return index(beat, now);
      case "chat":
        return chat(beat, now);
      case "cite":
        return cite(beat, now);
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

  /**
   * Where each crate and its card start: each crate hidden at the top of
   * its lane, leaning with it, and each card hidden on its crate's shelf.
   */
  function crateStarts(): Record<string, Change> {
    const source = places.find((one) => kitOf(one).lanes !== undefined);
    const store = storeOf();
    const lanes = source === undefined ? [] : (kitOf(source).lanes ?? []);
    const racks = store === undefined ? [] : (kitOf(store).racks ?? []);
    return {
      ...each(items, (at) => {
        const lane = lanes.at(at);
        return source === undefined || lane === undefined
          ? { o: 0 }
          : {
              ...to(source.x + lane.from.x, lane.from.y),
              r: lane.tilt,
              o: 0,
              s: 0.4,
            };
      }),
      ...each(cards, (at) => {
        const rack = racks.at(at);
        return store === undefined || rack === undefined
          ? { o: 0 }
          : { ...to(store.x + rack.x, rack.y), o: 0, s: 0.4 };
      }),
    };
  }

  // Each part where it sits before the first step: the cast's, and the
  // job's, by its kind.
  const jobParts: Record<string, Change> =
    kind === "ticket"
      ? TICKET_PARTS
      : kind === "crates"
        ? { ...CRATE_PARTS, ...crateStarts() }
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
    if (beat.verb === "index" || beat.verb === "chat") {
      return beat.from === undefined ? [] : [beat.from];
    }
    if (beat.verb === "cite") {
      return [beat.from, beat.via].filter((one) => one !== undefined);
    }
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
    return {
      id: trouble.id,
      label: trouble.label,
      from: trouble.from,
      ...(trouble.goOn === undefined ? {} : { goOn: trouble.goOn }),
      beats: trouble.beats.map((beat) => {
        const { pose, frames, next } = compileBeat(beat, here);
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
