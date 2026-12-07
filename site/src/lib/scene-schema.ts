// The format a visitor's agent writes a scene in. From direction/07: it is
// the script's, not the engine's. A script says who is on stage and what
// happens: a cast from the kit's objects, beats with the kit's verbs,
// captions, troubles, and the ways out. It says nothing about pixels. The
// engine in src/kit/script.ts turns it into motion.
//
// Redone for the job folders in direction/14, slice 0. A script draws from
// the shared kit, and from at most one job's folder, which it names as its
// kit. That folder's objects, kinds of job, and verbs join the shared
// ones. A folder's verbs are made for its own objects and its own kind of
// job, so a script can't mix two folders and still play. Decision record
// 50 says why.
//
// SCRIPT_SCHEMA is a JSON Schema of the 2020-12 draft. checkScript reads it
// with a small checker of its own, so no package is needed and the site
// and the MCP server read the same rules. The MCP server's build bundles
// this file, the engine, and the job folders into one file it imports.
//
// On top of the schema, the checker makes sure every name points at a real
// station or beat, and that each object, verb, and kind of job comes from
// the script's own kit. Then it compiles the script as a visitor's, with
// the stage's own engine, so a script that passes is one the stage can
// play. A visitor's script may not carry poses, the escape hatch the
// site's own scripts may use. And no word may look like a key, a
// patient's details, or an address. A script that has one is refused, and
// nothing in it is said back.

import { buildItems } from "../data/build-items";
import { script as priorAuthorization } from "../jobs/prior-authorization.script";
import { FOLDERS } from "../kit/job-folders";
import {
  JOB_PARTS,
  JOBS,
  KIT,
  WAYS,
  type JobKindSpec,
  type KitObject,
  type Role,
} from "../kit/kit";
import {
  compile,
  layout,
  type CastMember,
  type KitJob,
  type Script,
  type Verb,
} from "../kit/script";

/** Where the site plays a visitor's script, carried after the #. */
export const PLAYER_URL = "https://jeremiahcarreon.com/create";
/** The largest script a link may carry, in bytes of JSON. */
export const MAX_SCRIPT_BYTES = 32 * 1024;
/** The name of the kit every script may draw from. */
export const SHARED = "shared";

const NAME = "^[a-z][a-z0-9-]{0,47}$";
const id = (description: string) =>
  ({ type: "string", pattern: NAME, maxLength: 48, description }) as const;
const words = (max: number, description: string) =>
  ({ type: "string", minLength: 1, maxLength: max, description }) as const;
const count = (minimum: number, maximum: number, description: string) =>
  ({ type: "integer", minimum, maximum, description }) as const;

/** A record's entry, if it has one by that name. */
const entry = <T>(
  record: Readonly<Record<string, T>> | undefined,
  name: string,
): T | undefined =>
  record !== undefined && Object.hasOwn(record, name)
    ? record[name]
    : undefined;

/** Each item once, in the order first seen. */
const unique = <T>(items: readonly T[]) => [...new Set(items)];

// One line on what the stage does for each shared verb. The type makes
// sure every verb in script.ts has one, and no other.
const VERB_LINE = {
  press: "A hand presses the station's button, and the job starts.",
  deliver:
    "The job travels on an arc to the station, and the station takes it in.",
  work: "The station does its working animation.",
  produce:
    "The station gives the job back in a new form. With from: the station it comes from. With form: the new form.",
  pick: "The agent picks the values off the job as chips. With missing: that value, counted from 0, is missing.",
  fill: "The chips fly into the blanks of the job. With from: the station the chips come from.",
  sign: "A person's hand signs.",
  send: "The job leaves by one of the ways out. With way: mail, fax, or email.",
  alert:
    "The beacon turns, and bolts fly to the alert devices. With again: the second alert, when a person must finish it.",
  retry:
    "The round arrow turns, and the step is tried again. With again: the second try fails too.",
  refuse: "The barrier stays down, and the lock shakes.",
  stamp: "The stamp arm comes down on a job sent twice.",
  wait: "The job waits, and a clock fills, then turns red.",
  ask: "The agent stops, and the job goes to a person.",
  look: "The camera holds two stations whole: the one it is at, and the one in from.",
} as const satisfies Record<Verb, string>;

