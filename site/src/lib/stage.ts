// The stage's engine, in its pure parts. A job plays as a scene, and a
// scene is data: its stations, its parts, where each part sits before
// the first step, and what changes at each step. The player in
// scripts/stage-player.ts moves each part from one pose to the next. A
// new job then needs its data and its drawings, and no new player code.

/** Where a part sits, as offsets from where it is drawn. */
export interface Pose {
  /** Moved sideways and down, in the drawing's own units. */
  dx: number;
  dy: number;
  /** Grown or shrunk, the same both ways. */
  s: number;
  /** Stretched sideways alone, for a line that fills in. */
  sx: number;
  /** Turned, in degrees. */
  r: number;
  /** How solid it is, from 0 to 1. */
  o: number;
  /** How much of a pen stroke is drawn, from 0 to 1. */
  d: number;
}

export type Change = Partial<Pose>;

export interface Station {
  id: string;
  label: string;
}

/** How a move speeds up and slows down. */
export type Ease = "inOut" | "in" | "out" | "linear";

/**
 * One frame of motion: the parts it moves, all together, and how long the
 * move takes. A run of frames lets a beat wind up, move, react, and
 * settle.
 */
export interface Frame {
  pose: Record<string, Change>;
  /** How long the move to this frame takes, in milliseconds. */
  duration?: number;
  ease?: Ease;
}

export interface SceneStep {
  /** The same as the job's step it draws. */
  id: string;
  /** The station that is working. It lifts, and gets the light. */
  station: string;
  /** Other stations that work in this step too, and get the light. */
  also?: string[];
  /** What changes at the start of this step, part by part. */
  pose?: Record<string, Change>;
  /** How long a part waits before it moves, in milliseconds. */
  delays?: Record<string, number>;
  /** Then each frame, in order. */
  frames?: Frame[];
  /** What the ledger tape prints at this step. */
  tape?: string[];
}

/** One beat of a trouble: what the caption says, and what moves. */
export interface Beat {
  caption: string;
  /** The station this beat lights, if not the one its trouble started at. */
  station?: string;
  /** Other stations it lights too. */
  also?: string[];
  /** The marked part of the sample's code this beat runs, for the code view. */
  code?: string;
  pose?: Record<string, Change>;
  /** How long a part waits before it moves, in milliseconds. */
  delays?: Record<string, number>;
  frames?: Frame[];
  /** What the ledger tape prints at this beat. */
  tape?: string[];
}

/**
 * A run where something goes wrong. It plays the normal steps up to the
 * one it starts at, then its own beats in place of the normal ones. Then
 * it goes on from a later step, or, with nowhere to go on to, it stops.
 */
export interface Trouble {
  id: string;
  /** What the button that plays it says. */
  label: string;
  /** The first step its beats take the place of. */
  from: string;
  beats: Beat[];
  /** The step the run goes on from after the last beat. None: it stops. */
  goOn?: string;
}

export interface Scene {
  stations: Station[];
  /** Each part, and where it sits before the first step. */
  parts: Record<string, Change>;
  steps: SceneStep[];
  /** The ways out at the end, such as mail, fax, and email. */
  sends: Record<string, Frame[]>;
  /** How the scene opens, before the first Play: changes on top of the first step. */
  opening?: Record<string, Change>;
  /** The ways the run can go wrong, if the job has any. */
  troubles?: Trouble[];
  /** What plays once the last step is done: the end card's move. */
  end?: Frame[];
}

const REST: Pose = { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 1, d: 1 };

/** Puts each change onto the poses, in place. */
function apply(
  poses: Record<string, Pose>,
  changes: Record<string, Change> | undefined,
): void {
  for (const [name, change] of Object.entries(changes ?? {})) {
    poses[name] = { ...(poses[name] ?? REST), ...change };
  }
}

/** Puts a step's or a beat's pose, then each of its frames, onto the poses. */
function applyAll(
  poses: Record<string, Pose>,
  moves: { pose?: Record<string, Change>; frames?: Frame[] },
): void {
  apply(poses, moves.pose);
  for (const frame of moves.frames ?? []) apply(poses, frame.pose);
}

/**
 * Where every part sits at the end of a step: its start, and every change
 * up to it. Before the first step, at -1, each part sits where the scene
 * starts it.
 */
export function poseAt(scene: Scene, index: number): Record<string, Pose> {
  const last = Math.min(Math.max(index, -1), scene.steps.length - 1);
  const poses: Record<string, Pose> = {};
  for (const [name, start] of Object.entries(scene.parts)) {
    poses[name] = { ...REST, ...start };
  }
  for (const step of scene.steps.slice(0, last + 1)) applyAll(poses, step);
  return poses;
}

/** The longest a frame with no length of its own takes, in milliseconds. */
const FRAME = 600;

/** How long a run of frames takes. */
export function durationOf(frames: Frame[]): number {
  return frames.reduce((sum, one) => sum + (one.duration ?? FRAME), 0);
}

/** How long the scene holds still after a beat, at most. */
export const HOLD = 700;

/**
 * A move on an arc: the part lifts as it crosses, then drops onto where
 * it is going. Nothing slides in a straight line. Other changes can ride
 * along with the drop.
 */
