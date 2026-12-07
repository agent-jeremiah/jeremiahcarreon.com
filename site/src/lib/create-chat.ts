// The chat on /create, as data: the lines the chat Worker streams, the
// request the page sends, and the talk the page keeps. The contract is
// slice 1's, from direction/14, and slice 1b's for the failure plan. The
// page keeps the talk, the last script, and the last answers in memory
// only. The Worker stores nothing.

import { KEY_REFUSAL, looksLikeKey } from "./key-shapes";

/** What the page shows when a turn fails, and the Worker's own words for it. */
export const ERROR_TEXT =
  "Something went wrong on our side. Try again in a minute.";

/** The most a visitor's message may hold. The Worker stops a longer one. */
export const MESSAGE_LIMIT = 2000;

export type Mode = "recorded" | "live";

/** One answer to a question of the failure plan, as the server gives it. */
export interface Answer {
  id: string;
  label: string;
  recommended?: boolean;
  reason?: string;
}

/** A question of the failure plan. "Something else" is the page's own. */
export interface Question {
  id: string;
  step?: string;
  /** A call is the visitor's. A safeguard is built in (direction/21). */
  kind?: "call" | "safeguard";
  text: string;
  answers: Answer[];
}

/** One question's answer, as the plan so far keeps it. */
export interface Answered {
  choice: string;
  by: "visitor" | "recommended";
  note?: string;
}

/** The plan so far, by question id. */
export type Answers = Record<string, Answered>;

/** What a tap sends: one answer, or the recommended one for the rest. */
export type Tap = { question: string; choice: string } | { rest: true };

/** The visitor's line in the talk for "Use the recommended answer for the rest". */
export const REST_LINE = "Use the recommended answer for the rest.";

/** A row of the sheet "Your failure plan": a trouble, and its answer if any. */
export interface PlanRow {
  id: string;
  trouble: string;
  question: Question;
  chosen?: {
    choice: string;
    label: string;
    by: "visitor" | "recommended" | "built-in";
  };
}

/** The sheet's rows, grouped by where each trouble happens. */
export interface PlanGroup {
  heading: string;
  rows: PlanRow[];
}

/** The sheet in two parts: the visitor's calls, and the built-in ones. */
export interface PlanSheet {
  calls: PlanRow[];
  builtIn: PlanGroup[];
}

/** One line of the stream, as the contract names it. */
export type ChatEvent =
  | { type: "start"; mode: Mode }
  | { type: "text"; text: string }
  | { type: "tool"; phase: "start"; call: string; tool: string }
  | {
      type: "tool";
      phase: "end";
      call: string;
      tool: string;
      ok: boolean;
      note: string;
    }
  | {
      type: "script";
      script: Record<string, unknown>;
      link: string;
      /** A change's caption, in the visitor's words. */
      caption?: string;
    }
  | { type: "suggest"; replies: string[] }
  | { type: "question"; question: Question; answered: number; total: number }
  | {
      type: "plan";
      answered: number;
      total: number;
      complete: boolean;
      /** Everything found, and how many are built in (direction/21). */
      found?: number;
      builtIn?: number;
      sheet?: PlanSheet;
    }
  | { type: "answers"; answers: Answers }
  | { type: "done" }
  | { type: "stop"; reason: string; text: string }
  | { type: "error"; text: string };

