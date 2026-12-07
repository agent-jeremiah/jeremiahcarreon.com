// One turn of a talk: the agent loop. It builds what the model sees, hands
// it only the configured tools, runs each tool call through the MCP client,
// and says what happens as lines of the stream. The caller has already
// held the caps that come before a turn. This file holds the ones inside
// it: the tool calls in a turn, and the day's dollars after each reply.
//
// The model writes a whole script once, with check_scene. After that it
// sends only changes, with change_scene, and the Worker fills in the
// script it carries (direction/17, rule 1). The page carries the script
// between turns, so the Worker stores nothing.
//
// Part two, the failure plan, works the same way. The server keeps no
// state, so the Worker carries the plan's answers beside the script, and
// fills both into each catalog tool. A tap on the page is applied here,
// by the Worker, before the model is called. The model only asks the next
// question, and it reads each catalog tool's first part, which is short.

import { decodeScript } from "../../mcp/src/generated/scene.js";
import type { ChatConfig } from "./config.ts";
import { costOf } from "./cost.ts";
import type { Counter } from "./counter.ts";
import type {
  Block,
  Driver,
  ModelCall,
  ModelMessage,
  ModelTool,
  SystemBlock,
} from "./drivers/driver.ts";
import type { McpClient, McpTool } from "./mcp-client.ts";
import { CHAT_RULES } from "./prompt.ts";
import { formatIn } from "./prompt-form.ts";
import type { chatEvents, StopReason } from "./record.ts";
import {
  NO_REPLY,
  READY_ASK,
  problemsOf,
  repaired,
  rulesFirst,
  claimsDrawing,
  CLAIMED_DRAWING,
  NOT_DRAWN_YET,
  RULES_ASKED,
  REPLY_TOOL,
  saidBefore,
  shapeOf,
  SPEAK_THROUGH,
  tapsOf,
  timeLine,
  withoutTime,
  wordsOf,
} from "./reply.ts";

import {
  GOT_IT,
  planDone,
  planOpening,
  TAP_NOT_TAKEN,
  TYPED_ANSWER,
  TYPED_IN_RECORDED,
} from "./part-two.ts";

export type Script = Record<string, unknown>;

/** One entry of a talk, as the page sends it. */
export interface Entry {
  role: "visitor" | "chat";
  text: string;
}

/** One answer of the failure plan, as the server gives it. */
export interface Answer {
  choice: string;
  by: "visitor" | "recommended";
  /** The visitor's own words, when they typed. */
  note?: string;
}

/** The failure plan so far, by question id. */
export type Answers = Record<string, Answer>;

/** A tap on the page: one answer, or the recommended one for the rest. */
export type Tap = { question: string; choice: string } | { rest: true };

/** A turn's request, checked. */
export interface Turn {
  talk: Entry[];
  script: Script | null;
  answers: Answers | null;
  tap: Tap | null;
  /** The question on show, when the visitor types while its taps are up. */
  question?: string | null;
}

/** One line of the stream. */
export type Line =
  | { type: "start"; mode: "recorded" | "live" }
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
      script: Script;
      link: string;
      /** A change's caption, in the visitor's words, as the model sent it. */
      caption?: string;
    }
  | {
      type: "question";
      question: Record<string, unknown>;
      answered: number;
      total: number;
    }
  | {
      type: "plan";
      answered: number;
      total: number;
      complete: boolean;
      /** Everything found, and how many are built in (direction/21). */
      found?: number;
      builtIn?: number;
      /** The whole plan, for the page's sheet: the calls, and the built-in ones. */
      sheet?: Record<string, unknown>;
    }
  | { type: "answers"; answers: Answers }
  | { type: "suggest"; replies: string[] }
  /** The time a chore takes by hand, as the visitor said it, summed by code. */
  | { type: "time"; minutes: number; perWeek: number; minutesAWeek: number }
  | { type: "done" }
  | { type: "stop"; reason: StopReason; text: string }
  | { type: "error"; text: string };

/** The words before the script, in the newest visitor message. */
export const DRAWN_NOW = "The workflow as it is drawn now:";