export function arc(
  part: string,
  from: { dx: number; dy: number },
  to: { dx: number; dy: number },
  lift: number,
  duration: number,
  more: Record<string, Change> = {},
): Frame[] {
  return [
    {
      pose: {
        [part]: {
          dx: (from.dx + to.dx) / 2,
          dy: Math.min(from.dy, to.dy) - lift,
        },
      },
      duration: duration / 2,
      ease: "out",
    },
    {
      pose: { ...more, [part]: { dx: to.dx, dy: to.dy } },
      duration: duration / 2,
      ease: "in",
    },
  ];
}

/** A box of the drawing for the camera to keep whole: its middle and size. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The camera's move for a shot: the box's middle in the middle of the
 * screen, as big as it can be with all of it in view. "Shown" is how much
 * of the drawing the screen shows at scale 1, which differs between a wide
 * screen and a tall phone. So one shot works on both.
 */
export function shot(
  box: Box,
  shown: { width: number; height: number },
  view: { x: number; y: number },
): { dx: number; dy: number; s: number } {
  const s = Math.min(shown.width / box.width, shown.height / box.height);
  return { dx: view.x - s * box.x, dy: view.y - s * box.y, s };
}

/** Where every part sits before the first Play. */
export function openingPose(scene: Scene): Record<string, Pose> {
  const poses = poseAt(scene, 0);
  for (const [name, change] of Object.entries(scene.opening ?? {})) {
    poses[name] = { ...(poses[name] ?? REST), ...change };
  }
  return poses;
}

/** A trouble of the scene's, by its id, or a mistake. */
export function troubleOf(scene: Scene, id: string): Trouble {
  const trouble = scene.troubles?.find((one) => one.id === id);
  if (trouble === undefined) throw new Error(`This scene has no ${id}.`);
  return trouble;
}

/**
 * Where every part sits at a beat of a trouble: where the run is before
 * the trouble's first step, and every beat up to this one. A beat past
 * the last holds the last.
 */
export function poseInTrouble(
  scene: Scene,
  id: string,
  beat: number,
): Record<string, Pose> {
  const trouble = troubleOf(scene, id);
  const index = scene.steps.findIndex((step) => step.id === trouble.from);
  if (index < 0) throw new Error(`This scene has no step ${trouble.from}.`);
  const poses = poseAt(scene, index - 1);
  const upTo = Math.min(Math.max(beat, 0), trouble.beats.length - 1);
  for (const one of trouble.beats.slice(0, upTo + 1)) applyAll(poses, one);
  return poses;
}

const KEYS = ["dx", "dy", "s", "sx", "r", "o", "d"] as const;

/**
 * Where every part sits part of the way between two steps, for a
 * timeline that scrubs like a video. At 1.5 it is half way from the
 * second step to the third.
 */
export function poseBetween(scene: Scene, at: number): Record<string, Pose> {
  const last = scene.steps.length - 1;
  const clamped = Math.min(Math.max(at, 0), last);
  const from = Math.floor(clamped);
  const share = clamped - from;
  const start = poseAt(scene, from);
  if (share === 0) return start;
  const end = poseAt(scene, from + 1);
  const poses: Record<string, Pose> = {};
  for (const [name, one] of Object.entries(start)) {
    const other = end[name] ?? one;
    const mixed = { ...one };
    for (const key of KEYS) {
      mixed[key] = one[key] + (other[key] - one[key]) * share;
    }
    poses[name] = mixed;
  }
  return poses;
}

/** A pose as a CSS transform. Its solidity is set apart, as opacity. */
export function transformOf(pose: Pose): string {
  const parts: string[] = [];
  if (pose.dx !== 0 || pose.dy !== 0) {
    parts.push(`translate(${String(pose.dx)}px, ${String(pose.dy)}px)`);
  }
  if (pose.r !== 0) parts.push(`rotate(${String(pose.r)}deg)`);
  if (pose.s !== 1) parts.push(`scale(${String(pose.s)})`);
  if (pose.sx !== 1) parts.push(`scaleX(${String(pose.sx)})`);
  return parts.length === 0 ? "none" : parts.join(" ");
}

/** One frame of a move: where the part is, when, and how it gets to the next. */
export interface MoveFrame {
  pose: Pose;
  offset: number;
  easing: string;
}

/** How far past its end a travelling part runs, as a share of the way. */
const OVERSHOOT = 0.08;
/** When in the move it is furthest past. */
const PEAK = 0.78;
/** A move shorter than this goes straight there. */
const SHORT = 20;
const OUT = "cubic-bezier(0.33, 0, 0.2, 1)";
const IN_OUT = "cubic-bezier(0.45, 0, 0.55, 1)";

/**
 * The frames of a move from one pose to the next. A part that travels has
 * weight: it runs a little past where it is going, and settles back. A
 * jump, a settle, a short move, or a part that does not travel goes
 * straight there.
 */
export function keyframesFor(
  from: Pose,
  to: Pose,
  settle: boolean,
): MoveFrame[] {
  const wayX = to.dx - from.dx;
  const wayY = to.dy - from.dy;
  const travels = Math.hypot(wayX, wayY) >= SHORT;
  if (!settle || !travels) {
    return [
      { pose: from, offset: 0, easing: IN_OUT },
      { pose: to, offset: 1, easing: IN_OUT },
    ];
  }
  const past: Pose = {
    ...to,
    dx: to.dx + wayX * OVERSHOOT,
    dy: to.dy + wayY * OVERSHOOT,
  };
  return [
    { pose: from, offset: 0, easing: OUT },
    { pose: past, offset: PEAK, easing: IN_OUT },
    { pose: to, offset: 1, easing: IN_OUT },
  ];
}