/** A kit a script may draw from: the shared one, or a job folder's. */
interface Kit {
  kit: string;
  title: string;
  objects: Readonly<Record<string, KitObject>>;
  kinds: Readonly<Record<string, JobKindSpec>>;
  verbs: Readonly<Record<string, string>>;
  /** The folder's job, whose verbs, objects, and kinds compile it. */
  job?: KitJob;
}

const titleOf = (job: string) =>
  buildItems.find((item) => item.id === job)?.title ?? job;

const SHARED_KIT: Kit = {
  kit: SHARED,
  title: "The shared kit",
  objects: KIT,
  kinds: JOBS,
  verbs: VERB_LINE,
};

/** Each job folder that is on, as a kit. */
const FOLDER_KITS: Kit[] = FOLDERS.filter((job) => job.on).map((job) => ({
  kit: job.id,
  title: titleOf(job.id),
  objects: job.objects ?? {},
  kinds: job.kinds ?? {},
  verbs: Object.fromEntries(
    Object.keys(job.verbs ?? {}).map((verb) => [verb, job.lines?.[verb] ?? ""]),
  ),
  job,
}));

const ALL_KITS = [SHARED_KIT, ...FOLDER_KITS];

/** A station's name that joins two things with a comma or "and". */
const TWO_SYSTEMS = /,|\band\b/i;
const kitNamed = (name: unknown) => FOLDER_KITS.find((one) => one.kit === name);

/** The kits, as a visitor's agent reads them: plain JSON. */
export const KITS = ALL_KITS.map((kit) => ({
  kit: kit.kit,
  title: kit.title,
  objects: Object.entries(kit.objects).map(([object, one]) => ({
    object,
    name: one.name,
    role: one.role,
    line: one.line,
  })),
  kinds: Object.entries(kit.kinds).map(([kind, one]) => ({
    kind,
    line: one.line,
    forms: [...one.forms],
  })),
  verbs: Object.entries(kit.verbs).map(([verb, line]) => ({ verb, line })),
}));

const ALL_OBJECTS = unique(ALL_KITS.flatMap((kit) => Object.keys(kit.objects)));
const ALL_VERBS = unique(ALL_KITS.flatMap((kit) => Object.keys(kit.verbs)));
const ALL_KINDS = unique(ALL_KITS.flatMap((kit) => Object.keys(kit.kinds)));
const WAY_NAMES = Object.keys(WAYS);

const tape = {
  type: "array",
  description: "What the ledger tape prints at this beat.",
  maxItems: 3,
  items: words(60, "One line on the tape."),
} as const;

