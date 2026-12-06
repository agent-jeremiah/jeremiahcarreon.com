// The format a visitor's agent writes a scene in. From direction/07: it is
// the script's, not the engine's. A script says who is on stage and what
// happens: a cast from the kit's objects, beats with the verbs, captions,
// troubles, and the ways out. It says nothing about pixels. The engine in
// src/kit/script.ts turns it into motion.
//
// SCRIPT_SCHEMA is a JSON Schema of the 2020-12 draft. checkScript reads it
// with a small checker of its own, so no package is needed and the site
// and the MCP server read the same rules. The kit's objects and the verbs
// come from kit.ts and script.ts, so there is one list of each.
//
// On top of the schema, the checker makes sure every name points at a real
// station or beat, and then compiles the script as a visitor's, so a
// script that passes is one the stage can play. A visitor's script may not
// carry poses, the escape hatch the site's own scripts may use. And no
// word may look like a key, a patient's details, or an address. A script
// that has one is refused, and nothing in it is said back.

import { KIT, WAYS } from "../kit/kit.ts";
import { compile, VERBS, type Script, type Verb } from "../kit/script.ts";

/** Where the site's player reads a script, after the #. */
export const PLAYER_URL = "https://jeremiahcarreon.com/play";
/** The largest script a link may carry, in bytes of JSON. */
export const MAX_SCRIPT_BYTES = 12 * 1024;

const NAME = "^[a-z][a-z0-9-]{0,47}$";
const id = (description: string) =>
  ({ type: "string", pattern: NAME, maxLength: 48, description }) as const;
const words = (max: number, description: string) =>
  ({ type: "string", minLength: 1, maxLength: max, description }) as const;

/** The forms the job can take when a station gives it back. */
const FORMS = ["slip", "record", "letterform", "envelope"] as const;
const WAY_NAMES = Object.keys(WAYS);
const KIT_OBJECTS = Object.keys(KIT);

const tape = {
  type: "array",
  description: "What the ledger tape prints at this beat.",
  maxItems: 3,
  items: words(60, "One line on the tape."),
} as const;

// What every beat may say, in a step or in a trouble.
const beatProperties = {
  caption: words(120, "One short sentence, in the present tense."),
  verb: {
    type: "string",
    enum: [...VERBS],
    description: "What happens. The stage turns it into motion.",
  },
  at: id("The station it happens at: an id from cast."),
  from: id(
    "For produce, fill, and look: the station the job comes from, or the one to look at. An id from cast.",
  ),
  form: {
    type: "string",
    enum: [...FORMS],
    description:
      "For produce: the form the job takes. slip is the request, record a record with lines, letterform a letter with blanks, and envelope a sealed letter.",
  },
  way: {
    type: "string",
    enum: WAY_NAMES,
    description: "For send: the way out it takes.",
  },
  twice: {
    type: "boolean",
    description: "For press: the button is pressed twice.",
  },
  missing: {
    type: "integer",
    minimum: 0,
    maximum: 5,
    description:
      "For pick: the value that is missing, counted from 0 in values.",
  },
  tape,
} as const;

const member = {
  type: "object",
  description: "A station on stage. The stage stands them left to right.",
  required: ["id", "object", "label"],
  properties: {
    id: id("Its id, used by the beats."),
    object: {
      type: "string",
      enum: KIT_OBJECTS,
      description: "The kit object that plays it.",
    },
    label: words(60, "The words under it."),
  },
  additionalProperties: false,
} as const;

const step = {
  type: "object",
  description: "A beat of the run, in order.",
  required: ["id", "title", "caption", "verb", "at"],
  properties: {
    id: id("Its id, used by the troubles."),
    title: words(60, "A short name for the step."),
    ...beatProperties,
  },
  additionalProperties: false,
} as const;

const beat = {
  type: "object",
  description: "A beat of a trouble.",
  required: ["caption", "verb", "at"],
  properties: beatProperties,
  additionalProperties: false,
} as const;

const trouble = {
  type: "object",
  description:
    "A run where something goes wrong, for the Break it tray. It starts at a beat, plays its own beats, and goes on or stops.",
  required: ["id", "label", "from", "beats"],
  properties: {
    id: id("Its id."),
    label: words(60, "Its name in the Break it tray."),
    from: id("The beat it starts at: an id from beats."),
    goOn: id(
      "The beat the run goes on from after it. Leave it out, and the run stops.",
    ),
    beats: { type: "array", minItems: 1, maxItems: 6, items: beat },
  },
  additionalProperties: false,
} as const;

