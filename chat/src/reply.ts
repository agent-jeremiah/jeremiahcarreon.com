// The one shape the model speaks to the visitor through (direction/25 and
// 26): the reply tool, with say, ask, and taps. Code builds what the
// visitor reads from it. Words the model writes anywhere else, between
// tool calls or after them, are never shown. So working notes said aloud,
// and the model fighting its tools, never reach the visitor.
//
// Code also asks "Is that close?" at the end of part one, and does the sum
// of the time a chore takes by hand. The model never does either.

import type { ModelTool } from "./drivers/driver.ts";

/** The rule in the chat's prompt that points at the shape. */
export const SPEAK_ONLY =
  "Speak to the visitor only by calling reply, once, when your turn is done. Words outside it are never shown.";

/**
 * What code asks the first time the model says the picture is ready, once
 * in a talk, so it can't be skipped (slice 3a). The ifs in a chore are its
 * rules. A script that holds one is asked for any other.
 */
export function rulesAsk(thing: string | undefined, hasRules: boolean): string {
  return hasRules
    ? "Is anything else handled differently?"
    : `Is every ${thing ?? "request"} handled the same way, or are some handled differently?`;
}
/** The rules question's two plain taps (direction/29). */
export const RULES_TAPS = ["All the same", "Some are different"] as const;
/** Words every form of the rules question ends with, to know it was asked. */
export const RULES_ASKED = "handled differently?";

/** What code asks once part one is done. The model never asks it. */
export const READY_ASK = "Is that close to how it works today?";
/** The tap that answers it. */
export const READY_TAP = "Yes, that's right.";
/** What the model is told when it stops without speaking through the shape. */
export const SPEAK_THROUGH =
  "The visitor saw nothing. Speak to them now by calling reply.";

/** What a turn shows if the model never spoke through the shape. */
export const NO_REPLY = "I lost my words there. Could you say that again?";

export const REPLY_TOOL: ModelTool = {
  name: "reply",
  description:
    "The only way to speak to the visitor. Call it once, last, when your turn is done. say: what you tell the visitor, in a sentence or two, with no question in it. ask: your one question, one sentence. taps: up to three short answers the visitor may tap instead of typing. ready: true once the picture shows the normal run, and then leave ask out, since the page asks whether the picture is right. minutes and perWeek: once the visitor says how long one takes by hand and how many a week, those two numbers, and no sum of your own anywhere.",
  input_schema: {
    type: "object",
    properties: {
      say: { type: "string" },
      ask: { type: "string" },
      taps: { type: "array", items: { type: "string" }, maxItems: 3 },
      ready: { type: "boolean" },
      minutes: { type: "number" },
      perWeek: { type: "number" },
      turnDown: {
        type: "boolean",
        description:
          "True when the visitor's message is not about a chore at work. The visitor then sees no drawing from this turn. Say no kindly in say, and ask about a chore.",
      },
    },
    required: ["say"],
    additionalProperties: false,
  },
};

export interface Shape {
  say: string;
  ask?: string;
  taps?: string[];
  ready?: boolean;
  minutes?: number;
  perWeek?: number;
  /** Not about a chore: no drawing from this turn, never ready, no sum. */
  turnDown?: boolean;
}

const sentences = (words: string) =>
  (words.match(/[^.!?]+[.!?]*/g) ?? [])
    .map((one) => one.trim())
    .filter((one) => one !== "");

const questions = (words: string) =>
  sentences(words).filter((one) => one.endsWith("?"));

/**
 * A second question joined to the first by "and", in one sentence: "Does
 * that match, and what starts it?" Group 1 is the second question.
 */
const JOINED =
  /,\s*and\s+((?:what|who|whom|whose|how|when|where|which|why|does|do|did|is|are|was|were|can|could|would|will|should)\b.*\?)$/i;

