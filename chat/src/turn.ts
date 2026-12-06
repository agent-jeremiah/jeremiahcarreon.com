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
import type { chatEvents, StopReason } from "./record.ts";

export type Script = Record<string, unknown>;

/** One entry of a talk, as the page sends it. */
export interface Entry {
  role: "visitor" | "chat";
  text: string;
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
  | { type: "suggest"; replies: string[] }
  | { type: "done" }
  | { type: "stop"; reason: StopReason; text: string }
  | { type: "error"; text: string };

/** The words before the script, in the newest visitor message. */
export const DRAWN_NOW = "The workflow as it is drawn now:";

/** What the model is told when the turn's tool calls are spent. */
export const TOOLS_SPENT =
  "This turn's tool calls are spent. Answer the visitor in words now, and ask your one question.";

/** What the model is told when it changes a drawing that isn't there. */
export const NOTHING_DRAWN =
  "There is no drawing yet. Call check_scene with a whole script first.";

/** What the model is told when the server does not answer. */
export const SERVER_SILENT =
  "The server did not answer. Tell the visitor the drawing could not be checked this time.";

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
  const handed = config.tools.flatMap((name) => {
    const tool = listed.find((one) => one.name === name);
    return tool === undefined ? [] : [tool];
  });
  const filled = new Map(
    handed.map((tool) => [tool.name, config.filled[tool.name] ?? []] as const),
  );
  const tools = handed.map((tool) =>
    forModel(tool, filled.get(tool.name) ?? []),
  );
  const last = tools.at(-1);
  if (last !== undefined) last.cache_control = { type: "ephemeral" };
  return {
    system: [
      { type: "text", text: CHAT_RULES },
      {
        type: "text",
        text: format.join("\n\n"),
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
  if (script === null || newest === undefined) return messages;
  return [
    ...messages.slice(0, -1),
    {
      role: newest.role,
      content: [
        { type: "text", text: newest.content },
        { type: "text", text: `${DRAWN_NOW}\n${JSON.stringify(script)}` },
      ],
    },
  ];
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

/** One turn: the model and its tool calls, until it answers in words. */
export async function runTurn(
  talk: readonly Entry[],
  given: Script | null,
  deps: TurnDeps,
  emit: (line: Line) => void,
): Promise<void> {
  const { client, driver, counter, events, config } = deps;
  const ready = await prepared(client, config);
  const messages = messagesFor(talk, given);
  let carried = given;
  // Changed inside runTool, so kept in one object the loop reads fresh.
  const spent = { calls: 0, told: false };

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
      if (carried === null) return result(NOTHING_DRAWN, true);
      args.script = carried;
    }
    spent.calls += 1;
    const call = `c${String(spent.calls)}`;
    emit({ type: "tool", phase: "start", call, tool: use.name });
    let answer: { ok: boolean; parts: string[] } | null;
    try {
      answer = await client.call(use.name, args);
    } catch {
      answer = null;
    }
    if (answer === null) {
      emit({
        type: "tool",
        phase: "end",
        call,
        tool: use.name,
        ok: false,
        note: "The server did not answer.",
      });
      events.toolCall(use.name, "failed");
      return result(SERVER_SILENT, true);
    }
    const drawn = answer.ok ? drawnFrom(use.name, answer.parts) : null;
    emit({
      type: "tool",
      phase: "end",
      call,
      tool: use.name,
      ok: answer.ok,
      note: noteFor(answer.ok, answer.parts),
    });
    events.toolCall(use.name, answer.ok ? "fine" : "refused");
    if (drawn !== null) {
      carried = drawn.script;
      // The server took the caption, so it is words with no key in them.
      const caption =
        use.name === "change_scene" && typeof args.caption === "string"
          ? args.caption.trim()
          : "";
      emit({
        type: "script",
        script: drawn.script,
        link: drawn.link,
        ...(caption === "" ? {} : { caption }),
      });
      // The model wrote the script, or sees it with the next message. The
      // link and the changed script would only cost it tokens to read.
      return result(`${noteFor(true, answer.parts)} ${DRAWN}`);
    }
    return result(answer.parts.join("\n\n"), !answer.ok);
  }

  for (;;) {
    const request: ModelCall = {
      model: config.model,
      system: ready.system,
      tools: ready.tools,
      messages,
      maxTokens: config.replyTokens,
    };
    const reply = await driver.call(request, (piece) => {
      if (piece !== "") emit({ type: "text", text: piece });
    });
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
    if (reply.stopReason !== "tool_use" || uses.length === 0 || spent.told) {
      const next = driver.next?.(request) ?? null;
      if (next !== null) emit({ type: "suggest", replies: [next] });
      emit({ type: "done" });
      return;
    }
    if (total >= config.dayDollars) throw new DaySpent();
    if (deps.gone()) return;
    messages.push({ role: "assistant", content: reply.content });
    const results: Block[] = [];
    for (const use of uses) results.push(await runTool(use));
    messages.push({ role: "user", content: results });
  }
}