export const SCRIPT_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://jeremiahcarreon.com/script.schema.json",
  title: "A scene's script on jeremiahcarreon.com",
  description:
    "Who is on stage, and what happens. Nothing about pixels. The stage does the motion.",
  type: "object",
  required: ["cast", "beats"],
  properties: {
    cast: { type: "array", minItems: 1, maxItems: 8, items: member },
    values: {
      type: "array",
      description:
        "The values the agent picks off the job, in order. Sample data only.",
      maxItems: 6,
      items: words(40, "One value."),
    },
    beats: { type: "array", minItems: 1, maxItems: 12, items: step },
    troubles: { type: "array", maxItems: 6, items: trouble },
    ways: {
      type: "object",
      description: "What the tape prints for each way out.",
      propertyNames: { enum: WAY_NAMES },
      maxProperties: WAY_NAMES.length,
      additionalProperties: words(60, "One line on the tape."),
    },
  },
  additionalProperties: false,
  $defs: { member, step, beat, trouble },
} as const;

/** Each kit object, with its one line, for a visitor's agent. */
export const KIT_LINES = Object.entries(KIT).map(([object, one]) => ({
  object,
  line: one.line,
}));

// One line on what the stage does for each verb. The type makes sure
// every verb in script.ts has one, and no other.
const VERB_LINE = {
  press: "A hand presses the station's button, and the job starts.",
  deliver:
    "The job travels on an arc to the station, and the station takes it in.",
  work: "The station does its working animation.",
  produce: "The station gives the job back in a new form.",
  pick: "The agent picks the values off the job as chips.",
  fill: "The chips fly into the blanks of the job.",
  sign: "A person's hand signs.",
  send: "The job leaves by one of the ways out.",
  alert: "The beacon turns, and bolts fly to the alert devices.",
  retry: "The round arrow turns, and the step is tried again.",
  refuse: "The barrier stays down, and the lock shakes.",
  stamp: "The stamp arm comes down on a job sent twice.",
  wait: "The job waits, and a clock fills, then turns red.",
  ask: "The agent stops, and the job goes to a person.",
  look: "The camera holds two stations whole: the one it is at, and the one in from.",
} as const satisfies Record<Verb, string>;

/** Each verb, in order, with one line on what the stage does. */
export const VERB_LINES = VERBS.map((verb) => ({
  verb,
  line: VERB_LINE[verb],
}));

/** A small script that passes, to start from. Sample data only. */
export const EXAMPLE_SCRIPT = {
  cast: [
    { id: "desk", object: "front-desk", label: "Help desk" },
    { id: "orders", object: "cabinet", label: "Order records" },
    { id: "agent", object: "robot", label: "The agent" },
    { id: "reply", object: "writing-desk", label: "The reply" },
    { id: "out", object: "way-out", label: "Mail, fax, or email" },
  ],
  values: ["Sam Sample", "Order A", "Arrived broken"],
  beats: [
    {
      id: "ask",
      title: "A customer asks",
      caption: "A customer asks for a refund.",
      verb: "press",
      at: "desk",
    },
    {
      id: "find",
      title: "Find the order",
      caption: "The request goes to the order records.",
      verb: "deliver",
      at: "orders",
    },
    {
      id: "order",
      title: "The order comes back",
      caption: "The order comes back.",
      verb: "produce",
      at: "agent",
      from: "orders",
      form: "record",
    },
    {
      id: "pick",
      title: "Pick the facts",
      caption: "The agent picks what the reply needs.",
      verb: "pick",
      at: "agent",
    },
    {
      id: "draft",
      title: "Draft the reply",
      caption: "It drafts the reply.",
      verb: "fill",
      at: "reply",
      from: "agent",
    },
    {
      id: "approve",
      title: "A person approves",
      caption: "A person reads it and signs.",
      verb: "sign",
      at: "reply",
    },
    {
      id: "send",
      title: "Send it",
      caption: "The reply goes out by mail.",
      verb: "send",
      at: "out",
      way: "mail",
      tape: ["Sent by mail."],
    },
  ],
  troubles: [
    {
      id: "no-reason",
      label: "No reason given",
      from: "pick",
      beats: [
        {
          caption: "The reason is missing.",
          verb: "pick",
          at: "agent",
          missing: 2,
        },
        {
          caption: "It asks a person. It does not guess.",
          verb: "ask",
          at: "agent",
        },
      ],
    },
  ],
  ways: { mail: "Sent by mail." },
} as const satisfies Script;

export type Checked =
  { ok: true } | { ok: false; problems: string[]; refused?: boolean };

