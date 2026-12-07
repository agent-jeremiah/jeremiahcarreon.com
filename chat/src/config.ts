// Every cap the chat holds, and the price table its day's total is counted
// with. From direction/14 and 17, and the slice 1 contract. Each one is a
// value here, and each one is tested over and under its limit.

import type { PromptForm } from "./prompt-form.ts";

export type Mode = "recorded" | "live";

export interface ChatConfig {
  /** recorded replays saved talks. live is the Claude API, in slice 2. */
  mode: Mode;
  /** The model a live talk uses. It names a row of PRICES. */
  model: string;
  /** How the prompt is made from the scene format (direction/27). */
  prompt: PromptForm;
  /** The most characters in the visitor's newest message. */
  messageChars: number;
  /** The most visitor messages in one talk. */
  talkTurns: number;
  /** The most tokens in one reply, sent as max_tokens. */
  replyTokens: number;
  /** The most tool calls in one turn. Past it, the model is asked for words. */
  toolCallsPerTurn: number;
  /** The most turns one caller may start in an hour. */
  requestsPerHour: number;
  /** The most the chat may spend in a day, in US dollars. */
  dayDollars: number;
  /** The largest body a turn may send, in bytes. */
  bodyBytes: number;
  /** The most answers a failure plan the page sends may hold. The server holds the same. */
  planAnswers: number;
  /** The most characters in an answer's note, the visitor's own words. */
  noteChars: number;
  /** The server's tools the model is handed, in this order. */
  tools: readonly string[];
  /** For each tool, the arguments the Worker fills and the model never sees. */
  filled: Readonly<Record<string, readonly string[]>>;
  /** Where the MCP server answers. On Cloudflare, the service binding takes it. */
  mcpEndpoint: string;
}

export const CONFIG: ChatConfig = {
  mode: "recorded",
  model: "claude-sonnet-5-5",
  // Direction/29: the short prompt, from experiments A and B. The cached
  // prompt fell from 26,452 tokens to 7,618, and Sonnet passed all 12 chores.
  prompt: { kits: "shared", schema: "short" },
  messageChars: 2000,
  talkTurns: 60,
  replyTokens: 1500,
  toolCallsPerTurn: 6,
  requestsPerHour: 60,
  dayDollars: 2,
  bodyBytes: 64 * 1024,
  planAnswers: 64,
  noteChars: 200,
  tools: [
    "check_scene",
    "change_scene",
    "next_question",
    "answer_question",
    "answer_rest",
  ],
  // Rule 1 of direction/17: the model writes a whole script once. After
  // that it sends only what is new, and the Worker adds the script and the
  // answers it carries.
  filled: {
    change_scene: ["script"],
    next_question: ["script", "answers"],
    answer_question: ["script", "answers"],
    answer_rest: ["script", "answers"],
  },
  mcpEndpoint: "https://mcp.jeremiahcarreon.com/mcp",
};

/** The config for a Worker, from its vars. recorded unless set to live. */
export function configFrom(env: {
  CHAT_MODE?: string | undefined;
  CHAT_MODEL?: string | undefined;
}): ChatConfig {
  // Only a model with a price, since the day's cap counts its dollars.
  const model =
    env.CHAT_MODEL !== undefined && Object.hasOwn(PRICES.models, env.CHAT_MODEL)
      ? env.CHAT_MODEL
      : CONFIG.model;
  return {
    ...CONFIG,
    mode: env.CHAT_MODE === "live" ? "live" : "recorded",
    model,
  };
}

/** Dollars per million tokens, in each class the API's usage counts. */
export interface Rates {
  input: number;
  /** A cache write that lasts 5 minutes, the default. */
  cacheWrite5m: number;
  /** A cache write that lasts an hour. */
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
}

export interface Price {
  rates: Rates;
  /** A second tier, for a prompt of more than this many tokens. */
  over?: { tokens: number; rates: Rates };
}

const rates = (
  input: number,
  cacheWrite5m: number,
  cacheWrite1h: number,
  cacheRead: number,
  output: number,
): Rates => ({ input, cacheWrite5m, cacheWrite1h, cacheRead, output });

/**
 * Thinking, per model (slice 2). Off where the model allows it, since the
 * chat's replies are short and each tool round's words are its own. Haiku
 * 5.5 takes disabled at effort high or below, its default being medium.
 * Sonnet 5.5 turns it off with between_tools. Opus 5.5 is adaptive only,
 * so it is left as the model has it. From the Claude API docs, read on
 * 6 December 2026.
 */
export const THINKING: Readonly<Record<string, { type: string } | undefined>> =
  {
    "claude-haiku-5-5": { type: "disabled" },
    "claude-sonnet-5-5": { type: "between_tools" },
    "claude-opus-5-5": undefined,
  };

/**
 * The price table, read from the pricing page on the date below. For a
 * Haiku prompt over 100,000 tokens, the whole prompt counts, cache reads
 * and writes included, and every class takes the second tier.
 */
export const PRICES = {
  readOn: "2026-12-06",
  source: "https://platform.claude.com/docs/en/about-claude/pricing",
  models: {
    "claude-haiku-5-5": {
      rates: rates(0.1, 0.125, 0.2, 0.01, 0.5),
      over: { tokens: 100_000, rates: rates(0.5, 0.625, 1, 0.05, 2.5) },
    },
    "claude-sonnet-5-5": { rates: rates(2, 2.5, 4, 0.1, 10) },
    "claude-opus-5-5": { rates: rates(4, 5, 8, 0.2, 20) },
  } as Readonly<Record<string, Price>>,
};
