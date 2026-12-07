// The model sits behind one interface with two drivers. The shapes follow
// the Claude Messages API, so the live driver in slice 2 is thin.

import type { Usage } from "../cost.ts";

export type Block =
  | { type: "text"; text: string }
  // Thinking, as a live model sends it. The Worker never reads it, and
  // sends it back unchanged in a tool round, as the API asks.
  | { type: "thinking"; thinking: string; signature: string }
  | { type: "redacted_thinking"; data: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | {
      type: "tool_result";
      tool_use_id: string;
      content: string;
      is_error?: boolean;
    };

export type CacheMark = { type: "ephemeral" };

export interface SystemBlock {
  type: "text";
  text: string;
  cache_control?: CacheMark;
}

export interface ModelTool {
  name: string;
  description: string;
  input_schema: object;
  cache_control?: CacheMark;
}

export interface ModelMessage {
  role: "user" | "assistant";
  content: string | Block[];
}

export interface ModelCall {
  model: string;
  system: SystemBlock[];
  tools: ModelTool[];
  messages: ModelMessage[];
  maxTokens: number;
}

export interface ModelReply {
  /** Text and tool_use, and thinking from a live model. */
  content: Block[];
  stopReason:
    "end_turn" | "tool_use" | "max_tokens" | "refusal" | (string & {});
  usage: Usage;
}

export interface Driver {
  mode: "recorded" | "live";
  call(
    request: ModelCall,
    onText: (piece: string) => void,
  ): Promise<ModelReply>;
  /**
   * The visitor's next line to offer as a chip, after a turn. Recorded
   * mode only. An addition to the contract's interface, which had no
   * other way to send a suggest line.
   */
  next?(request: ModelCall): string | null;
}