// What every beat may say, in a step or in a trouble. Each verb's line in
// the kits says which of these it reads.
const beatProperties = {
  caption: words(120, "One short sentence, in the present tense."),
  verb: {
    type: "string",
    enum: ALL_VERBS,
    description:
      "What happens: a shared verb, or one of the script's kit. The stage turns it into motion.",
  },
  at: id("The station it happens at: an id from cast."),
  from: id(
    "The station the job comes from, or the one to look at. An id from cast.",
  ),
  form: id("The form the job takes: one of the forms of the job's kind."),
  way: id(
    "For send: a way out (mail, fax, or email), or a station the job rides out on.",
  ),
  via: id("A station the job passes on its way. An id from cast."),
  signer: words(
    40,
    "For sign: who signs, as a role in a few words, such as the doctor. Never a name.",
  ),
  take: count(0, 6, "How many of the station's stock items go."),
  left: count(0, 6, "How many of each stock are left at the start."),
  twice: {
    type: "boolean",
    description: "For press and produce: it happens twice.",
  },
  again: {
    type: "boolean",
    description:
      "For retry: the second try fails too. For alert: the second alert.",
  },
  missing: count(
    0,
    9,
    "An item that is missing or no good. For the shared pick, counted from 0 in values. A kit's own verb says how it counts.",
  ),
  find: count(1, 9, "For a kit's own verb: the item, from 1, with a mark."),
  wire: count(1, 6, "For a kit's own verb: the wire the job runs, from 1."),
  says: id("For a kit's own verb: the words to show, a name from words."),
  back: id("For a kit's own verb: what goes back."),
  to: {
    type: "array",
    description: "For a kit's own verb: the stations word goes to.",
    minItems: 1,
    maxItems: 4,
    items: id("An id from cast."),
  },
  rival: id("For a kit's own verb: the other station that reaches too."),
  starts: id(
    "For a trouble's first beat: the step whose start it picks up from. An id from beats.",
  ),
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
      enum: ALL_OBJECTS,
      description:
        "The kit object that plays it: from the shared kit, or from the script's kit. Each object may stand once in a scene.",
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

/**
 * A rule: one "if" in the visitor's own words, the step it sits at, and the
 * other way the run goes from there (slice 3a). Built like a trouble, but
 * it is how the business works, not something that went wrong.
 */
const rule = {
  type: "object",
  description:
    "One if in the chore, in the visitor's own words. At its step the run goes another way: its own beats, then on or stop.",
  required: ["id", "when", "then", "from", "beats"],
  properties: {
    id: id("Its id."),
    when: words(
      80,
      "When it applies, in the visitor's own words, such as More than 50 guests.",
    ),
    then: words(
      120,
      "What happens then, in the visitor's own words, such as The manager reads it first.",
    ),
    from: id("The beat where the run goes the other way: an id from beats."),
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
    "Who is on stage, and what happens. Nothing about pixels. The stage does the motion. A script draws from the shared kit, and from at most one job's kit, which it names.",
  type: "object",
  required: ["cast", "beats"],
  properties: {
    kit: {
      type: "string",
      enum: FOLDER_KITS.map((kit) => kit.kit),
      description:
        "A job's kit whose objects, kinds of job, and verbs the script may also use. Leave it out to use the shared kit only.",
    },
    job: {
      type: "string",
      enum: ALL_KINDS,
      description:
        "The kind of job, and so its forms. A shared kind, or one of the script's kit. A sheet if it says nothing.",
    },
    cast: { type: "array", minItems: 1, maxItems: 8, items: member },
    values: {
      type: "array",
      description:
        "The values the agent picks off the job, in order. Sample data only.",
      maxItems: 6,
      items: words(40, "One value."),
    },
    words: {
      type: "object",
      description:
        "The words the job and the stations show, by name. A kit object's drawing reads the names it knows.",
      propertyNames: { pattern: NAME },
      maxProperties: 16,
      additionalProperties: words(60, "The words for one name."),
    },
    alert: {
      type: "array",
      description: "The alert's two lines, if a trouble sends one.",
      minItems: 1,
      maxItems: 2,
      items: words(60, "One line of the alert."),
    },
    end: words(120, "What the caption says once the run is done."),
    thing: words(
      30,
      "What the work is about, in the visitor's own word, such as referral, order, or invoice. The failure plan's questions use it.",
    ),
    timer: words(
      60,
      "When the work starts by itself, on a timer, in plain words, such as Every Monday at 9. Leave it out when a person or another system starts it.",
    ),
    lightEachBeat: {
      type: "boolean",
      description:
        "In a trouble, each beat lights its own station. If not, the light stays on the step the trouble started from.",
    },
    beats: { type: "array", minItems: 1, maxItems: 12, items: step },
    troubles: { type: "array", maxItems: 64, items: trouble },
    rules: {
      type: "array",
      maxItems: 8,
      description:
        "The ifs in the chore, each in the visitor's own words, such as more than 50 guests, or the date is already booked.",
      items: rule,
    },
    ways: {
      type: "object",
      description: "What the tape prints for each way out.",
      propertyNames: { enum: WAY_NAMES },
      maxProperties: WAY_NAMES.length,
      additionalProperties: words(60, "One line on the tape."),
    },
  },
  additionalProperties: false,
} as const;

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
      // An object no kit has is the kit check's to say, with what to use
      // instead. The whole list of every kit's objects only invites more.
      if (rule.enum === ALL_OBJECTS) return;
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
  /\b(password|passwd|secret|token|api[-_ ]?key|private key)\b/i,
  /@[A-Za-z0-9-]+\./,
  /\d{3}[-. )]\s?\d{3}[-. ]\d{4}/,
  /\d{5,}/,
  /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/,
  /\b\d+\s+\w+(\s+\w+)?\s+(street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|way)\b/i,
  /\b(MRN|DOB|SSN|date of birth|medical record|social security)\b/i,
  /\b\d{1,3}(\.\d{1,3}){3}\b/,
];