/** What the model is told when the turn's tool calls are spent. */
export const TOOLS_SPENT =
  "This turn's tool calls are spent. Answer the visitor in words now, and ask your one question.";

/** What the model is told when it starts part two too soon (slice 3a). */
export const NOT_YET =
  "Not yet. The visitor hasn't been asked if the picture is right. Call reply with ready set to true, and the visitor is asked.";

/** What the model is told when it changes a drawing that isn't there. */
export const NOTHING_DRAWN =
  "There is no drawing yet. Call check_scene with a whole script first.";

/** What the model is told when the server does not answer. */
export const SERVER_SILENT =
  "The server did not answer. Tell the visitor the drawing could not be checked this time.";

/** The catalog's tools, whose second part is the plan as JSON. */
const PLAN_TOOLS = ["next_question", "answer_question", "answer_rest"];

/** The catalog's tools that apply an answer. */
const ANSWER_TOOLS = ["answer_question", "answer_rest"];

/** What the model is told after a script is drawn, in place of its link. */
const DRAWN = "The visitor sees it drawn now.";

/** The longest note on the tape. */
const NOTE_CHARS = 80;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What the model is handed, the same on every turn, byte for byte. */
export interface Prepared {
  system: SystemBlock[];
  tools: ModelTool[];
  /** For each tool handed over, the arguments the Worker fills. */
  filled: Map<string, readonly string[]>;
}

/** A tool as the model sees it: the filled arguments taken out of its schema. */
function forModel(tool: McpTool, filled: readonly string[]): ModelTool {
  const schema = structuredClone(tool.inputSchema);
  if (isRecord(schema.properties)) {
    schema.properties = Object.fromEntries(
      Object.entries(schema.properties).filter(
        ([name]) => !filled.includes(name),
      ),
    );
  }
  if (Array.isArray(schema.required)) {
    schema.required = (schema.required as unknown[]).filter(
      (name) => typeof name !== "string" || !filled.includes(name),
    );
  }
  return {
    name: tool.name,
    description: tool.description ?? tool.title ?? tool.name,
    input_schema: schema,
  };
}

const preparing = new WeakMap<
  McpClient,
  WeakMap<ChatConfig, Promise<Prepared>>
>();

async function prepare(
  client: McpClient,
  config: ChatConfig,
): Promise<Prepared> {
  const [listed, format] = await Promise.all([
    client.tools(),
    client.sceneFormat(),
  ]);
  // Experiment A: the model reads a job's kit with get_kit (direction/27).
  const names =
    config.prompt.kits === "shared"
      ? [...config.tools, "get_kit"]
      : config.tools;
  const handed = names.flatMap((name) => {
    const tool = listed.find((one) => one.name === name);
    return tool === undefined ? [] : [tool];
  });
  const filled = new Map(
    handed.map((tool) => [tool.name, config.filled[tool.name] ?? []] as const),
  );
  // The server's tools, then the one the model speaks through, last
  // (direction/25). It is the Worker's own, never the server's.
  const tools = [
    ...handed.map((tool) => forModel(tool, filled.get(tool.name) ?? [])),
    { ...REPLY_TOOL },
  ];
  const last = tools.at(-1);
  if (last !== undefined) last.cache_control = { type: "ephemeral" };
  return {
    system: [
      { type: "text", text: CHAT_RULES },
      {
        type: "text",
        text: formatIn(format, config.prompt).join("\n\n"),
        cache_control: { type: "ephemeral" },
      },
    ],
    tools,
    filled,
  };
}

/**
 * The system prompt and tools for a client and config, made once. Both are
 * kept, so every turn sends them byte for byte the same, and the cache
 * holds.
 */
export function prepared(
  client: McpClient,
  config: ChatConfig,
): Promise<Prepared> {
  const byConfig =
    preparing.get(client) ?? new WeakMap<ChatConfig, Promise<Prepared>>();
  preparing.set(client, byConfig);
  let made = byConfig.get(config);
  if (made === undefined) {
    const making = prepare(client, config);
    byConfig.set(config, making);
    making.catch(() => byConfig.delete(config));
    made = making;
  }
  return made;
}

