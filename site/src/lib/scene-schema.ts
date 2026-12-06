// One format for a scene, for the site's own jobs and for a visitor's.
// It follows Scene in stage.ts: stations, parts with where each starts,
// steps with poses and delays, an optional opening, the ways out, and an
// optional failing run with its beats.
//
// SCENE_SCHEMA is a JSON Schema of the 2020-12 draft. checkScene reads it
// with a small checker of its own, so no package is needed and the site
// and the MCP server read the same rules. On top of the schema, it checks
// that every name points at a real station, step, or part, and that no
// word looks like a key, a patient's details, or an address. A scene that
// does is refused, and nothing in it is said back.
//
// When the engine grows, this file grows with it, and the site's own
// scenes must still pass.

/** Where the site's player reads a scene, after the #. */
export const PLAYER_URL = "https://jeremiahcarreon.com/play";
/** The largest scene a link may carry, in bytes of JSON. */
export const MAX_SCENE_BYTES = 12 * 1024;

const NAME = "^[a-z][a-z0-9-]{0,47}$";
const WORDS = { type: "string", minLength: 1, maxLength: 60 } as const;
const MS = { type: "number", minimum: 0, maximum: 10000 } as const;
const MOVE = { type: "number", minimum: -10000, maximum: 10000 } as const;
const SIZE = { type: "number", minimum: 0, maximum: 20 } as const;
const SHARE = { type: "number", minimum: 0, maximum: 1 } as const;

const change = {
  type: "object",
  description: "Where a part sits, as changes from where it is drawn.",
  properties: {
    dx: MOVE,
    dy: MOVE,
    s: SIZE,
    sx: SIZE,
    r: { type: "number", minimum: -720, maximum: 720 },
    o: SHARE,
    d: SHARE,
  },
  additionalProperties: false,
} as const;

const poses = {
  type: "object",
  description: "A change for each part named.",
  propertyNames: { pattern: NAME },
  maxProperties: 400,
  additionalProperties: { $ref: "#/$defs/change" },
} as const;

const delays = {
  type: "object",
  description: "How long each part waits before it moves, in milliseconds.",
  propertyNames: { pattern: NAME },
  maxProperties: 400,
  additionalProperties: MS,
} as const;