/**
 * A run of 24 or more letters, digits, dashes, and underscores, with both
 * a letter and a digit in it, such as a raw key. Each run is found once and
 * then looked inside, so a long word costs a single read. A pattern that
 * looked ahead from every place in a run cost the square of its length.
 */
const LONG_RUN = /[A-Za-z0-9_-]{24,}/g;
const hasLongMixedRun = (text: string): boolean => {
  for (const [run] of text.matchAll(LONG_RUN)) {
    if (/\d/.test(run) && /[A-Za-z]/.test(run)) return true;
  }
  return false;
};

/** True if a word looks like a key, a patient's details, or an address. */
const refusedWord = (one: string): boolean =>
  REFUSED_WORDS.some((rule) => rule.test(one)) || hasLongMixedRun(one);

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
  "This script holds words that look like a key, a patient's details, or an address. Nothing in it is said back. Use sample data only. Keys and patient details stay on your own machine, not in this chat.";

const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? (value as unknown[]) : [];
const records = (value: unknown) =>
  list(value).map((one) => (isRecord(one) ? one : {}));

/** The kit, other than the shared one, that has a name of a given sort. */
const ownerOf = (name: string, sort: "objects" | "verbs" | "kinds") =>
  FOLDER_KITS.find((kit) => Object.hasOwn(kit[sort], name));

/** Items as plain words: a, b, and c. */
const and = (items: readonly string[]) =>
  items.length < 3
    ? items.join(" and ")
    : `${items.slice(0, -1).join(", ")}, and ${items.at(-1) ?? ""}`;

/** How the check says a role, before what the shared kit has for it. */
const FOR_ROLE: Record<Role, string | undefined> = {
  start: "For where the work starts",
  system: "For a system that holds records",
  agent: "For the agent",
  person: "For a person who looks or signs",
  out: "For the way the work goes out",
  other: undefined,
};

/**
 * Words in an object's id or label that show its role, for an object no
 * kit has. A word shows one role only. An object whose words show none,
 * or more than one, has a role that can't be told.
 */
const ROLE_HINTS: Partial<Record<Role, readonly string[]>> = {
  start: ["start", "button", "trigger", "request", "intake", "caller"],
  system: [
    "system",
    "records",
    "record",
    "database",
    "db",
    "cabinet",
    "files",
    "crm",
    "erp",
    "ehr",
    "server",
    "storage",
    "spreadsheet",
    "ledger",
    "archive",
  ],
  agent: ["agent", "robot", "bot", "ai", "assistant"],
  person: [
    "person",
    "human",
    "manager",
    "staff",
    "clerk",
    "reviewer",
    "approver",
    "nurse",
    "doctor",
    "supervisor",
  ],
  out: ["out", "outbox", "mail", "mailbox", "email", "fax", "printer", "send"],
};

