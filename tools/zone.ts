// Holds the zone's settings at Cloudflare against the file that says what
// they should be, and changes them when asked.
//
// Cloudflare turns on features for a zone that can change what a visitor
// gets: a script added to a page, an address rewritten, a header that
// names another host. infra/zone/settings.json says what each such
// setting has to be. A report reads and compares. An apply also changes
// what differs.
//
// This file holds the rules and no more. zone-command.ts hands it a way
// to call Cloudflare's API.
//
// The job's log is public. Of an answer, only a setting's own value is
// printed, and the status, code, and words of a refusal. Those words go
// through hideAddresses first.

import { hideAddresses } from "./hide-addresses.ts";

export type Value = string | number | boolean | { [key: string]: Value };

export interface Setting {
  /** Cloudflare's name for the setting. */
  id: string;
  /** What it should be. */
  value: Value;
  /** One sentence on why. */
  why: string;
}

/** Settings that Cloudflare keeps together, behind one address. */
export interface Group {
  /** Cloudflare's name for the group: the end of its address. */
  name: string;
  settings: Setting[];
}

export interface Wanted {
  /** The domain, such as jeremiahcarreon.com. */
  zone: string;
  settings: Setting[];
  groups?: Group[];
}

export type Read = { ok: true; wanted: Wanted } | { ok: false; why: string };

/** One answer from Cloudflare's API. The status is 0 when no answer came. */
export interface Answer {
  status: number;
  body: unknown;
}

/** One call to Cloudflare's API, for this zone. The path starts after the zone's ID. */
export type Call = (
  method: "GET" | "PATCH" | "PUT",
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

// A setting's name goes into an address, so it is held to plain
// characters.
const SETTING_ID = /^[a-z0-9_]+$/;
const DOMAIN =
  /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

// A read is tried three times, with these waits between the tries.
const WAITS = [2000, 4000];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const sameKeys = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).sort().join() === [...keys].sort().join();

/** True for text, a number, a yes or no, or a plain object of those. */
function isValue(value: unknown): value is Value {
  if (isRecord(value)) return Object.values(value).every(isValue);
  return ["string", "number", "boolean"].includes(typeof value);
}

/** Reads the file of wanted settings. Anything it does not know is refused. */
export function readWanted(text: string): Read {
  const refused: Read = {
    ok: false,
    why: "The file of zone settings is not in the shape this tool reads.",
  };

  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return refused;
  }
  if (!isRecord(file) || !sameKeys(file, ["zone", "settings"])) return refused;
  const { zone, settings } = file;
  if (typeof zone !== "string" || !DOMAIN.test(zone)) return refused;
  // An empty list is refused. The check can't pass on nothing.
  if (!Array.isArray(settings) || settings.length === 0) return refused;

  const read: Setting[] = [];
  for (const one of settings as unknown[]) {
    if (!isRecord(one) || !sameKeys(one, ["id", "value", "why"]))
      return refused;
    const { id, value, why } = one;
    if (typeof id !== "string" || !SETTING_ID.test(id)) return refused;
    if (!isValue(value)) return refused;
    if (typeof why !== "string" || why.trim() === "") return refused;
    if (read.some((earlier) => earlier.id === id)) return refused;
    read.push({ id, value, why });
  }
  return { ok: true, wanted: { zone, settings: read } };
}

/**
 * True when a live value holds the wanted one. For an object, every part
 * the file names has to match, and other parts are let be.
 */
export function holds(live: unknown, wanted: Value): boolean {
  if (!isRecord(wanted)) return live === wanted;
  if (!isRecord(live)) return false;
  return Object.entries(wanted).every(([key, value]) =>
    holds(live[key], value),
  );
}

/** The parts of a live value that the file names, and nothing more of it. */
function partOf(live: unknown, wanted: Value): unknown {
  if (!isRecord(wanted)) return live;
  if (!isRecord(live)) return live;
  return Object.fromEntries(
    Object.entries(wanted).map(([key, value]) => [
      key,
      partOf(live[key], value),
    ]),
  );
}

/** A value as it is printed. Only kinds of values the file can hold are shown. */
function show(value: unknown): string {
  return isValue(value)
    ? hideAddresses(JSON.stringify(value))
    : "something else";
}

