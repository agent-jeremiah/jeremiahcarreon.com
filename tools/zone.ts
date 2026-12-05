// Holds the zone's settings at Cloudflare against the file that says what
// they should be, and changes them when asked.
//
// Not written yet. The tests in zone.test.ts say what it must do.

export type Value = string | number | boolean | { [key: string]: Value };

export interface Setting {
  /** Cloudflare's name for the setting. */
  id: string;
  /** What it should be. */
  value: Value;
  /** One sentence on why. */
  why: string;
}

export interface Wanted {
  /** The domain, such as jeremiahcarreon.com. */
  zone: string;
  settings: Setting[];
}

export type Read = { ok: true; wanted: Wanted } | { ok: false; why: string };

/** One answer from Cloudflare's API. The status is 0 when no answer came. */
export interface Answer {
  status: number;
  body: unknown;
}

/** One call to Cloudflare's API, for this zone. The path starts after the zone's ID. */
export type Call = (
  method: "GET" | "PATCH",
  path: string,
  body?: unknown,
) => Promise<Answer>;

export interface ZoneInput {
  wanted: Wanted;
  /** "report" only reads. "apply" also changes what differs. */
  mode: "report" | "apply";
  call: Call;
  /** Waits this many milliseconds between tries. */
  wait: (milliseconds: number) => Promise<void>;
  /** Prints one line. */
  say: (line: string) => void;
}

/** Reads the file of wanted settings. Not written yet. */
export function readWanted(text: string): Read {
  return { ok: false, why: `Not written yet (${String(text.length)}).` };
}

/** True when a live value holds the wanted one. Not written yet. */
export function holds(live: unknown, wanted: Value): boolean {
  return typeof live === "symbol" && typeof wanted === "symbol";
}

/**
 * Holds the live zone against the file. It ends with 0 when every setting
 * is as the file says, with 1 when one differs or could not be changed,
 * and with 2 when it could not check. Not written yet.
 */
export function checkZone(input: ZoneInput): Promise<number> {
  input.say(`Not written yet (${input.mode}).`);
  return Promise.resolve(99);
}
