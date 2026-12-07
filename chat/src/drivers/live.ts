// The live driver (slice 2): the Claude Messages API, through the official
// SDK, streamed. It gives the Worker what the recorded driver gives: the
// reply's blocks, its stop reason, and its usage, from which the Worker
// counts the day's cost.
//
// The key is given by the one who runs it: a secret binding on Cloudflare,
// or an environment variable for the one command and the evals. It goes in
// the SDK's own header, Authorization, and nowhere else. An error from the API is
// passed on without it.

import Anthropic from "@anthropic-ai/sdk";
import { THINKING } from "../config.ts";
import type { Block, Driver, ModelReply } from "./driver.ts";

/** What live mode says when no key was given. */
export const NO_KEY =
  "Live mode needs ANTHROPIC_API_KEY. Set it where the chat runs, never in the repo.";

export interface LiveOptions {
  apiKey: string;
  /** A fetch for the SDK to use. The tests give one that fakes the API. */
  fetch?: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>;
  /** How many times the SDK tries a call again on a passing fault. Its own default, 2, if left out. */
  retries?: number;
}

/** A block of the reply, as the Worker keeps it. Others are left out. */
function blockOf(block: Anthropic.ContentBlock): Block[] {
  switch (block.type) {
    case "text":
      return [{ type: "text", text: block.text }];
    case "tool_use":
      return [
        {
          type: "tool_use",
          id: block.id,
          name: block.name,
          input: block.input,
        },
      ];
    case "thinking":
      return [
        {
          type: "thinking",
          thinking: block.thinking,
          signature: block.signature,
        },
      ];
    case "redacted_thinking":
      return [{ type: "redacted_thinking", data: block.data }];
    default:
      return [];
  }
}

export function liveDriver(options: LiveOptions): Driver {
  const client = new Anthropic({
    apiKey: options.apiKey,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    ...(options.retries === undefined ? {} : { maxRetries: options.retries }),
  });
  return {
    mode: "live",
    async call(request, onText): Promise<ModelReply> {
      const thinking = THINKING[request.model];
      const stream = client.messages.stream({
        model: request.model,
        max_tokens: request.maxTokens,
        system: request.system,
        // Each tool's input streams as the model writes it. The MCP server
        // checks every input, so a cut one is refused there.
        tools: request.tools.map((tool) => ({
          ...tool,
          eager_input_streaming: true,
        })) as Anthropic.Tool[],
        messages: request.messages,
        ...(thinking === undefined
          ? {}
          : { thinking: thinking as Anthropic.ThinkingConfigParam }),
      });
      stream.on("text", (piece) => {
        onText(piece);
      });
      // A failure is passed on as a plain error with the status, and the
      // SDK's own error is left behind on purpose: nothing it holds about
      // the request goes any further.
      const message = await stream.finalMessage().then(
        (done) => done,
        (error: unknown) => {
          throw new Error(
            error instanceof Anthropic.APIError
              ? `The model's API said ${String(error.status)}.`
              : "The model's API did not answer.",
          );
        },
      );
      return {
        content: message.content.flatMap(blockOf),
        stopReason: message.stop_reason ?? "end_turn",
        usage: {
          input_tokens: message.usage.input_tokens,
          output_tokens: message.usage.output_tokens,
          cache_read_input_tokens: message.usage.cache_read_input_tokens ?? 0,
          cache_creation_input_tokens:
            message.usage.cache_creation_input_tokens ?? 0,
        },
      };
    },
  };
}