/** The second of two joined questions, made to stand alone. */
const secondOf = (question: string): string | undefined => {
  const second = JOINED.exec(question)?.[1];
  return second === undefined
    ? undefined
    : `${second.charAt(0).toUpperCase()}${second.slice(1)}`;
};

/** A sentence that states hours, a sum the model must leave to code. */
const SUM = /\b\d[\d,.]*\s*(hours?|hrs?)\b/i;

/**
 * A sentence about how the page or the site works, such as "The page works
 * out the total" (direction/28). The stage, where the picture is, is fine.
 */
const PAGE = /\bthe (page|site)\b/i;

/**
 * A promise that something comes up later, as in "Your booked-date case
 * comes up in the next part." It never did. The chat never promises what
 * code does not know will happen (direction/28).
 */
export const LATER = /\blater\b|\bnext part\b|\bpart two\b/i;

/**
 * A claim of a drawing made this turn: "I drew", "I've added", "Here is a
 * first sketch". "The picture already shows that" and "I changed nothing"
 * are not claims (direction/30).
 */
const CLAIM =
  /\bI(?:'ve| have)? (?:drew|drawn|draw|sketched|added|put|changed|updated|moved)\b(?! nothing)|\bhere is (?:a|the|your) (?:first )?(?:sketch|picture|drawing|guess)\b/i;

/** Whether words claim a drawing was made. */
export const claimsDrawing = (say: string): boolean => CLAIM.test(say);

/** Why a reply that claims a drawing is sent back. */
export const CLAIMED_DRAWING =
  "Nothing was drawn this turn: every check failed. Don't say you drew it. Say it isn't drawn yet, and ask your question.";

/** What code says when the model claims a drawing twice that never landed. */
export const NOT_DRAWN_YET = "I could not draw that yet.";

/** Sentences a repair drops: about the page, or promising later. */
const dropped = (one: string) => PAGE.test(one) || LATER.test(one);

const count = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;

/** The shape from the tool's input, with only the named fields. */
export function shapeOf(input: unknown): Shape {
  const value =
    typeof input === "object" && input !== null
      ? (input as Record<string, unknown>)
      : {};
  const taps = Array.isArray(value.taps)
    ? value.taps
        .filter((one): one is string => typeof one === "string")
        .map((one) => one.trim())
        .filter((one) => one !== "")
        .slice(0, 3)
    : [];
  const minutes = count(value.minutes);
  const perWeek = count(value.perWeek);
  const shape: Shape = {
    say: typeof value.say === "string" ? value.say.trim() : "",
    ...(typeof value.ask === "string" && value.ask.trim() !== ""
      ? { ask: value.ask.trim() }
      : {}),
    ...(taps.length === 0 ? {} : { taps }),
    ...(value.ready === true ? { ready: true } : {}),
    ...(minutes === undefined || perWeek === undefined
      ? {}
      : { minutes, perWeek }),
  };
  return value.turnDown === true ? turnedDown(shape) : shape;
}

/** A turn-down: never ready, and no sum. */
function turnedDown(shape: Shape): Shape {
  const kept: Shape = { ...shape, turnDown: true };
  delete kept.ready;
  delete kept.minutes;
  delete kept.perWeek;
  return kept;
}

/** What is wrong with a shape, in words the model is sent back. None if it is good. */
export function problemsOf(shape: Shape): string[] {
  const problems: string[] = [];
  if (wordsOf(shape) === "") {
    problems.push(
      "The reply has nothing to say. Say something to the visitor.",
    );
  }
  if (questions(shape.say).length > 0) {
    problems.push("say holds a question. Put your one question in ask.");
  }
  if (shape.ask !== undefined) {
    if ((shape.ask.match(/\?/g) ?? []).length > 1) {
      problems.push("ask holds more than one question. Ask one question.");
    } else if (sentences(shape.ask).length > 1) {
      problems.push("ask is more than one sentence. Ask one question.");
    } else if (secondOf(shape.ask) !== undefined) {
      problems.push("ask joins two questions with and. Ask one question.");
    }
  }
  if (SUM.test(shape.say)) {
    problems.push(
      "say holds a sum of hours. Leave the sum out, and pass minutes and perWeek.",
    );
  }
  if (PAGE.test(`${shape.say} ${shape.ask ?? ""}`)) {
    problems.push(
      "The reply talks about how the page works. Talk only about the visitor's chore and the picture.",
    );
  }
  if (LATER.test(`${shape.say} ${shape.ask ?? ""}`)) {
    problems.push(
      "The reply says something comes up later. Never promise that. Ask about it now, or leave it out.",
    );
  }
  return problems;
}

/** A shape that broke the rules twice: the last question kept, and the rest dropped. */
export function repaired(shape: Shape): Shape {
  const last = questions(`${shape.say} ${shape.ask ?? ""}`)
    .filter((one) => !dropped(one))
    .at(-1);
  const kept = last === undefined ? undefined : (secondOf(last) ?? last);
  const say = sentences(shape.say)
    .filter((one) => !one.endsWith("?") && !SUM.test(one) && !dropped(one))
    .join(" ");
  const fixed: Shape = { ...shape, say };
  delete fixed.ask;
  return kept === undefined ? fixed : { ...fixed, ask: kept };
}

/** Minutes as words: "10 hours", "16 hours 40 minutes", "30 minutes". */
function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes - hours * 60);
  const parts = [
    ...(hours > 0
      ? [`${String(hours)} ${hours === 1 ? "hour" : "hours"}`]
      : []),
    ...(rest > 0 || hours === 0
      ? [`${String(rest)} ${rest === 1 ? "minute" : "minutes"}`]
      : []),
  ];
  return parts.join(" ");
}

