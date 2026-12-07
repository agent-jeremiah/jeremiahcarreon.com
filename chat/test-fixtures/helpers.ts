// What the chat's tests share: the real MCP server in process, a model
// that says what a test tells it to, and a way to read a turn's lines.

import type { Bundle } from "../../mcp/src/bundle-types.ts";
import * as scene from "../../mcp/src/generated/scene.js";
import type { UseEvent } from "../../mcp/src/record.ts";
import { handle } from "../../mcp/src/server.ts";
import { CONFIG, type ChatConfig } from "../src/config.ts";
import { NO_USAGE, type Usage } from "../src/cost.ts";
import { MemoryCounter } from "../src/counter.ts";
import type {
  Block,
  Driver,
  ModelCall,
  ModelReply,
} from "../src/drivers/driver.ts";
import { handleChat, type ChatDeps } from "../src/handle.ts";
import type { Transport } from "../src/mcp-client.ts";

const EMPTY: Bundle = { samples: [], scenes: [] };

// A string no event and no log line may ever hold. It is put together
// here, so it sits in no file as one piece.
export const MARK = ["MARKED", "quokka", "words"].join("-");
// An address from the range set aside for documentation, put together
// here, so none sits in the repo as text.
export const ADDRESS = [203, 0, 113, 7].join(".");
// Text shaped like a key, put together here for the same reason.
export const KEY = ["sk", "live", "0123456789abcdefABCDEF"].join("-");

export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A script that passes the server's check. */
export const example = (): Record<string, unknown> =>
  clone<Record<string, unknown>>(scene.EXAMPLE_SCRIPT);

export interface Sent {
  method: string;
  id: unknown;
  params: Record<string, unknown>;
  headers: Headers;
}

/**
 * The real MCP server, in process, over the real protocol. It keeps what
 * each request sent, and the events the server recorded.
 */
export function realServer() {
  const sent: Sent[] = [];
  const events: UseEvent[] = [];
  const transport: Transport = async (request) => {
    const body = JSON.parse(await request.clone().text()) as Record<
      string,
      unknown
    >;
    sent.push({
      method: String(body.method),
      id: body.id,
      params: (body.params ?? {}) as Record<string, unknown>,
      headers: request.headers,
    });
    return handle(request, EMPTY, (event) => events.push(event));
  };
  const calls = (tool: string) =>
    sent.filter(
      (one) => one.method === "tools/call" && one.params.name === tool,
    );
  return { transport, sent, events, calls };
}

/** What the server says to get_scene_format, asked directly. */
export async function formatParts(): Promise<string[]> {
  const response = await handle(
    new Request("https://mcp.jeremiahcarreon.com/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_scene_format", arguments: {} },
      }),
    }),
  );
  const body = (await response.json()) as {
    result: { content: { text: string }[] };
  };
  return body.result.content.map((part) => part.text);
}

/**
 * One tool, asked of the real server directly, with no chat between. The
 * tests use it to know what the server says, so they never guess it.
 */
