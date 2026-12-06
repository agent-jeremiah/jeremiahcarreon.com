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

export interface SceneStep {
  /** The same as the job's step it draws. */
  id: string;
  /** The station that is working. It lifts, and gets the ring. */
  station: string;
  /** What changes at this step, part by part. */
  pose: Record<string, Change>;
  /** How long a part waits before it moves, in milliseconds. */
  delays?: Record<string, number>;
}

/** One frame of a way out, such as mail. */
export interface Frame {
  pose: Record<string, Change>;
  /** How long the move to this frame takes, in milliseconds. */
  duration?: number;
}

/** One beat of a failing run: what changes, and what the caption says. */
export interface Beat {
  caption: string;
  /** The marked part of the sample's code this beat runs, for the code view. */
  code?: string;
  pose: Record<string, Change>;
  /** How long a part waits before it moves, in milliseconds. */
  delays?: Record<string, number>;
}

/**
 * A run where one step goes wrong, is caught, and recovers. The run plays
 * up to the step, then its beats, one after another, then goes on from
 * the next step as if nothing had happened.
 */
export interface Failure {
  /** The step that goes wrong. */
  at: string;
  beats: Beat[];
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
  /** A run that fails, if the job has one. */
  failure?: Failure;
}

const REST: Pose = { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 1, d: 1 };

/** Where every part sits at a step: its start, and every change up to it. */
export function poseAt(scene: Scene, index: number): Record<string, Pose> {
  const last = Math.min(Math.max(index, 0), scene.steps.length - 1);
  const poses: Record<string, Pose> = {};
  for (const [name, start] of Object.entries(scene.parts)) {
    poses[name] = { ...REST, ...start };
  }
  for (const step of scene.steps.slice(0, last + 1)) {
    for (const [name, change] of Object.entries(step.pose)) {
      const before = poses[name] ?? REST;
      poses[name] = { ...before, ...change };
    }
  }
  return poses;
}

/** Where every part sits before the first Play. */
export function openingPose(scene: Scene): Record<string, Pose> {
  const poses = poseAt(scene, 0);
  for (const [name, change] of Object.entries(scene.opening ?? {})) {
    poses[name] = { ...(poses[name] ?? REST), ...change };
  }
  return poses;
}

/**
 * Where every part sits at a beat of the failing run: the failing step,
 * and every beat up to this one. A beat past the last holds the last.
 */
export function poseInFailure(
  scene: Scene,
  beat: number,
): Record<string, Pose> {
  const failure = scene.failure;
  if (failure === undefined) throw new Error("This scene has no failing run.");
  const index = scene.steps.findIndex((step) => step.id === failure.at);
  if (index < 0) throw new Error(`This scene has no step ${failure.at}.`);
  const poses = poseAt(scene, index);
  const upTo = Math.min(Math.max(beat, 0), failure.beats.length - 1);
  for (const one of failure.beats.slice(0, upTo + 1)) {
    for (const [name, change] of Object.entries(one.pose)) {
      poses[name] = { ...(poses[name] ?? REST), ...change };
    }
  }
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
