// The prior authorization job, as a scene on the stage. Its script is in
// prior-authorization.script.ts, and the kit and the verbs that turn it
// into motion are in src/kit/. The drawing is
// components/PriorAuthScene.astro. This file holds the places the drawing
// uses, and the scene the script compiles to.
//
// The cast stands on one floor line at y 600, left to right: the front
// desk, the EHR, the agent, the writing desk, and the way out. The engine
// stands them from each kit object's width. A test checks it stands them
// where these places say.
//
// The camera's pose is a shot: dx and dy are the middle of a box of the
// drawing, and s and sx are its width and height. The player fits the box
// to the screen, so one shot works on a wide screen and a tall phone.

import { compile } from "../kit/script";
import { script } from "./prior-authorization.script";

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

/**
 * The second alert, when the EHR is down: the workstation's words, on
 * three lines so they fit each device.
 */
export const STOPPED = [
  "Stopped: Ask the EHR.",
  "A person needs",
  "to finish it.",
] as const;

/** What the tape prints for each way out. */
export const SEND_TAPE = script.ways;

/** The scene: the script, compiled through the kit. */
export const scene = compile(script);