/**
 * The talk as messages. Old tool calls are not replayed. A chat line before
 * the first visitor line is dropped, and two lines in a row from one side
 * are joined, since the API takes turns. The newest visitor message gets
 * the script, as a second text block.
 */
export function messagesFor(
  talk: readonly Entry[],
  script: Script | null,
  told: string | null = null,
): ModelMessage[] {
  const start = talk.findIndex((entry) => entry.role === "visitor");
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  for (const entry of start === -1 ? [] : talk.slice(start)) {
    const role = entry.role === "visitor" ? "user" : "assistant";
    const last = messages.at(-1);
    if (last?.role === role) last.content += `\n\n${entry.text}`;
    else messages.push({ role, content: entry.text });
  }
  const newest = messages.at(-1);
  if ((script === null && told === null) || newest === undefined) {
    return messages;
  }
  const content: Block[] = [{ type: "text", text: newest.content }];
  if (told !== null) content.push({ type: "text", text: told });
  if (script !== null) {
    content.push({
      type: "text",
      text: `${DRAWN_NOW}\n${JSON.stringify(script)}`,
    });
  }
  return [...messages.slice(0, -1), { role: newest.role, content }];
}

/** The tape's note: the server's first sentence, or a count of problems. */
export function noteFor(ok: boolean, parts: readonly string[]): string {
  const text = parts[0] ?? "";
  const problems = text
    .split("\n")
    .filter((line) => line.startsWith("- ")).length;
  if (!ok && problems > 0) {
    return problems === 1 ? "1 problem" : `${String(problems)} problems`;
  }
  const first = (text.split("\n")[0] ?? "").trim();
  const sentence = /^.*?[.!?](?=\s|$)/.exec(first)?.[0] ?? first;
  if (sentence === "") return ok ? "Done." : "The server said no.";
  return sentence.length <= NOTE_CHARS
    ? sentence
    : `${sentence.slice(0, NOTE_CHARS - 3)}...`;
}

/** A drawn script from a passing check or change, with the link that plays it. */
function drawnFrom(
  tool: string,
  parts: readonly string[],
): { script: Script; link: string } | null {
  const found = /https:\/\/\S+#scene=([A-Za-z0-9_-]+)/.exec(parts[0] ?? "");
  if (found === null) return null;
  const [link, carried] = found as unknown as [string, string];
  let script: unknown = null;
  if (tool === "change_scene" && parts[1] !== undefined) {
    try {
      script = JSON.parse(parts[1]);
    } catch {
      script = null;
    }
  } else if (tool === "check_scene") {
    script = decodeScript(carried);
  }
  return isRecord(script) ? { script, link } : null;
}