/** One message of the talk. Only plain text. */
export interface TalkEntry {
  role: "visitor" | "chat";
  text: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** An answer, with only the fields the contract names. */
function readAnswer(value: unknown): Answer | undefined {
  if (!isRecord(value) || !isText(value.id) || !isText(value.label)) {
    return undefined;
  }
  const { recommended, reason } = value;
  if (recommended !== undefined && typeof recommended !== "boolean") {
    return undefined;
  }
  if (reason !== undefined && !isText(reason)) return undefined;
  return {
    id: value.id,
    label: value.label,
    ...(recommended === undefined ? {} : { recommended }),
    ...(reason === undefined ? {} : { reason }),
  };
}

/** A question, with only the fields the contract names. */
function readQuestion(value: unknown): Question | undefined {
  if (!isRecord(value) || !isText(value.id) || !isText(value.text)) {
    return undefined;
  }
  const { step, answers, kind } = value;
  if (step !== undefined && !isText(step)) return undefined;
  if (kind !== undefined && kind !== "call" && kind !== "safeguard") {
    return undefined;
  }
  if (!Array.isArray(answers) || answers.length === 0) return undefined;
  const read = answers.map(readAnswer);
  if (read.some((one) => one === undefined)) return undefined;
  return {
    id: value.id,
    ...(step === undefined ? {} : { step }),
    ...(kind === undefined ? {} : { kind }),
    text: value.text,
    answers: read.filter((one) => one !== undefined),
  };
}

/** The plan so far, each answer with only the fields the contract names. */
function readAnswers(value: unknown): Answers | undefined {
  if (!isRecord(value)) return undefined;
  const answers: Answers = {};
  for (const [id, one] of Object.entries(value)) {
    if (!isRecord(one) || !isText(one.choice)) return undefined;
    const { by, note } = one;
    if (by !== "visitor" && by !== "recommended") return undefined;
    if (note !== undefined && !isText(note)) return undefined;
    answers[id] = {
      choice: one.choice,
      by,
      ...(note === undefined ? {} : { note }),
    };
  }
  return answers;
}

/** A row of the sheet, with only the fields the contract names. */
function readRow(value: unknown): PlanRow | undefined {
  if (!isRecord(value) || !isText(value.id) || !isText(value.trouble)) {
    return undefined;
  }
  const question = readQuestion(value.question);
  if (question === undefined) return undefined;
  const row: PlanRow = { id: value.id, trouble: value.trouble, question };
  const { chosen } = value;
  if (chosen === undefined) return row;
  if (
    !isRecord(chosen) ||
    !isText(chosen.choice) ||
    !isText(chosen.label) ||
    (chosen.by !== "visitor" &&
      chosen.by !== "recommended" &&
      chosen.by !== "built-in")
  ) {
    return undefined;
  }
  row.chosen = { choice: chosen.choice, label: chosen.label, by: chosen.by };
  return row;
}

/** The sheet, or nothing if any part of it is not one. */
function readSheet(value: unknown): PlanSheet | undefined {
  if (!isRecord(value) || !Array.isArray(value.calls)) return undefined;
  const calls = value.calls.map(readRow);
  const builtIn = readGroups(value.builtIn);
  if (calls.some((row) => row === undefined) || builtIn === undefined) {
    return undefined;
  }
  return { calls: calls as PlanRow[], builtIn };
}

/** The sheet's groups, or nothing if any part of them is not one. */
function readGroups(value: unknown): PlanGroup[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const groups: PlanGroup[] = [];
  for (const one of value) {
    if (!isRecord(one) || !isText(one.heading) || !Array.isArray(one.rows)) {
      return undefined;
    }
    const rows = one.rows.map(readRow);
    if (rows.some((row) => row === undefined)) return undefined;
    groups.push({ heading: one.heading, rows: rows as PlanRow[] });
  }
  return groups;
}

/** A line of the stream, read. Nothing for a line the contract doesn't name. */
export function parseEvent(line: string): ChatEvent | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  const { type } = value;
  if (type === "start") {
    const { mode } = value;
    return mode === "recorded" || mode === "live" ? { type, mode } : undefined;
  }
  if (type === "text") {
    return isText(value.text) ? { type, text: value.text } : undefined;
  }
  if (type === "tool") {
    const { phase, call, tool } = value;
    if (!isText(call) || !isText(tool)) return undefined;
    if (phase === "start") return { type, phase, call, tool };
    if (
      phase === "end" &&
      typeof value.ok === "boolean" &&
      isText(value.note)
    ) {
      return { type, phase, call, tool, ok: value.ok, note: value.note };
    }
    return undefined;
  }
  if (type === "script") {
    if (!isRecord(value.script) || !isText(value.link)) return undefined;
    const { caption } = value;
    return {
      type,
      script: value.script,
      link: value.link,
      ...(isText(caption) ? { caption } : {}),
    };
  }
  if (type === "suggest") {
    const { replies } = value;
    return Array.isArray(replies) && replies.every(isText)
      ? { type, replies }
      : undefined;
  }
  if (type === "question") {
    const question = readQuestion(value.question);
    const { answered, total } = value;
    return question !== undefined &&
      isCount(answered) &&
      isCount(total) &&
      answered <= total
      ? { type, question, answered, total }
      : undefined;
  }
  if (type === "plan") {
    const { answered, total, complete } = value;
    if (
      !isCount(answered) ||
      !isCount(total) ||
      answered > total ||
      typeof complete !== "boolean"
    ) {
      return undefined;
    }
    const sheet = readSheet(value.sheet);
    const { found, builtIn } = value;
    return {
      type,
      answered,
      total,
      complete,
      ...(isCount(found) ? { found } : {}),
      ...(isCount(builtIn) ? { builtIn } : {}),
      ...(sheet === undefined ? {} : { sheet }),
    };
  }
  if (type === "answers") {
    const answers = readAnswers(value.answers);
    return answers === undefined ? undefined : { type, answers };
  }
  if (type === "done") return { type };
  if (type === "stop") {
    return isText(value.reason) && isText(value.text)
      ? { type, reason: value.reason, text: value.text }
      : undefined;
  }
  if (type === "error") {
    return isText(value.text) ? { type, text: value.text } : undefined;
  }
  return undefined;
}

export type Prepared =
  | { send: false; say: string }
  | { send: true; talk: TalkEntry[]; body: string };