export const SCENE_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://jeremiahcarreon.com/scene.schema.json",
  title: "A scene on jeremiahcarreon.com",
  type: "object",
  required: ["stations", "parts", "steps", "sends"],
  properties: {
    stations: {
      type: "array",
      minItems: 1,
      maxItems: 12,
      items: {
        type: "object",
        required: ["id", "label"],
        properties: { id: { type: "string", pattern: NAME }, label: WORDS },
        additionalProperties: false,
      },
    },
    parts: {
      type: "object",
      description: "Each part, and where it sits before the first step.",
      propertyNames: { pattern: NAME },
      minProperties: 1,
      maxProperties: 400,
      additionalProperties: { $ref: "#/$defs/change" },
    },
    steps: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      items: {
        type: "object",
        required: ["id", "station", "pose"],
        properties: {
          id: { type: "string", pattern: NAME },
          station: { type: "string", pattern: NAME },
          pose: { $ref: "#/$defs/poses" },
          delays: { $ref: "#/$defs/delays" },
        },
        additionalProperties: false,
      },
    },
    sends: {
      type: "object",
      description: "The ways out at the end, such as mail, each as frames.",
      propertyNames: { pattern: NAME },
      maxProperties: 6,
      additionalProperties: {
        type: "array",
        minItems: 1,
        maxItems: 12,
        items: {
          type: "object",
          required: ["pose"],
          properties: { pose: { $ref: "#/$defs/poses" }, duration: MS },
          additionalProperties: false,
        },
      },
    },
    opening: { $ref: "#/$defs/poses" },
    failure: {
      type: "object",
      description: "A run where one step goes wrong, is caught, and recovers.",
      required: ["at", "beats"],
      properties: {
        at: { type: "string", pattern: NAME },
        beats: {
          type: "array",
          minItems: 1,
          maxItems: 12,
          items: {
            type: "object",
            required: ["caption", "pose"],
            properties: {
              caption: { type: "string", minLength: 1, maxLength: 120 },
              pose: { $ref: "#/$defs/poses" },
              delays: { $ref: "#/$defs/delays" },
              code: {
                type: "string",
                description: "A mark in the code view to light at this beat.",
                pattern: "^[a-z][a-z0-9 :-]{0,59}$",
              },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
  $defs: { change, poses, delays },
} as const;

/** A small scene that passes, to start from. Sample data only. */
export const EXAMPLE_SCENE = {
  stations: [
    { id: "inbox", label: "The inbox" },
    { id: "agent", label: "The agent" },
    { id: "review", label: "A person checks" },
  ],
  parts: {
    job: {},
    robot: {},
    draft: { o: 0 },
    flag: { o: 0 },
  },
  steps: [
    { id: "arrive", station: "inbox", pose: { job: { dx: 0 } } },
    {
      id: "draft",
      station: "agent",
      pose: { job: { dx: 300 }, draft: { o: 1 } },
      delays: { draft: 300 },
    },
    {
      id: "review",
      station: "review",
      pose: { job: { dx: 600 }, flag: { o: 1 } },
    },
  ],
  sends: {},
  failure: {
    at: "draft",
    beats: [
      { caption: "The model gives no answer.", pose: { flag: { o: 1 } } },
      {
        caption: "It is tried again, and the draft comes back.",
        pose: { flag: { o: 0 } },
      },
    ],
  },
};

export type Checked =
  { ok: true } | { ok: false; problems: string[]; refused?: boolean };

// The schema's own shape, as the checker reads it.
interface Rule {
  $ref?: string;
  type?: string;
  required?: readonly string[];
  properties?: Readonly<Record<string, Rule>>;
  additionalProperties?: Rule | false;
  propertyNames?: { pattern: string };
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

function resolve(rule: Rule): Rule {
  if (rule.$ref === undefined) return rule;
  const name = rule.$ref.replace(
    "#/$defs/",
    "",
  ) as keyof typeof SCENE_SCHEMA.$defs;
  const found: Rule = SCENE_SCHEMA.$defs[name];
  return found;
}

/** Every way a value breaks a rule of the schema, by where it is. */
function against(value: unknown, given: Rule, path: string, out: string[]) {
  const rule = resolve(given);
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
    if (rule.propertyNames !== undefined) {
      const pattern = new RegExp(rule.propertyNames.pattern);
      if (names.some((name) => !pattern.test(name))) {
        out.push(
          `${at}: has a name that is not lower case letters, digits, and dashes`,
        );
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
  if (rule.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      out.push(`${at}: must be a number`);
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
function words(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const one of value) words(one, out);
  else if (isRecord(value)) {
    for (const [name, inner] of Object.entries(value)) {
      out.push(name);
      words(inner, out);
    }
  }
  return out;
}

const REFUSED =
  "This scene holds words that look like a key, a patient's details, or an address. Nothing in it is said back. Use sample data only. Keys and patient details stay on your own machine, not into this chat.";

/** Names that must point at a station, a step, or a part. */
function crossCheck(scene: Record<string, unknown>, out: string[]) {
  const list = (value: unknown): unknown[] =>
    Array.isArray(value) ? (value as unknown[]) : [];
  const ids = (value: unknown) =>
    new Set(
      list(value)
        .map((one: unknown) => (isRecord(one) ? one.id : undefined))
        .filter((one): one is string => typeof one === "string"),
    );
  const stations = ids(scene.stations);
  const steps = ids(scene.steps);
  const parts = new Set(isRecord(scene.parts) ? Object.keys(scene.parts) : []);
  const named = (value: unknown, path: string) => {
    if (!isRecord(value)) return;
    for (const name of Object.keys(value)) {
      if (!parts.has(name)) {
        out.push(`${path}/${name}: names a part that is not in parts`);
      }
    }
  };
  for (const [index, step] of list(scene.steps).entries()) {
    if (!isRecord(step)) continue;
    const path = `/steps/${String(index)}`;
    if (typeof step.station === "string" && !stations.has(step.station)) {
      out.push(`${path}/station: names a station that is not in stations`);
    }
    named(step.pose, `${path}/pose`);
    named(step.delays, `${path}/delays`);
  }
  named(scene.opening, "/opening");
  if (isRecord(scene.sends)) {
    for (const [way, frames] of Object.entries(scene.sends)) {
      for (const [index, frame] of list(frames).entries()) {
        if (isRecord(frame)) {
          named(frame.pose, `/sends/${way}/${String(index)}/pose`);
        }
      }
    }
  }
  if (isRecord(scene.failure)) {
    const { at, beats } = scene.failure;
    if (typeof at === "string" && !steps.has(at)) {
      out.push("/failure/at: names a step that is not in steps");
    }
    for (const [index, beat] of list(beats).entries()) {
      if (!isRecord(beat)) continue;
      named(beat.pose, `/failure/beats/${String(index)}/pose`);
      named(beat.delays, `/failure/beats/${String(index)}/delays`);
    }
  }
}

/** A scene checked: fine, or every problem with it, by where it is. */
export function checkScene(
  scene: unknown,
  options: { forLink?: boolean } = {},
): Checked {
  if (!isRecord(scene)) {
    return { ok: false, problems: ["(root): must be an object"] };
  }
  if (
    words(scene).some((one) => REFUSED_WORDS.some((rule) => rule.test(one)))
  ) {
    return { ok: false, refused: true, problems: [REFUSED] };
  }
  const problems: string[] = [];
  const root: Rule = SCENE_SCHEMA;
  against(scene, root, "", problems);
  crossCheck(scene, problems);
  if (options.forLink === true) {
    const bytes = new TextEncoder().encode(JSON.stringify(scene)).length;
    if (bytes > MAX_SCENE_BYTES) {
      problems.push(
        `(root): is larger than ${String(MAX_SCENE_BYTES)} bytes, too large for a link`,
      );
    }
  }
  return problems.length === 0 ? { ok: true } : { ok: false, problems };
}

/** A scene as text that fits after the # of a link: base64url of its JSON. */
export function encodeScene(scene: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(scene));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** A scene read back from a link, or null if it is not one. */
export function decodeScene(carried: string): Record<string, unknown> | null {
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

/** The player's link for a scene. Check the scene first. */
export const playerLink = (scene: unknown): string =>
  `${PLAYER_URL}#scene=${encodeScene(scene)}`;
