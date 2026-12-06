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

export interface Scene {
  stations: Station[];
  /** Each part, and where it sits before the first step. */
  parts: Record<string, Change>;
  steps: SceneStep[];
  /** The ways out at the end, such as mail, fax, and email. */
  sends: Record<string, Frame[]>;
}

const REST: Pose = { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 1 };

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