/** The role an object no kit has shows by its id and label, if one. */
function roleShownBy(object: string, label: unknown): Role | undefined {
  const words = `${object} ${typeof label === "string" ? label : ""}`
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  const shown = (Object.keys(ROLE_HINTS) as Role[]).filter((role) =>
    ROLE_HINTS[role]?.some((hint) => words.includes(hint)),
  );
  return shown.length === 1 ? shown[0] : undefined;
}

/** A kit's objects as plain words: each id, and its name. */
const objectsIn = (objects: [string, KitObject][]) =>
  and(objects.map(([object, one]) => `${object} (${one.name})`));

/**
 * What to use in place of an object: what the shared kit has for its role,
 * and what the script's own kit has. If the role can't be told, every
 * object in each.
 */
function useInstead(role: Role | undefined, own: Kit | undefined): string {
  const forRole = (kit: Kit) =>
    Object.entries(kit.objects).filter(
      ([, one]) => role === undefined || one.role === role,
    );
  const shared = forRole(SHARED_KIT);
  const words = role === undefined ? undefined : FOR_ROLE[role];
  const said = [
    role === undefined
      ? `The shared kit has ${objectsIn(shared)}.`
      : words === undefined || shared.length === 0
        ? `The shared kit has nothing in its place. It has ${objectsIn(Object.entries(SHARED_KIT.objects))}.`
        : `${words}, the shared kit has ${objectsIn(shared)}.`,
  ];
  const mine = own === undefined ? [] : forRole(own);
  if (own !== undefined && mine.length > 0) {
    said.push(`The kit ${own.kit} has ${objectsIn(mine)}.`);
  }
  return said.join(" ");
}

/**
 * Each object, verb, and kind of job must come from the shared kit or from
 * the script's own kit. An object or a verb from another kit, or an object
 * no kit has, is told what to use instead. Verbs and kinds no kit has are
 * the schema's to report.
 */
function kitCheck(script: Record<string, unknown>, out: string[]) {
  const own = kitNamed(script.kit);
  const scriptsKit =
    own === undefined
      ? "The script names no kit."
      : `The script's kit is ${own.kit}.`;
  const sharedVerbs = Object.keys(SHARED_KIT.verbs);
  const ownVerbs = Object.keys(own?.verbs ?? {}).filter(
    (verb) => !sharedVerbs.includes(verb),
  );
  const verbsInstead = [
    `The shared kit has ${and(sharedVerbs)}.`,
    ...(own !== undefined && ownVerbs.length > 0
      ? [`The kit ${own.kit} also has ${and(ownVerbs)}.`]
      : []),
  ].join(" ");
  const fits = (
    name: unknown,
    sort: "objects" | "verbs" | "kinds",
    path: string,
    label?: unknown,
  ) => {
    if (typeof name !== "string") return;
    if (Object.hasOwn(SHARED_KIT[sort], name)) return;
    if (own !== undefined && Object.hasOwn(own[sort], name)) return;
    const owner = ownerOf(name, sort);
    const where = (kit: Kit) =>
      `is in the kit ${kit.kit} (${kit.title}). ${scriptsKit}`;
    if (sort === "objects") {
      const object = entry(owner?.objects, name);
      out.push(
        owner === undefined || object === undefined
          ? `${path}: ${name} is in no kit. ${useInstead(roleShownBy(name, label), own)}`
          : `${path}: ${object.name} ${where(owner)} ${useInstead(object.role, own)}`,
      );
    } else if (owner === undefined) {
      return;
    } else if (sort === "verbs") {
      out.push(`${path}: ${name} ${where(owner)} ${verbsInstead}`);
    } else {
      out.push(
        own === undefined
          ? `${path}: comes from the kit ${owner.kit}, and the script names no kit`
          : `${path}: comes from the kit ${owner.kit}, and the script's kit is ${own.kit}`,
      );
    }
  };
  fits(script.job, "kinds", "/job");
  const seen = new Set<string>();
  for (const [index, one] of records(script.cast).entries()) {
    const path = `/cast/${String(index)}/object`;
    fits(one.object, "objects", path, one.label);
    if (typeof one.object !== "string") continue;
    // The player finds each part by its name alone, and two of one object
    // would share every name.
    if (seen.has(one.object)) {
      out.push(`${path}: ${one.object} may stand once in a scene`);
    }
    seen.add(one.object);
    // Direction/29: a system's station names one system. Two systems are
    // two things to a visitor, and each trouble names its station.
    const role = ALL_KITS.flatMap((kit) => Object.entries(kit.objects)).find(
      ([object]) => object === one.object,
    )?.[1].role;
    if (
      role === "system" &&
      typeof one.label === "string" &&
      TWO_SYSTEMS.test(one.label)
    ) {
      out.push(
        `/cast/${String(index)}/label: names two systems. Give each system its own station.`,
      );
    }
  }
  const verbs = [
    ...records(script.beats).map(
      (one, index) => [one, `/beats/${String(index)}`] as const,
    ),
    ...records(script.troubles).flatMap((trouble, at) =>
      records(trouble.beats).map(
        (one, index) =>
          [one, `/troubles/${String(at)}/beats/${String(index)}`] as const,
      ),
    ),
  ];
  for (const [one, path] of verbs) fits(one.verb, "verbs", `${path}/verb`);
}

