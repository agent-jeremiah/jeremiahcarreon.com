// The robot's two small moves in a job: a nod when a run ends, and a wipe
// of the brow when a trouble is handled. The player calls them. They move
// only groups no scene moves (kit/RobotBody.astro), through the browser's
// animation interface, so no scene's frames change and nothing writes a
// style into the page. A job with no robot has none of those groups, and
// nothing happens. With reduced motion, nothing moves.

import { NOD, WIPE, type RobotMove } from "../lib/robot-face";

const PARTS: Record<string, string> = {
  head: "[data-robot-head]",
  arm: "[data-robot-wipe]",
  drop: "[data-robot-drop]",
};

const playing = new WeakMap<Element, Animation>();

function play(root: Element, id: string, move: RobotMove, delay: number) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const [name, frames] of Object.entries(move.parts)) {
    if (!Object.hasOwn(PARTS, name)) continue;
    const part = root.querySelector(`[data-shots] ${PARTS[name]}`);
    if (part === null) continue;
    playing.get(part)?.cancel();
    playing.set(
      part,
      part.animate(frames, { id, duration: move.duration, delay }),
    );
  }
}

/** Stops any move under way, and puts the robot back as it was. */
export const stopMoves = (root: Element) => {
  for (const selector of Object.values(PARTS)) {
    const part = root.querySelector(`[data-shots] ${selector}`);
    if (part !== null) playing.get(part)?.cancel();
  }
};

/** A small nod, once the camera has pulled back. */
export const nod = (root: Element, delay = 0) => {
  play(root, "nod", NOD, delay);
};

/** A wipe of the brow, with a drop of sweat that flicks off. */
export const wipeBrow = (root: Element) => {
  play(root, "wipe", WIPE, 0);
};
