// What changed when the chat on /create draws a new script, and how the
// stage shows it. From direction/18, fixes 1 and 2: the camera goes to the
// station that changed, a caption says what changed in the visitor's own
// terms, and then the wide shot comes back. In the wide shot every name
// can be read, and on a phone the shot slides sideways under a finger.

/** A station that changed, and how. */
export interface Change {
  kind: "added" | "changed";
  id: string;
  label: string;
}

interface Member {
  id: string;
  object: string;
  label: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const listOf = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isRecord) : [];

const castOf = (script: Record<string, unknown>): Member[] =>
  listOf(script.cast).flatMap((one) =>
    typeof one.id === "string" &&
    typeof one.object === "string" &&
    typeof one.label === "string"
      ? [{ id: one.id, object: one.object, label: one.label }]
      : [],
  );

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The station a new script changed: the first new one, or else the first
 * with a new name, or else the one where the first changed step or the
 * first new trouble happens. Nothing, if the picture is the same or there
 * was none before.
 */
export function changeOf(
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
): Change | undefined {
  if (before === null) return undefined;
  const was = castOf(before);
  const now = castOf(after);
  const named = (id: unknown): Change | undefined => {
    const member = now.find((one) => one.id === id);
    return member === undefined
      ? undefined
      : { kind: "changed", id: member.id, label: member.label };
  };

  for (const member of now) {
    const old = was.find(
      (one) => one.id === member.id && one.object === member.object,
    );
    if (old === undefined) {
      return { kind: "added", id: member.id, label: member.label };
    }
  }
  for (const member of now) {
    const old = was.find((one) => one.id === member.id);
    if (old !== undefined && old.label !== member.label) {
      return { kind: "changed", id: member.id, label: member.label };
    }
  }
  const oldBeats = listOf(before.beats);
  for (const beat of listOf(after.beats)) {
    const old = oldBeats.find((one) => one.id === beat.id);
    if (old === undefined || !same(old, beat)) {
      const found = named(beat.at);
      if (found !== undefined) return found;
    }
  }
  const oldTroubles = listOf(before.troubles);
  for (const trouble of listOf(after.troubles)) {
    const old = oldTroubles.find((one) => one.id === trouble.id);
    if (old === undefined || !same(old, trouble)) {
      const found = named(listOf(trouble.beats)[0]?.at);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/** A first sentence with fewer words than this takes the next one along. */
export const LEAST_WORDS = 4;

/**
 * The caption over a change. It is the chat's own first sentence, as the
 * reply stood when the script came. A sentence too short to say anything,
 * such as "Added.", takes the next one along. A question says nothing
 * about the change. With no whole sentence yet, it names the station.
 */
export function changeCaption(
  said: string,
  change: Change | undefined,
  told = "",
): string {
  // The line the chat sent with its change, in the visitor's words, comes
  // first (direction/20, fix B).
  if (told.trim() !== "") return told.trim();
  const named =
    change === undefined
      ? ""
      : `${change.kind === "added" ? "Added" : "Changed"}: ${change.label}`;
  const sentences = said.trim().match(/[^.!?]*[.!?]+(?=\s|$)/g) ?? [];
  let caption = "";
  for (const sentence of sentences) {
    caption = `${caption} ${sentence.trim()}`.trim();
    if (caption.split(/\s+/).length >= LEAST_WORDS) break;
  }
  if (caption === "" || caption.endsWith("?")) return named;
  return caption;
}

/** The least height, in pixels, of any word in a scene. */
const LEAST_PIXELS = 14;
/** A name under a station is this many of the drawing's units tall. */
const NAME_UNITS = 33;

/**
 * How much a name plate is grown in a wide shot, so its words are at
 * least 14 pixels tall. It never shrinks below the size the kit gives it.
 */
export function plateGrowth(pixelsPerUnit: number, kitSize: number): number {
  return Math.max(kitSize, LEAST_PIXELS / (NAME_UNITS * pixelsPerUnit));
}

/**
 * The middle of the phone's wide shot once a finger has moved it, in the
 * drawing's units. The shot goes the other way from the finger, and stops
 * at either end of the cast. A cast narrower than the shot stays in the
 * middle.
 */
export function panned(
  middle: number,
  fingerPixels: number,
  pixelsPerUnit: number,
  shotWidth: number,
  cast: { left: number; right: number },
): number {
  const low = cast.left + shotWidth / 2;
  const high = cast.right - shotWidth / 2;
  if (high <= low) return (cast.left + cast.right) / 2;
  const next = middle - fingerPixels / pixelsPerUnit;
  return Math.min(Math.max(next, low), high);
}