/** The status, code, and words of an answer that was not a yes, on one line. */
function refusal(answer: Answer): string {
  if (answer.status === 0) return "It gave no answer.";
  const status = `It answered with the status ${String(answer.status)}`;
  const errors = isRecord(answer.body) ? answer.body.errors : undefined;
  const first: unknown = Array.isArray(errors) ? errors[0] : undefined;
  if (!isRecord(first) || typeof first.message !== "string") {
    return `${status}.`;
  }
  // Cloudflare's words go on one line, with no address in them.
  const words = hideAddresses(first.message).replace(/\s+/g, " ").trim();
  const code =
    typeof first.code === "number" ? ` (code ${String(first.code)})` : "";
  return `${status}: ${words}${code}.`;
}

/** The result of an answer that says yes, or nothing. */
function resultOf(answer: Answer): Record<string, unknown> | undefined {
  if (answer.status !== 200 || !isRecord(answer.body)) return undefined;
  if (answer.body.success !== true || !isRecord(answer.body.result)) {
    return undefined;
  }
  return answer.body.result;
}

const count = (n: number, total: number) =>
  `${String(n)} of ${String(total)} settings`;

/**
 * Holds the live zone against the file.
 *
 * It ends with 0 when every setting is as the file says. It ends with 1
 * when a setting differs, or could not be changed. It ends with 2 when it
 * could not check: the zone is another one, or a setting could not be
 * read.
 */
export async function checkZone(input: ZoneInput): Promise<number> {
  const { wanted, mode, call, say } = input;

  /** A read, tried again when Cloudflare gave no clear answer. */
  const read = async (path: string): Promise<Answer> => {
    for (let attempt = 0; ; attempt += 1) {
      const answer = await call("GET", path);
      const unclear =
        answer.status === 0 || answer.status === 429 || answer.status >= 500;
      const wait = WAITS[attempt];
      if (!unclear || wait === undefined) return answer;
      await input.wait(wait);
    }
  };

  // A wrong zone ID would read, and with apply change, some other zone.
  // So the zone's own name is held against the file first.
  const zone = await read("");
  const named = resultOf(zone);
  if (named === undefined || typeof named.name !== "string") {
    say(`Cloudflare did not say which zone this is. ${refusal(zone)}`);
    say("Nothing was read or changed.");
    return 2;
  }
  if (named.name !== wanted.zone) {
    // The other zone's name is not printed. It may be private.
    say(
      `The zone ID this job was given is not for ${wanted.zone}. Nothing was read or changed.`,
    );
    return 2;
  }
  say(`The zone is ${wanted.zone}.`);

  let differing = 0;
  let unread = 0;
  let changed = 0;

  for (const setting of wanted.settings) {
    const { id, value, why } = setting;
    const path = `/settings/${id}`;
    const answer = await read(path);
    const result = resultOf(answer);
    // An answer for another setting than the one asked for is not trusted.
    if (result === undefined || result.id !== id) {
      unread += 1;
      say(
        `UNKNOWN  ${id} could not be read. Cloudflare ${refusal(answer).replace(/^It /, "")}`,
      );
      continue;
    }

    if (holds(result.value, value)) {
      say(`ok       ${id} is ${show(value)}`);
      continue;
    }

    const live = show(partOf(result.value, value));
    const differs = `DIFFERS  ${id} is ${live}. It should be ${show(value)}.`;
    if (mode === "report") {
      differing += 1;
      say(`${differs} ${why}`);
      continue;
    }
    if (result.editable === false) {
      differing += 1;
      say(`${differs} Cloudflare does not let this plan change it.`);
      continue;
    }

    // A change is sent once. If it did not take, the next report says so.
    const sent = await call("PATCH", path, { value });
    const now = resultOf(sent);
    if (now !== undefined && now.id === id && holds(now.value, value)) {
      changed += 1;
      say(`CHANGED  ${id} was ${live}. It is now ${show(value)}.`);
    } else {
      differing += 1;
      say(
        `${differs} The change was not made. Cloudflare ${refusal(sent).replace(/^It /, "")}`,
      );
    }
  }

  const total = wanted.settings.length;
  const parts: string[] = [];
  if (changed > 0) {
    parts.push(
      `${String(changed)} ${changed === 1 ? "setting was" : "settings were"} changed.`,
    );
  }
  if (differing > 0) {
    parts.push(
      `${count(differing, total)} ${mode === "apply" ? "still " : ""}${differing === 1 ? "differs" : "differ"} from the file.`,
    );
  }
  if (unread > 0) {
    parts.push(
      `${count(unread, total)} could not be read, so the zone was not fully checked.`,
    );
  }
  if (differing === 0 && unread === 0) {
    parts.push(
      changed > 0
        ? `All ${String(total)} settings are now as the file says.`
        : `All ${String(total)} settings are as the file says.`,
    );
  }
  say(parts.join(" "));

  if (unread > 0) return 2;
  return differing > 0 ? 1 : 0;
}