/**
 * A message, checked before it is sent. Text shaped like a key is held
 * back, and the page says why. Otherwise the message goes last in a new
 * copy of the talk, and the body carries it with the last script, the
 * last answers, and the tap, if it was one. A body with no answers yet
 * leaves them out: the slice 1 Worker takes only talk and script, and the
 * slice 1b Worker reads none as null.
 */
export function prepareSend(
  message: string,
  talk: readonly TalkEntry[],
  script: Record<string, unknown> | null,
  answers: Answers | null = null,
  tap?: Tap,
  /** The question whose taps are on show, when the visitor types instead. */
  question?: string,
): Prepared {
  const text = message.trim();
  if (text === "") return { send: false, say: "" };
  if (looksLikeKey(text)) return { send: false, say: KEY_REFUSAL };
  const next: TalkEntry[] = [...talk, { role: "visitor", text }];
  return {
    send: true,
    talk: next,
    body: JSON.stringify({
      talk: next,
      script,
      ...(answers === null ? {} : { answers }),
      ...(tap === undefined ? {} : { tap }),
      ...(tap === undefined && question !== undefined ? { question } : {}),
    }),
  };
}

/** One row of "Your rules": when, then, and the trouble Play runs. */
export interface RuleRow {
  id: string;
  when: string;
  then: string;
  trouble: string;
}

/** The script's rules, as rows for "Your rules" (slice 3a-2). */
export function rulesOf(script: Record<string, unknown>): RuleRow[] {
  const rules = Array.isArray(script.rules) ? (script.rules as unknown[]) : [];
  return rules.flatMap((one) => {
    if (typeof one !== "object" || one === null) return [];
    const { id, when, then } = one as Record<string, unknown>;
    return typeof id === "string" &&
      typeof when === "string" &&
      typeof then === "string"
      ? [
          {
            id,
            // Direction/32: a row starts with a capital.
            when: `${when.charAt(0).toUpperCase()}${when.slice(1)}`,
            then,
            trouble: `rule-${id}`,
          },
        ]
      : [];
  });
}

/** What Change puts in the box, for the visitor to type the change. */
export const ruleChangeLine = (when: string): string =>
  `About the rule: ${when.charAt(0).toLowerCase()}${when.slice(1)}. `;

/** What Change says on recorded replies, as a typed answer does there. */
export const RULE_CHANGE_RECORDED = "This preview can't read a typed answer.";

/**
 * What the line by the box says while a visitor waits (direction/28). The
 * chat's words come at the end of a turn, so without it a long turn is a
 * silent wait.
 */
export const WAITING = {
  sent: "Drawing.",
  checking: "Checking the drawing.",
  planning: "Planning for what can go wrong.",
  writing: "Writing back.",
  // Direction/32: say what is happening on a long turn.
  fixing: "Fixing the drawing.",
  long: "Still working on it.",
} as const;

/** After this long with no news, the line says it is still working. */
export const LONG_WAIT_MS = 10_000;

const DRAWING_TOOLS = ["check_scene", "change_scene"];

/**
 * The waiting line after a line of the stream: new words, "" to clear it,
 * or undefined to leave it as it is.
 */
export function waitLine(
  event: ChatEvent,
  /** How many drawing checks this turn has already made. */
  checked = 0,
): string | undefined {
  switch (event.type) {
    case "tool":
      if (event.phase === "end") return WAITING.writing;
      if (!DRAWING_TOOLS.includes(event.tool)) return WAITING.planning;
      return checked > 0 ? WAITING.fixing : WAITING.checking;
    case "text":
    case "done":
    case "error":
      return "";
    default:
      return undefined;
  }
}

/** The progress line: "Failure plan: 4 of 11". */
export const planLine = (answered: number, total: number): string =>
  `Your calls: ${String(answered)} of ${String(total)}`;

/** The visitor's line in the talk for a tap: the answer's label, or the rest's. */
export function tapLine(question: Question, tap: Tap): string {
  if ("rest" in tap) return REST_LINE;
  return question.answers.find((one) => one.id === tap.choice)?.label ?? "";
}

/**
 * The suggested replies worth offering. A reply a tap already holds is
 * left out: sent as text, it would carry no tap, and the answer would not
 * be applied.
 */
export function offerable(
  replies: readonly string[],
  question: Question | undefined,
): string[] {
  if (question === undefined) return [...replies];
  const held = new Set([
    ...question.answers.map((one) => one.label),
    REST_LINE,
  ]);
  return replies.filter((reply) => !held.has(reply));
}

/**
 * The talk once a turn has ended. The chat's words join it. A turn that
 * ended before the chat said anything drops the visitor's message, so it
 * can be sent again.
 */
export function settleTalk(
  talk: readonly TalkEntry[],
  reply: string,
  ended: "done" | "stop" | "error",
): TalkEntry[] {
  const text = reply.trim();
  if (text !== "") return [...talk, { role: "chat", text }];
  if (ended === "done") return [...talk];
  return talk.at(-1)?.role === "visitor" ? talk.slice(0, -1) : [...talk];
}
