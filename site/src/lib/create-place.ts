// Where things stand on the /create stage when the chat draws a script.
// The engine's layout() stands the cast. This works out the rest: which
// stations slide from where they stood and which arrive, the name plate
// under each, the cable along the floor, and where the job is drawn. The
// numbers are the same ones src/kit/KitScene.astro and its drawings use,
// so a visitor's script is drawn as a job's page draws it.

import type { KitObject } from "../kit/kit";
import type { Place } from "../kit/script";

/** A station as it stood on the stage before. */
export interface Standing {
  id: string;
  object: string;
  x: number;
}

/** Where a station goes. With from, it slides from there. Without, it arrives. */
export interface Move {
  id: string;
  object: string;
  from?: number;
  to: number;
}

/**
 * Each station of a new script, in order, and where it comes from. A
 * station that keeps its id and its object slides from where it stood.
 * Any other is new, and arrives. Direction/14: "Objects that did not
 * change stay where they are. The new one arrives."
 */
export function movesFor(
  before: readonly Standing[],
  after: readonly Place[],
): Move[] {
  return after.map((place) => {
    const was = before.find(
      (one) => one.id === place.id && one.object === place.object,
    );
    return was === undefined
      ? { id: place.id, object: place.object, to: place.x }
      : { id: place.id, object: place.object, from: was.x, to: place.x };
  });
}

/** The name plate under a station: as wide as its words, about its middle. */
export function plateFor(
  label: string,
  middle: number,
): { x: number; width: number } {
  // The same guess at the words' width as src/kit/Plate.astro makes.
  const width = label.length * 19 + 36;
  return { x: middle - width / 2, width };
}

/** The cable along the floor, from the first station to the last. */
export function cableFor(places: readonly Place[]): {
  start: number;
  end: number;
  lit: number;
  dots: number[];
} {
  const first = places.at(0);
  const last = places.at(-1);
  if (first === undefined || last === undefined) {
    return { start: 0, end: 0, lit: 0, dots: [] };
  }
  const start = first.left + 60;
  const end = last.left + last.width - 40;
  const count = Math.max(Math.floor((end - start - 30) / 60) + 1, 0);
  return {
    start,
    end,
    lit: end,
    dots: Array.from({ length: count }, (_, at) => start + 30 + at * 60),
  };
}

/** Where the job is born: the first station's way in, as the engine has it. */
export function bornFor(
  places: readonly Place[],
  kit: Readonly<Record<string, KitObject>>,
): { x: number; y: number } {
  const first = places.at(0);
  if (first === undefined) return { x: 0, y: 0 };
  const object = kit[first.object];
  return { x: first.x + object.points.in.x, y: object.points.in.y };
}

/** How far to move a job's drawing made for one birth place to another. */
export const shiftFor = (
  born: { x: number; y: number },
  drawnAt: { x: number; y: number },
): { dx: number; dy: number } => ({
  dx: born.x - drawnAt.x,
  dy: born.y - drawnAt.y,
});
