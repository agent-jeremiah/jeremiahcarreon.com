// The chat and the MCP server as the one command runs them, on one
// machine. The chat is the same handleChat the Worker runs, with a counter
// in memory that resets when the command stops. It reaches the MCP server
// as a real MCP client, over plain HTTP on this machine's loopback
// address, at the endpoint it is given.
//
// The key, for live mode, is read from ANTHROPIC_API_KEY in the command's
// environment. It is never in the repo or the bundle, and never said back.

import { handleChat } from "../../chat/src/handle.ts";
import { configFrom, type ChatConfig } from "../../chat/src/config.ts";
import { MemoryCounter } from "../../chat/src/counter.ts";
import { costOf } from "../../chat/src/cost.ts";
import { driverFor, type Driver } from "../../chat/src/drivers/index.ts";
import { NO_KEY } from "../../chat/src/drivers/live.ts";
import { recordNowhere } from "../../chat/src/record.ts";
import { RECORDINGS } from "../../chat/src/recordings.ts";
import type { Bundle } from "../../mcp/src/bundle-types.ts";
import { handle as handleMcp } from "../../mcp/src/server.ts";
import type { Handler } from "./server.ts";

export interface StackOptions {
  /** Where the chat finds the MCP server, such as http://127.0.0.1:4400/mcp. */
  mcpEndpoint: string;
  /** The samples' files and the drawn scenes, from the MCP server's build. */
  bundle: Bundle;
  /** CHAT_MODE from the environment. */
  mode: string | undefined;
  /** ANTHROPIC_API_KEY from the environment, for live mode. Never said back. */
  apiKey?: string | undefined;
  /** CHAT_MODEL from the environment. Sonnet 5.5 when it is not set. */
  model?: string | undefined;
  /** The fetch the live driver calls with. The tests give a fake API. */
  fetch?: typeof fetch;
  /** Where the stack says what it is doing. Never anything a visitor sent. */
  say?: (line: string) => void;
}

export interface Stack {
  chat: Handler;
  mcp: Handler;
  mode: ChatConfig["mode"];
  model: string;
  /** The calls to the model since the stack started, and their cost. */
  spent(): Spent;
}

export interface Spent {
  calls: number;
  dollars: number;
}

/** What the one command says when it stops (direction/28). Never the key. */
export const spentLine = ({ calls, dollars }: Spent): string =>
  `Since it started: ${String(calls)} ${calls === 1 ? "call" : "calls"} to the model, $${dollars.toFixed(4)}.`;

export function localHandlers(options: StackOptions): Stack {
  const say = options.say ?? (() => undefined);
  let config: ChatConfig = {
    ...configFrom({ CHAT_MODE: options.mode, CHAT_MODEL: options.model }),
    mcpEndpoint: options.mcpEndpoint,
  };
  if (
    config.mode === "live" &&
    (options.apiKey === undefined || options.apiKey === "")
  ) {
    say(`${NO_KEY} This runs with recorded replies.`);
    config = { ...config, mode: "recorded" };
  }
  if (config.mode === "live") {
    const asked = options.model;
    if (asked !== undefined && asked !== "" && asked !== config.model) {
      say(`There is no price for ${asked}, so its cost can't be counted.`);
    }
    say(`The live model is ${config.model}.`);
  }
  const inner = driverFor(config, {
    recordings: RECORDINGS,
    apiKey: options.apiKey,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });
  // Each call to the model, and its cost from the API's own token counts.
  const spent: Spent = { calls: 0, dollars: 0 };
  const model = config.model;
  const driver: Driver = {
    ...inner,
    call: async (request, onText) => {
      const reply = await inner.call(request, onText);
      if (inner.mode === "live") {
        spent.calls += 1;
        spent.dollars += costOf(model, reply.usage);
      }
      return reply;
    },
  };
  const counter = new MemoryCounter();
  const transport = (request: Request) => fetch(request);
  return {
    mode: config.mode,
    model: config.model,
    spent: () => ({ ...spent }),
    mcp: (request) => handleMcp(request, options.bundle),
    chat: (request) =>
      handleChat(request, {
        transport,
        counter,
        driver,
        recorder: recordNowhere,
        config,
        clock: () => Date.now(),
        address: request.headers.get("cf-connecting-ip"),
      }),
  };
}