// The schema's own shape, as the checker reads it.
interface Rule {
  type?: string;
  enum?: readonly string[];
  required?: readonly string[];
  properties?: Readonly<Record<string, Rule>>;
  additionalProperties?: Rule | false;
  propertyNames?: { pattern?: string; enum?: readonly string[] };
  minProperties?: number;
  maxProperties?: number;
  items?: Rule;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const where = (path: string) => (path === "" ? "(root)" : path);
const plural = (n: number, one: string) =>
  `${String(n)} ${n === 1 ? one : one.endsWith("y") ? `${one.slice(0, -1)}ies` : `${one}s`}`;

/** Every way a value breaks a rule of the schema, by where it is. */
function against(value: unknown, rule: Rule, path: string, out: string[]) {
  const at = where(path);
  if (rule.type === "object") {
    if (!isRecord(value)) {
      out.push(`${at}: must be an object`);
      return;
    }
    for (const name of rule.required ?? []) {
      if (!(name in value)) out.push(`${at}: needs ${name}`);
    }
    const names = Object.keys(value);
    if (rule.minProperties !== undefined && names.length < rule.minProperties) {
      out.push(`${at}: needs at least ${plural(rule.minProperties, "entry")}`);
    }
    if (rule.maxProperties !== undefined && names.length > rule.maxProperties) {
      out.push(
        `${at}: may have at most ${plural(rule.maxProperties, "entry")}`,
      );
    }
    const { propertyNames } = rule;
    if (propertyNames?.pattern !== undefined) {
      const pattern = new RegExp(propertyNames.pattern);
      if (names.some((name) => !pattern.test(name))) {
        out.push(
          `${at}: has a name that is not lower case letters, digits, and dashes`,
        );
      }
    }
    if (propertyNames?.enum !== undefined) {
      const allowed = propertyNames.enum;
      if (names.some((name) => !allowed.includes(name))) {
        out.push(`${at}: may only name ${allowed.join(", ")}`);
      }
    }
    for (const [name, inner] of Object.entries(value)) {
      const own = rule.properties?.[name];
      if (own !== undefined) {
        against(inner, own, `${path}/${name}`, out);
      } else if (rule.additionalProperties === false) {
        out.push(`${at}: has ${name}, which is not allowed`);
      } else if (rule.additionalProperties !== undefined) {
        against(inner, rule.additionalProperties, `${path}/${name}`, out);
      }
    }
    return;
  }
  if (rule.type === "array") {
    if (!Array.isArray(value)) {
      out.push(`${at}: must be a list`);
      return;
    }
    if (rule.minItems !== undefined && value.length < rule.minItems) {
      out.push(`${at}: needs at least ${plural(rule.minItems, "item")}`);
    }
    if (rule.maxItems !== undefined && value.length > rule.maxItems) {
      out.push(`${at}: may have at most ${plural(rule.maxItems, "item")}`);
    }
    if (rule.items !== undefined) {
      for (const [index, inner] of value.entries()) {
        against(inner, rule.items, `${path}/${String(index)}`, out);
      }
    }
    return;
  }
  if (rule.type === "boolean") {
    if (typeof value !== "boolean") out.push(`${at}: must be true or false`);
    return;
  }
  if (rule.type === "integer") {
    if (typeof value !== "number" || !Number.isInteger(value)) {
      out.push(`${at}: must be a whole number`);
      return;
    }
    if (rule.minimum !== undefined && value < rule.minimum) {
      out.push(`${at}: must be at least ${String(rule.minimum)}`);
    }
    if (rule.maximum !== undefined && value > rule.maximum) {
      out.push(`${at}: must be at most ${String(rule.maximum)}`);
    }
    return;
  }
  if (rule.type === "string") {
    if (typeof value !== "string") {
      out.push(`${at}: must be text`);
      return;
    }
    if (rule.enum !== undefined) {
      if (!rule.enum.includes(value)) {
        out.push(`${at}: must be one of ${rule.enum.join(", ")}`);
      }
      return;
    }
    if (rule.minLength !== undefined && value.length < rule.minLength) {
      out.push(`${at}: must not be empty`);
    }
    if (rule.maxLength !== undefined && value.length > rule.maxLength) {
      out.push(`${at}: must be at most ${String(rule.maxLength)} characters`);
    }
    if (rule.pattern !== undefined && !new RegExp(rule.pattern).test(value)) {
      out.push(`${at}: is not in the allowed form`);
    }
  }
}

// Words that look like a key, a patient's details, or an address.
const REFUSED_WORDS: RegExp[] = [
  /\b(sk|pk|rk)[-_](live|test)[-_]/i,
  /\bAKIA[0-9A-Z]{12,}/,
  /\bgh[pousr]_[A-Za-z0-9]{10,}/,
  /\bBearer\s+\S{8,}/i,
  /\beyJ[A-Za-z0-9_-]{10,}/,
  /(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{24,}/,
  /\b(password|passwd|secret|token|api[-_ ]?key|private key)\b/i,
  /@[A-Za-z0-9-]+\./,
  /\d{3}[-. )]\s?\d{3}[-. ]\d{4}/,
  /\d{5,}/,
  /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/,
  /\b\d+\s+\w+(\s+\w+)?\s+(street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|way)\b/i,
  /\b(MRN|DOB|SSN|date of birth|medical record|social security)\b/i,
  /\b\d{1,3}(\.\d{1,3}){3}\b/,
];

/** Every name and every piece of text in a value. */
function wordsIn(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const one of value) wordsIn(one, out);
  else if (isRecord(value)) {
    for (const [name, inner] of Object.entries(value)) {
      out.push(name);
      wordsIn(inner, out);
    }
  }
  return out;
}