/** The time a chore takes by hand each week, as code says it. */
export function timeLine(minutes: number, perWeek: number): string {
  return `By your numbers, ${String(minutes)} minutes, ${String(perWeek)} ${perWeek === 1 ? "time" : "times"} a week, is ${duration(minutes * perWeek)} a week by hand.`;
}

/** Whether the chat already said this line earlier in the talk. */
export const saidBefore = (
  talk: readonly { role: string; text: string }[],
  line: string,
): boolean =>
  talk.some((one) => one.role === "chat" && one.text.includes(line));

/** A ready shape with the rules question in place of "Is that close?". */
export function rulesFirst(
  shape: Shape,
  script: Record<string, unknown> | null,
): Shape {
  const thing = typeof script?.thing === "string" ? script.thing : undefined;
  const hasRules = Array.isArray(script?.rules) && script.rules.length > 0;
  const asked: Shape = {
    ...shape,
    ask: rulesAsk(thing, hasRules),
    taps: [...RULES_TAPS],
  };
  delete asked.ready;
  return asked;
}

/** A shape with its numbers taken out, so code doesn't say the sum again. */
export function withoutTime(shape: Shape): Shape {
  const kept = { ...shape };
  delete kept.minutes;
  delete kept.perWeek;
  return kept;
}

/** What the visitor reads: say, then the sum if there is one, then the one question. */
export function wordsOf(given: Shape): string {
  const shape = given.turnDown === true ? turnedDown(given) : given;
  const told = [
    shape.say,
    ...(shape.minutes === undefined || shape.perWeek === undefined
      ? []
      : [timeLine(shape.minutes, shape.perWeek)]),
  ]
    .filter((one) => one !== "")
    .join(" ");
  const ask = shape.ready === true ? READY_ASK : shape.ask;
  return [told, ask ?? ""].filter((one) => one !== "").join("\n\n");
}

/** The taps to offer with a shape: the Yes tap once it is ready. */
export const tapsOf = (shape: Shape): string[] =>
  shape.ready === true && shape.turnDown !== true
    ? [READY_TAP]
    : (shape.taps ?? []);