/** Every part an object's drawing has, by the names its contract uses. */
function partsOf(object: KitObject | undefined): string[] {
  if (object === undefined) return [];
  return [
    ...Object.keys(object.parts),
    ...Object.values(object.states).flatMap((changes) => Object.keys(changes)),
    ...(object.stock ?? []).map((item) => item.part),
    ...(object.marks ?? []),
  ];
}

/** The parts a kind of job names, when it names them as a list. */
const partsOfKind = (kind: JobKindSpec | undefined): string[] =>
  kind?.parts === undefined || typeof kind.parts === "function"
    ? []
    : Object.keys(kind.parts);

/** Names that must point at a station, a beat, or a part, and ids used once. */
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
  const rules = records(script.rules);
  once(cast, "/cast");
  once(beats, "/beats");
  once(troubles, "/troubles");
  once(rules, "/rules");
  const stations = new Set(cast.map((one) => one.id));
  const steps = new Set(beats.map((one) => one.id));
  const values = list(script.values).length;
  const own = kitNamed(script.kit);
  const kind =
    typeof script.job === "string" ? script.job : (Object.keys(JOBS)[0] ?? "");
  const kindSpec = entry(own?.kinds, kind) ?? entry(SHARED_KIT.kinds, kind);
  const forms = kindSpec?.forms;
  // Every name the stage can draw for this script: the ways out, the
  // stations, the kind's forms, the named words, and each part of the
  // cast's drawings and of the job.
  const known = new Set<unknown>([
    ...WAY_NAMES,
    ...stations,
    ...(forms ?? []),
    ...(isRecord(script.words) ? Object.keys(script.words) : []),
    ...Object.keys(JOB_PARTS),
    ...partsOfKind(kindSpec),
    ...cast.flatMap((one) =>
      typeof one.object === "string"
        ? partsOf(
            entry(own?.objects, one.object) ??
              entry(SHARED_KIT.objects, one.object),
          )
        : [],
    ),
  ]);
  // The shared pick counts missing from 0 in values. A kit's own pick
  // counts its own way.
  const sharedPick = own === undefined || !Object.hasOwn(own.verbs, "pick");

  const checkBeat = (one: Record<string, unknown>, path: string) => {
    for (const key of ["at", "from", "via", "rival"] as const) {
      if (typeof one[key] === "string" && !stations.has(one[key])) {
        out.push(`${path}/${key}: names a station that is not in cast`);
      }
    }
    for (const [index, name] of list(one.to).entries()) {
      if (typeof name === "string" && !stations.has(name)) {
        out.push(
          `${path}/to/${String(index)}: names a station that is not in cast`,
        );
      }
    }
    if (typeof one.starts === "string" && !steps.has(one.starts)) {
      out.push(`${path}/starts: names a beat that is not in beats`);
    }
    // The shared send goes by a way out, or rides out on a station. A
    // kit's own verbs may name more: a chute, a message, a reply.
    if (
      own === undefined &&
      typeof one.way === "string" &&
      !WAY_NAMES.includes(one.way) &&
      !stations.has(one.way)
    ) {
      out.push(
        `${path}/way: names neither a way out (${WAY_NAMES.join(", ")}) nor a station in cast`,
      );
    }
    for (const key of ["way", "says", "back"] as const) {
      if (
        own !== undefined &&
        typeof one[key] === "string" &&
        !known.has(one[key])
      ) {
        out.push(`${path}/${key}: names nothing the kit ${own.kit} draws`);
      }
    }
    if (
      typeof one.form === "string" &&
      forms !== undefined &&
      !forms.includes(one.form)
    ) {
      out.push(`${path}/form: is not a form of the job's kind, ${kind}`);
    }
    if (one.verb === "look" && one.from === undefined) {
      out.push(`${path}: needs from, for look`);
    }
    if (
      sharedPick &&
      one.verb === "pick" &&
      typeof one.missing === "number" &&
      one.missing >= values
    ) {
      out.push(`${path}/missing: must be less than the number of values`);
    }
  };
  for (const [index, one] of beats.entries()) {
    checkBeat(one, `/beats/${String(index)}`);
  }
  // A trouble and a rule each start at a step, play their own beats, and
  // go on from a step or stop.
  for (const [name, list] of [
    ["troubles", troubles],
    ["rules", rules],
  ] as const) {
    for (const [index, one] of list.entries()) {
      const path = `/${name}/${String(index)}`;
      for (const key of ["from", "goOn"] as const) {
        if (typeof one[key] === "string" && !steps.has(one[key])) {
          out.push(`${path}/${key}: names a beat that is not in beats`);
        }
      }
      for (const [at, inner] of records(one.beats).entries()) {
        checkBeat(inner, `${path}/beats/${String(at)}`);
      }
      // Direction/32: an unless inside a rule is a second rule, with its
      // own row, its own Play, and its own test.
      if (name === "rules") {
        for (const key of ["when", "then"] as const) {
          if (typeof one[key] === "string" && /\bunless\b/i.test(one[key])) {
            out.push(`${path}/${key}: holds an unless. Make it a second rule.`);
          }
        }
      }
    }
  }
}

