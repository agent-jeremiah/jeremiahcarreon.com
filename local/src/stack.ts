// The chat and the MCP server as the one command runs them, on one
// machine. The chat is the same handleChat the Worker runs, with a counter
// in memory that resets when the command stops. It reaches the MCP server
// as a real MCP client, over plain HTTP on this machine's loopback
// address, at the endpoint it is given.
//
// The key, when slice 2 brings the live driver, is read from an
// environment variable by the command. It is never in the repo, never in
// the bundle, and never on the agent's machine.

import { handleChat } from "../../chat/src/handle.ts";
import { configFrom, type ChatConfig } from "../../chat/src/config.ts";
import { MemoryCounter } from "../../chat/src/counter.ts";
import { driverFor } from "../../chat/src/drivers/index.ts";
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
  /** Where the stack says what it is doing. Never anything a visitor sent. */
  say?: (line: string) => void;
}

export interface Stack {
  chat: Handler;
  mcp: Handler;
  mode: ChatConfig["mode"];
}

export function localHandlers(options: StackOptions): Stack {
  const say = options.say ?? (() => undefined);
  let config: ChatConfig = {
    ...configFrom({ CHAT_MODE: options.mode }),
    mcpEndpoint: options.mcpEndpoint,
  };
  if (config.mode === "live") {
    say(
      "The live driver comes in slice 2. This runs with recorded replies for now.",
    );
    config = { ...config, mode: "recorded" };
  }
  const driver = driverFor(config, { recordings: RECORDINGS });
  const counter = new MemoryCounter();
  const transport = (request: Request) => fetch(request);
  return {
    mode: config.mode,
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