const REFUSED =
  "This script holds words that look like a key, a patient's details, or an address. Nothing in it is said back. Use sample data only. Keys and patient details stay on your own machine, not into this chat.";

const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? (value as unknown[]) : [];
const records = (value: unknown) =>
  list(value).map((one) => (isRecord(one) ? one : {}));

/** Names that must point at a station or a beat, and ids used once. */
function crossCheck(script: Record<string, unknown>, out: string[]) {
  const once = (items: Record<string, unknown>[], path: string) => {
    const seen = new Set<unknown>();
    for (const [index, one] of items.entries()) {
      if (seen.has(one.id))
        out.push(`${path}/${String(index)}/id: is used twice`);
      seen.add(one.id);
    }
  };
  const cast = records(script.cast);
  const beats = records(script.beats);
  const troubles = records(script.troubles);
  once(cast, "/cast");
  once(beats, "/beats");
  once(troubles, "/troubles");
  const stations = new Set(cast.map((one) => one.id));
  const steps = new Set(beats.map((one) => one.id));
  const values = list(script.values).length;

  const checkBeat = (one: Record<string, unknown>, path: string) => {
    for (const key of ["at", "from"] as const) {
      if (typeof one[key] === "string" && !stations.has(one[key])) {
        out.push(`${path}/${key}: names a station that is not in cast`);
      }
    }
    if (one.verb === "look" && one.from === undefined) {
      out.push(`${path}: needs from, for look`);
    }
    if (typeof one.missing === "number" && one.missing >= values) {
      out.push(`${path}/missing: must be less than the number of values`);
    }
  };
  for (const [index, one] of beats.entries()) {
    checkBeat(one, `/beats/${String(index)}`);
  }
  for (const [index, one] of troubles.entries()) {
    const path = `/troubles/${String(index)}`;
    for (const key of ["from", "goOn"] as const) {
      if (typeof one[key] === "string" && !steps.has(one[key])) {
        out.push(`${path}/${key}: names a beat that is not in beats`);
      }
    }
    for (const [at, inner] of records(one.beats).entries()) {
      checkBeat(inner, `${path}/beats/${String(at)}`);
    }
  }
}

/** A script checked: fine, or every problem with it, by where it is. */
export function checkScript(
  script: unknown,
  options: { forLink?: boolean } = {},
): Checked {
  if (!isRecord(script)) {
    return { ok: false, problems: ["(root): must be an object"] };
  }
  if (
    wordsIn(script).some((one) => REFUSED_WORDS.some((rule) => rule.test(one)))
  ) {
    return { ok: false, refused: true, problems: [REFUSED] };
  }
  const problems: string[] = [];
  const root: Rule = SCRIPT_SCHEMA;
  against(script, root, "", problems);
  crossCheck(script, problems);
  if (problems.length === 0) {
    // The stage itself, as it plays a visitor's script. Its words here
    // are its own, or names that have passed the refusals above.
    try {
      compile(script as unknown as Script, { visitor: true });
    } catch (error) {
      problems.push(
        `(root): the stage can't play it. ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (options.forLink === true) {
    const bytes = new TextEncoder().encode(JSON.stringify(script)).length;
    if (bytes > MAX_SCRIPT_BYTES) {
      problems.push(
        `(root): is larger than ${String(MAX_SCRIPT_BYTES)} bytes, too large for a link`,
      );
    }
  }
  return problems.length === 0 ? { ok: true } : { ok: false, problems };
}

/** A script as text that fits after the # of a link: base64url of its JSON. */
export function encodeScript(script: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(script));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** A script read back from a link, or null if it is not one. */
export function decodeScript(carried: string): Record<string, unknown> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(carried)) return null;
  try {
    const binary = atob(carried.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const value: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

/** The player's link for a script. Check the script first. */
export const playerLink = (script: unknown): string =>
  `${PLAYER_URL}#scene=${encodeScript(script)}`;