/** A catalog tool's second part: the failure plan, as the server gives it. */
interface PlanPart {
  complete: boolean;
  answered: number;
  total: number;
  question?: Record<string, unknown>;
  script?: Script;
  answers?: Answers;
  link?: string;
  /** Everything found, and how many are built in (direction/21). */
  found?: number;
  builtIn?: number;
  /** The whole plan, for the page's sheet "Your failure plan". */
  sheet?: Record<string, unknown>;
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** The plan from a catalog tool's answer, or null if it is not one. */
export function planFrom(parts: readonly string[]): PlanPart | null {
  let plan: unknown;
  try {
    plan = JSON.parse(parts[1] ?? "");
  } catch {
    return null;
  }
  if (
    !isRecord(plan) ||
    typeof plan.complete !== "boolean" ||
    !isCount(plan.answered) ||
    !isCount(plan.total)
  ) {
    return null;
  }
  const { question, script, answers, link, found, builtIn, sheet } = plan;
  return {
    complete: plan.complete,
    answered: plan.answered,
    total: plan.total,
    ...(isRecord(question) && typeof question.id === "string"
      ? { question }
      : {}),
    ...(isRecord(script) ? { script } : {}),
    ...(isRecord(answers) ? { answers: answers as Answers } : {}),
    ...(typeof link === "string" && /^https:\/\/\S+#scene=/.test(link)
      ? { link }
      : {}),
    ...(isCount(found) ? { found } : {}),
    ...(isCount(builtIn) ? { builtIn } : {}),
    ...(isRecord(sheet) ? { sheet } : {}),
  };
}

/** The tape's note for a catalog tool: counts only, never the visitor's words. */
function planNote(tool: string, plan: PlanPart): string {
  const of = `${String(plan.answered)} of ${String(plan.total)}`;
  if (ANSWER_TOOLS.includes(tool)) {
    return `Recorded. The failure plan is ${of}.`;
  }
  if (plan.complete) return "The failure plan is complete.";
  return `Question ${String(plan.answered + 1)} of ${String(plan.total)}.`;
}

export interface TurnDeps {
  client: McpClient;
  driver: Driver;
  counter: Counter;
  events: ReturnType<typeof chatEvents>;
  config: ChatConfig;
  /** The day the turn's spending counts toward, such as 2026-12-06. */
  day: string;
  /** True once the visitor has gone, so the turn stops spending. */
  gone: () => boolean;
}

/** The day's cap was met inside a turn. */
export class DaySpent extends Error {}

/** The counter failed inside a turn, so the turn can't go on capped. */
export class CounterDown extends Error {}

/**
 * One turn: a tap, if the visitor tapped, then the model and its tool
 * calls, until it answers in words.
 */
export async function runTurn(
  turn: Turn,
  deps: TurnDeps,
  emit: (line: Line) => void,
): Promise<void> {
  // Direction/29: a turn that starts with no drawing holds its drawing
  // until the reply is read. A reply that turns the chore down drops it,
  // so a visitor who asked for something else never sees a sketch. Later
  // turns draw as each change comes. A turn that fails shows what it drew.
  const hold = new Hold(turn.script === null, emit);
  try {
    await playTurn(turn, deps, emit, hold);
  } finally {
    hold.release(true);
  }
}

/** Drawings held back until the turn's reply is read, or shown at once. */
class Hold {
  #lines: Line[] | null;
  readonly #emit: (line: Line) => void;

  constructor(holding: boolean, emit: (line: Line) => void) {
    this.#lines = holding ? [] : null;
    this.#emit = emit;
  }