/** True if every number anywhere in a value is a finite one. */
function finite(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(finite);
  if (isRecord(value)) return Object.values(value).every(finite);
  return true;
}

/** True if any word in a value looks like a key, a patient's details, or an address. */
export const holdsRefusedWords = (value: unknown): boolean =>
  wordsIn(value).some(refusedWord);

/** A name plate's width, as the stage draws it: src/kit/Plate.astro. */
const plateWidth = (words: string) => words.length * 19 + 36;
/** The way out's own names, one for each way it sends by. */
const WAY_WORDS: Record<keyof typeof WAYS, string> = {
  mail: "Mail",
  fax: "Fax",
  email: "Email",
};

/**
 * Names that run into each other on the stage (direction/20, fix H). Each
 * station's plate sits under its middle. The way out's plates are its
 * ways: the ones the script sends by, or all three.
 */
function nameCheck(
  script: Record<string, unknown>,
  job: KitJob | undefined,
  problems: string[],
): void {
  const cast = records(script.cast) as unknown as CastMember[];
  let places: ReturnType<typeof layout>;
  try {
    places = layout(cast, { ...KIT, ...(job?.objects ?? {}) });
  } catch {
    return;
  }
  const said = isRecord(script.ways)
    ? Object.keys(script.ways).filter((one) => Object.hasOwn(WAYS, one))
    : [];
  const ways = (
    said.length > 0 ? said : Object.keys(WAYS)
  ) as (keyof typeof WAYS)[];
  const plates = places.flatMap((place, index) => {
    const named = (name: string, middle: number) => {
      const width = plateWidth(name);
      return {
        index,
        name,
        left: middle - width / 2,
        right: middle + width / 2,
      };
    };
    return place.object === "way-out"
      ? ways.map((way) => named(WAY_WORDS[way], place.x + WAYS[way].x))
      : [named(cast.at(index)?.label ?? "", place.x)];
  });
  plates.sort((a, b) => a.left - b.left);
  for (const [at, one] of plates.entries()) {
    const next = plates.at(at + 1);
    if (next === undefined || next.index === one.index) continue;
    if (one.right <= next.left) continue;
    // The longer name gives way.
    const [long, other] =
      one.name.length >= next.name.length ? [one, next] : [next, one];
    problems.push(
      `/cast/${String(long.index)}/label: its name runs into ${other.name} on the stage. Use fewer words.`,
    );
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
  if (holdsRefusedWords(script)) {
    return { ok: false, refused: true, problems: [REFUSED] };
  }
  const problems: string[] = [];
  const root: Rule = SCRIPT_SCHEMA;
  against(script, root, "", problems);
  kitCheck(script, problems);
  crossCheck(script, problems);
  if (problems.length === 0) {
    // The stage itself, as it plays a visitor's script, with the script's
    // kit. Its words here are its own, or names that have passed the
    // refusals above.
    const job = kitNamed(script.kit)?.job;
    try {
      const played: Record<string, unknown> = { ...script };
      delete played.kit;
      // A rule plays as a trouble does, from its step. Until the stage
      // has its own way to play one, it is checked as one (slice 3a).
      delete played.rules;
      const rules = records(script.rules);
      if (rules.length > 0) {
        played.troubles = [
          ...records(script.troubles),
          ...rules.map((one) => ({
            id: `rule-${String(one.id)}`,
            label: one.when,
            from: one.from,
            ...(one.goOn === undefined ? {} : { goOn: one.goOn }),
            beats: one.beats,
          })),
        ];
      }
      const scene = compile(played as unknown as Script, {
        visitor: true,
        ...(job === undefined
          ? {}
          : {
              ...(job.verbs === undefined ? {} : { verbs: job.verbs }),
              ...(job.objects === undefined ? {} : { objects: job.objects }),
              ...(job.kinds === undefined ? {} : { kinds: job.kinds }),
            }),
      });
      if (!finite(scene)) {
        problems.push(
          "(root): the stage can't play it. A move came out as a number that is not finite.",
        );
      }
      nameCheck(script, job, problems);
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

/** A value, less every mark for the code view, at any depth. */
function withoutCodeMarks(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutCodeMarks);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "code")
      .map(([key, inner]) => [key, withoutCodeMarks(inner)]),
  );
}

/**
 * A job's own script, as a visitor's: its marks for the code view out, its
 * notice out (the site says that), and its folder named as its kit. For
 * starting points, which load a job's script into the chat.
 */
export function visitorScript(job: string): Record<string, unknown> {
  if (job === "prior-authorization") {
    return withoutCodeMarks(priorAuthorization) as Record<string, unknown>;
  }
  const kit = kitNamed(job);
  if (kit?.job === undefined) {
    throw new Error(`No job ${job} with a scene that is on.`);
  }
  const script: Script = { ...kit.job.script };
  delete script.notice;
  return {
    kit: kit.kit,
    ...(withoutCodeMarks(script) as Record<string, unknown>),
  };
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

/** The link that plays a script on the site. Check the script first. */
export const playerLink = (script: unknown): string =>
  `${PLAYER_URL}#scene=${encodeScript(script)}`;