export async function serverCall(
  name: string,
  args: Record<string, unknown>,
): Promise<{ ok: boolean; parts: string[] }> {
  const response = await handle(
    new Request("https://mcp.jeremiahcarreon.com/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
  );
  const body = (await response.json()) as {
    result?: { content: { text: string }[]; isError?: boolean };
  };
  if (body.result === undefined) {
    throw new Error(`The server has no answer to ${name}.`);
  }
  return {
    ok: body.result.isError !== true,
    parts: body.result.content.map((part) => part.text),
  };
}

/** A failure plan's part 2, as the server's tools give it. */
export interface PlanPart {
  complete: boolean;
  answered: number;
  total: number;
  question?: {
    id: string;
    text: string;
    answers: { id: string; label: string; recommended?: boolean }[];
  };
  script?: Record<string, unknown>;
  answers?: Record<string, { choice: string; by: string; note?: string }>;
  link?: string;
  /** Everything found, and how many are built in (direction/21). */
  found?: number;
  builtIn?: number;
  /** The whole plan, for the page's sheet: the calls, and the built-in ones. */
  sheet?: { calls: unknown[]; builtIn: { heading: string; rows: unknown[] }[] };
}

/** A tool's part 2, read as the failure plan. */
export async function planCall(
  name: string,
  args: Record<string, unknown>,
): Promise<{ parts: string[]; plan: PlanPart }> {
  const answer = await serverCall(name, args);
  if (!answer.ok || answer.parts[1] === undefined) {
    throw new Error(`The server refused ${name}: ${answer.parts.join(" ")}`);
  }
  return { parts: answer.parts, plan: JSON.parse(answer.parts[1]) as PlanPart };
}

export const text = (words: string): Block => ({ type: "text", text: words });

let uses = 0;
export const use = (name: string, input: unknown): Block => {
  uses += 1;
  return { type: "tool_use", id: `toolu_${String(uses)}`, name, input };
};

/** A reply of words that ends the turn. */
/**
 * A reply that speaks to the visitor, as the model must: through the reply
 * tool (direction/25). The words before the last question are its say, and
 * the last question is its ask.
 */
export const says = (words: string, usage: Usage = NO_USAGE): ModelReply => {
  const ask = words
    .match(/[^.!?\n]*\?/g)
    ?.at(-1)
    ?.trim();
  const say =
    ask === undefined
      ? words.trim()
      : words.slice(0, words.lastIndexOf(ask)).trim();
  return {
    content: [use("reply", { say, ...(ask === undefined ? {} : { ask }) })],
    stopReason: "tool_use",
    usage,
  };
};

/** A reply that calls tools. */
export const calls = (
  blocks: Block[],
  usage: Usage = NO_USAGE,
): ModelReply => ({
  content: blocks,
  stopReason: "tool_use",
  usage,
});

/** A model that gives these replies in order, and keeps what it was sent. */
export function fakeDriver(
  replies: ModelReply[] | ((call: ModelCall, index: number) => ModelReply),
  mode: "recorded" | "live" = "live",
): Driver & { sent: ModelCall[] } {
  const sent: ModelCall[] = [];
  return {
    mode,
    sent,
    call(request, onText) {
      const index = sent.length;
      sent.push(clone(request));
      const reply =
        typeof replies === "function"
          ? replies(request, index)
          : replies[index];
      if (reply === undefined) {
        return Promise.reject(new Error("The test gave no reply for this."));
      }
      for (const block of reply.content) {
        if (block.type === "text") onText(block.text);
      }
      return Promise.resolve(clone(reply));
    },
  };
}

/** A turn's request, as the page sends it. */
export function post(body: unknown): Request {
  return new Request("https://jeremiahcarreon.com/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** A talk of one visitor line, or of these lines in turn. */
export function talk(...lines: string[]) {
  return lines.map((line, index) => ({
    role: index % 2 === 0 ? "visitor" : "chat",
    text: line,
  }));
}

/** 2026-12-06 at 14:30 UTC. */
export const NOW = Date.UTC(2026, 11, 6, 14, 30);

export function makeDeps(more: Partial<ChatDeps> = {}) {
  const server = realServer();
  const events: UseEvent[] = [];
  const counter = new MemoryCounter();
  const config: ChatConfig = { ...CONFIG };
  const deps: ChatDeps = {
    transport: server.transport,
    counter,
    driver: fakeDriver([says("Hello.")]),
    recorder: (event) => events.push(event),
    config,
    clock: () => NOW,
    address: ADDRESS,
    ...more,
  };
  return { deps, server, events, counter };
}

/** Runs one turn and reads its lines. */
export async function runChat(body: unknown, deps: ChatDeps) {
  const response = await handleChat(post(body), deps);
  const raw = await response.text();
  const lines =
    response.headers.get("content-type")?.startsWith("application/x-ndjson") ===
    true
      ? raw
          .split("\n")
          .filter((line) => line !== "")
          .map((line) => JSON.parse(line) as Record<string, unknown>)
      : [];
  return { response, raw, lines };
}
