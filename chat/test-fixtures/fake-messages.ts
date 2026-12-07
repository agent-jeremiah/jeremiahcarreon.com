// A fake of the Claude Messages API, for the live driver and the evals.
// It answers the real SDK through a fetch the SDK is given, with the
// streamed events the API sends: message_start, each block's start, deltas,
// and stop, then message_delta with the stop reason and the output tokens,
// then message_stop. Nothing leaves this process.

import type { ModelReply } from "../src/drivers/driver.ts";
import type { Usage } from "../src/cost.ts";

/** A block as the fake sends it, thinking included. */
export type FakeBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "thinking"; thinking: string; signature: string };

export interface FakeReply {
  content: FakeBlock[];
  stopReason: ModelReply["stopReason"];
  usage: Usage;
}

/** One request the fake took: its body, and whether a key came, and how. */
export interface FakeSeen {
  url: string;
  body: Record<string, unknown>;
  /**
   * The key as the SDK sent it, for tests that check where it goes. SDK
   * 1.x sends it as Authorization: Bearer, and older ones as x-api-key.
   */
  key: string | null;
  /** Every header but the key's, so a test can check the key is nowhere else. */
  otherHeaders: Record<string, string>;
}

const sse = (event: string, data: unknown) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** The events of one streamed reply, as the API sends them. */
export function eventsOf(reply: FakeReply, model: string): string {
  const parts: string[] = [
    sse("message_start", {
      type: "message_start",
      message: {
        id: "msg_fake",
        type: "message",
        role: "assistant",
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: {
          input_tokens: reply.usage.input_tokens,
          output_tokens: 1,
          cache_read_input_tokens: reply.usage.cache_read_input_tokens,
          cache_creation_input_tokens: reply.usage.cache_creation_input_tokens,
        },
      },
    }),
  ];
  reply.content.forEach((block, index) => {
    if (block.type === "text") {
      parts.push(
        sse("content_block_start", {
          type: "content_block_start",
          index,
          content_block: { type: "text", text: "" },
        }),
      );
      // In two pieces, so a test sees the text stream.
      const half = Math.ceil(block.text.length / 2);
      for (const piece of [block.text.slice(0, half), block.text.slice(half)]) {
        if (piece === "") continue;
        parts.push(
          sse("content_block_delta", {
            type: "content_block_delta",
            index,
            delta: { type: "text_delta", text: piece },
          }),
        );
      }
    } else if (block.type === "tool_use") {
      parts.push(
        sse("content_block_start", {
          type: "content_block_start",
          index,
          content_block: {
            type: "tool_use",
            id: block.id,
            name: block.name,
            input: {},
          },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index,
          delta: {
            type: "input_json_delta",
            partial_json: JSON.stringify(block.input),
          },
        }),
      );
    } else {
      parts.push(
        sse("content_block_start", {
          type: "content_block_start",
          index,
          content_block: { type: "thinking", thinking: "", signature: "" },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index,
          delta: { type: "thinking_delta", thinking: block.thinking },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index,
          delta: { type: "signature_delta", signature: block.signature },
        }),
      );
    }
    parts.push(
      sse("content_block_stop", { type: "content_block_stop", index }),
    );
  });
  parts.push(
    sse("message_delta", {
      type: "message_delta",
      delta: { stop_reason: reply.stopReason, stop_sequence: null },
      usage: { output_tokens: reply.usage.output_tokens },
    }),
    sse("message_stop", { type: "message_stop" }),
  );
  return parts.join("");
}

/**
 * A fetch that answers as the Messages API does: each POST to /v1/messages
 * gets the next reply, or the reply a function gives. A reply of "error"
 * answers 401, as a bad key would.
 */
export function fakeMessages(
  replies:
    | (FakeReply | "error")[]
    | ((body: Record<string, unknown>, index: number) => FakeReply | "error"),
) {
  const seen: FakeSeen[] = [];
  const fetch = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const request = new Request(input, init);
    const body = JSON.parse(await request.text()) as Record<string, unknown>;
    const otherHeaders: Record<string, string> = {};
    request.headers.forEach((value, name) => {
      if (name !== "x-api-key" && name !== "authorization") {
        otherHeaders[name] = value;
      }
    });
    const index = seen.length;
    seen.push({
      url: request.url,
      body,
      key:
        request.headers.get("x-api-key") ??
        request.headers.get("authorization")?.replace(/^Bearer /, "") ??
        null,
      otherHeaders,
    });
    const reply =
      typeof replies === "function" ? replies(body, index) : replies[index];
    if (reply === undefined) {
      throw new Error("The fake has no reply for this call.");
    }
    if (reply === "error") {
      return new Response(
        JSON.stringify({
          type: "error",
          error: { type: "authentication_error", message: "invalid x-api-key" },
        }),
        { status: 401, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(eventsOf(reply, String(body.model)), {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  };
  return { fetch, seen };
}

/** Usage with the counts given, and zero for the rest. */
export const usageOf = (more: Partial<Usage>): Usage => ({
  input_tokens: 0,
  output_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  ...more,
});