  /** A drawing: held, or shown now. */
  draw(line: Line): void {
    if (this.#lines === null) this.#emit(line);
    else this.#lines.push(line);
  }

  /** Shows what is held, or drops it. After this, drawings show at once. */
  release(keep: boolean): void {
    const lines = this.#lines ?? [];
    this.#lines = null;
    if (keep) for (const line of lines) this.#emit(line);
  }
}

async function playTurn(
  turn: Turn,
  deps: TurnDeps,
  emit: (line: Line) => void,
  hold: Hold,
): Promise<void> {
  const { client, driver, counter, events, config } = deps;
  const ready = await prepared(client, config);
  // What the Worker carries through the turn. Each tool's answer moves it on.
  const carried: { script: Script | null; answers: Answers } = {
    script: turn.script,
    answers: turn.answers ?? {},
  };
  // Changed inside serve, so kept in objects the loop reads fresh. The
  // open question is shown as taps, and the last one in a turn wins.
  const open: { asked: Extract<Line, { type: "question" }> | null } = {
    asked: null,
  };
  const spent = { calls: 0, told: false };
  // Whether a good drawing landed this turn (direction/30).
  const landing = { landed: false };

  /**
   * Runs one server tool, with its lines on the tape, and moves on what the
   * Worker carries. It gives what the model may read, or null if the
   * server did not answer.
   */
  async function serve(
    tool: string,
    args: Record<string, unknown>,
  ): Promise<{ ok: boolean; read: string; plan: PlanPart | null } | null> {
    spent.calls += 1;
    const call = `c${String(spent.calls)}`;
    emit({ type: "tool", phase: "start", call, tool });
    let answer: { ok: boolean; parts: string[] } | null;
    try {
      answer = await client.call(tool, args);
    } catch {
      answer = null;
    }
    if (answer === null) {
      emit({
        type: "tool",
        phase: "end",
        call,
        tool,
        ok: false,
        note: "The server did not answer.",
      });
      events.toolCall(tool, "failed");
      return null;
    }
    const { ok, parts } = answer;
    const plan = ok && PLAN_TOOLS.includes(tool) ? planFrom(parts) : null;
    const drawn = ok && plan === null ? drawnFrom(tool, parts) : null;
    emit({
      type: "tool",
      phase: "end",
      call,
      tool,
      ok,
      note: plan === null ? noteFor(ok, parts) : planNote(tool, plan),
    });
    events.toolCall(tool, ok ? "fine" : "refused");
    if (drawn !== null) {
      carried.script = drawn.script;
      // The server took the caption, so it is words with no key in them.
      const caption =
        tool === "change_scene" && typeof args.caption === "string"
          ? args.caption.trim()
          : "";
      landing.landed = true;
      hold.draw({
        type: "script",
        script: drawn.script,
        link: drawn.link,
        ...(caption === "" ? {} : { caption }),
      });
      // The model wrote the script, or sees it with the next message. The
      // link and the changed script would only cost it tokens to read.
      return { ok, read: `${noteFor(true, parts)} ${DRAWN}`, plan: null };
    }
    if (plan === null) return { ok, read: parts.join("\n\n"), plan: null };
    // Entering part two, the script gains the safe ones, built in
    // (direction/21). It is drawn once, when it differs.
    if (
      !ANSWER_TOOLS.includes(tool) &&
      plan.script !== undefined &&
      plan.link !== undefined &&
      JSON.stringify(plan.script) !== JSON.stringify(carried.script)
    ) {
      carried.script = plan.script;
      emit({ type: "script", script: plan.script, link: plan.link });
    }
    if (ANSWER_TOOLS.includes(tool)) {
      if (plan.script !== undefined && plan.link !== undefined) {
        carried.script = plan.script;
        emit({ type: "script", script: plan.script, link: plan.link });
      }
      if (plan.answers !== undefined) {
        carried.answers = plan.answers;
        emit({ type: "answers", answers: plan.answers });
      }
      // A question answered in this turn is no longer open.
      if (tool === "answer_rest" || open.asked?.question.id === args.question) {
        open.asked = null;
      }
    } else if (plan.question !== undefined && !plan.complete) {
      open.asked = {
        type: "question",
        question: plan.question,
        answered: plan.answered,
        total: plan.total,
      };
    } else {
      open.asked = null;
    }
    emit({
      type: "plan",
      answered: plan.answered,
      total: plan.total,
      complete: plan.complete,
      // The page reads it. The model never does.
      ...(plan.found === undefined ? {} : { found: plan.found }),
      ...(plan.builtIn === undefined ? {} : { builtIn: plan.builtIn }),
      ...(plan.sheet === undefined ? {} : { sheet: plan.sheet }),
    });
    // Part 1 only. Part 2 is the Worker's, and the model needs none of it.
    return { ok, read: parts[0] ?? "", plan };
  }

  async function runTool(use: Extract<Block, { type: "tool_use" }>) {
    const result = (content: string, isError = false): Block => ({
      type: "tool_result",
      tool_use_id: use.id,
      content,
      ...(isError ? { is_error: true } : {}),
    });
    const filled = ready.filled.get(use.name);
    // Only the tools it was handed. A name from anywhere else goes nowhere.
    if (filled === undefined) {
      return result("There is no tool by that name.", true);
    }
    if (spent.calls >= config.toolCallsPerTurn) {
      spent.told = true;
      return result(TOOLS_SPENT, true);
    }
    const args: Record<string, unknown> = isRecord(use.input)
      ? { ...use.input }
      : {};
    if (filled.includes("script")) {
      if (carried.script === null) return result(NOTHING_DRAWN, true);
      args.script = carried.script;
    }
    if (filled.includes("answers")) args.answers = carried.answers;
    // Slice 3a: part two starts only after code has asked if the picture is
    // close, which comes after the rules question. A model that asks for
    // itself and jumps ahead is told to say it is ready instead.
    if (use.name === "next_question" && !saidBefore(turn.talk, READY_ASK)) {
      return result(NOT_YET, true);
    }
    const served = await serve(use.name, args);
    if (served === null) return result(SERVER_SILENT, true);
    if (served.ok && ANSWER_TOOLS.includes(use.name)) part.answered = true;
    if (served.ok && use.name === "next_question" && served.plan !== null) {
      part.asked = served.plan;
    }
    return result(served.read, !served.ok);
  }

  /** The words for the open question of the plan, as code writes them. */
  function sayPlan(plan: PlanPart, lead: "opening" | "got-it"): void {
    const asked = plan.question?.text;
    if (plan.complete || typeof asked !== "string") {
      // The server says complete only at N of N. A plan whose every
      // trouble is built in is complete from the start, and still says
      // what was found.
      const done = planDone(plan.total, plan.builtIn ?? 0);
      emit({
        type: "text",
        text:
          lead === "opening" && plan.answered === 0
            ? `${planOpening(plan.found ?? plan.total, plan.builtIn ?? 0, plan.total)}\n\n${done}`
            : done,
      });
      return;
    }
    const text =
      lead === "got-it"
        ? `${GOT_IT} ${asked}`
        : plan.answered === 0
          ? `${planOpening(plan.found ?? plan.total, plan.builtIn ?? 0, plan.total)}\n\n${asked}`
          : asked;
    emit({ type: "text", text });
  }

  /** Code carries part two on: asks the server for the open question. */
  async function carryOn(lead: "opening" | "got-it" | "show"): Promise<void> {
    const served = await serve("next_question", {
      script: carried.script,
      answers: carried.answers,
    });
    if (lead === "show") return;
    if (served === null || served.plan === null) {
      emit({ type: "text", text: TAP_NOT_TAKEN });
      return;
    }
    sayPlan(served.plan, lead);
  }

  /** Ends a turn of part two: the open question as taps, then done. */
  function finish(): void {
    hold.release(true);
    if (open.asked !== null) emit(open.asked);
    emit({ type: "done" });
  }

  // Part two's state in this turn: an answer applied, and a plan asked for.
  const part: { answered: boolean; asked: PlanPart | null } = {
    answered: false,
    asked: null,
  };

  // A tap is applied by the Worker, and the Worker says what comes next.
  // The model is never called for one (direction/20, fix A).
  if (turn.tap !== null && carried.script !== null) {
    const base = { script: carried.script, answers: carried.answers };
    const served =
      "rest" in turn.tap
        ? await serve("answer_rest", base)
        : await serve("answer_question", {
            ...base,
            question: turn.tap.question,
            choice: turn.tap.choice,
          });
    if (served?.ok === true) {
      await carryOn("got-it");
    } else {
      emit({ type: "text", text: TAP_NOT_TAKEN });
      await carryOn("show");
    }
    finish();
    return;
  }

  // A typed answer while a question is on show.
  let told: string | null = null;
  const typing = typeof turn.question === "string" && carried.script !== null;
  if (typing) {
    if (driver.mode === "recorded") {
      // The recorded preview can't read words. The question stays up.
      emit({ type: "text", text: TYPED_IN_RECORDED });
      await carryOn("show");
      finish();
      return;
    }
    // Live: the model's one job is to match the words to an answer.
    const served = await serve("next_question", {
      script: carried.script,
      answers: carried.answers,
    });
    const question = served?.plan?.question;
    told =
      question === undefined
        ? null
        : `${TYPED_ANSWER}\n${JSON.stringify(question)}`;
  }

  const messages = messagesFor(turn.talk, carried.script, told);
  // A shape that broke the rules is sent back once. A turn with no reply is
  // asked once to speak through it.
  let sentBack = false;
  let nudged = false;

  for (;;) {
    const request: ModelCall = {
      model: config.model,
      system: ready.system,
      tools: ready.tools,
      messages,
      maxTokens: config.replyTokens,
    };
    // The model's own words are never streamed to the visitor. They read
    // only what code builds from the reply tool (direction/25).
    const reply = await driver.call(request, () => undefined);
    const dollars = costOf(config.model, reply.usage);
    let total = 0;
    if (dollars > 0) {
      try {
        total = await counter.spend(deps.day, dollars);
      } catch {
        throw new CounterDown();
      }
    }
    const uses = reply.content.filter(
      (block): block is Extract<Block, { type: "tool_use" }> =>
        block.type === "tool_use",
    );
    const speaking = uses.filter((use) => use.name === REPLY_TOOL.name).at(-1);
    const working = uses.filter((use) => use.name !== REPLY_TOOL.name);

    /** Ends the turn with what the visitor reads, and the taps to offer. */
    const speak = (
      words: string,
      taps: readonly string[],
      turnDown = false,
    ) => {
      // A turn-down drops the drawing this turn held, and carries none on.
      hold.release(!turnDown);
      if (turnDown) carried.script = turn.script;
      if (words !== "") emit({ type: "text", text: words });
      if (open.asked !== null) emit(open.asked);
      // A recording offers its own next line, so a tap plays on. A live
      // model offers its taps.
      const next = driver.next?.(request) ?? null;
      if (next !== null) emit({ type: "suggest", replies: [next] });
      else if (taps.length > 0) emit({ type: "suggest", replies: [...taps] });
      emit({ type: "done" });
    };

    const stopped = reply.stopReason !== "tool_use" || uses.length === 0;
    if (speaking === undefined && (stopped || spent.told)) {
      // It stopped without speaking through the shape. It is asked once.
      // Its own words are never shown.
      if (!nudged && !spent.told) {
        nudged = true;
        messages.push({ role: "assistant", content: reply.content });
        messages.push({ role: "user", content: SPEAK_THROUGH });
        continue;
      }
      speak(NO_REPLY, []);
      return;
    }
    if (total >= config.dayDollars) throw new DaySpent();
    if (deps.gone()) return;
    messages.push({ role: "assistant", content: reply.content });
    const results: Block[] = [];
    for (const use of working) results.push(await runTool(use));
    if (speaking !== undefined && !part.answered && part.asked === null) {
      const shape = shapeOf(speaking.input);
      // Direction/30: a reply may not claim a drawing when none landed.
      const falseClaim = !landing.landed && claimsDrawing(shape.say);
      const problems = [
        ...problemsOf(shape),
        ...(falseClaim ? [CLAIMED_DRAWING] : []),
      ];
      if (problems.length > 0 && !sentBack) {
        // Sent back once, with the reason.
        sentBack = true;
        results.push({
          type: "tool_result",
          tool_use_id: speaking.id,
          content: problems.join(" "),
          is_error: true,
        });
        messages.push({ role: "user", content: results });
        continue;
      }
      const mended = problems.length > 0 ? repaired(shape) : shape;
      // A false claim twice: code says the honest line.
      const fixed = falseClaim ? { ...mended, say: NOT_DRAWN_YET } : mended;
      // Code says the sum once in a talk. The same numbers again are left out.
      const said =
        fixed.minutes !== undefined &&
        fixed.perWeek !== undefined &&
        saidBefore(turn.talk, timeLine(fixed.minutes, fixed.perWeek));
      const timed = said ? withoutTime(fixed) : fixed;
      // Slice 3a: the first time the model says the picture is ready, code
      // asks the rules question once, so it can't be skipped. The next
      // ready gets "Is that close?". The recorded talks were made before
      // rules, so they go on as recorded.
      const shown =
        timed.ready === true &&
        timed.turnDown !== true &&
        driver.mode === "live" &&
        !saidBefore(turn.talk, RULES_ASKED)
          ? rulesFirst(timed, carried.script)
          : timed;
      if (shown.minutes !== undefined && shown.perWeek !== undefined) {
        emit({
          type: "time",
          minutes: shown.minutes,
          perWeek: shown.perWeek,
          minutesAWeek: shown.minutes * shown.perWeek,
        });
      }
      // Never an empty turn.
      const words = wordsOf(shown);
      speak(
        words === "" ? NO_REPLY : words,
        tapsOf(shown),
        shown.turnDown === true,
      );
      return;
    }
    // In part two, code writes the words: after a typed answer is matched,
    // or when the model asks for the plan. The model isn't called again.
    if (part.answered) {
      await carryOn("got-it");
      finish();
      return;
    }
    if (part.asked !== null) {
      sayPlan(part.asked, "opening");
      finish();
      return;
    }
    messages.push({ role: "user", content: results });
  }
}
