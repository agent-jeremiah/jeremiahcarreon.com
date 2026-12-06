// The chat's side of the record seam, from direction/15. The types and the
// recorder that writes nowhere live in mcp/src/record.ts, so the server
// and the chat share one shape. This file only names the chat's events.
//
// An event from the chat never holds what a visitor typed, what the model
// wrote, a script, a link, a tool's arguments, or an address.

import { safely, type Recorder } from "../../mcp/src/record.ts";

export {
  recordNowhere,
  type Recorder,
  type UseEvent,
} from "../../mcp/src/record.ts";

/** Why a turn was stopped. */
export type StopReason =
  "secret" | "too-long" | "turns" | "rate" | "day" | "busy";

/** The caps whose stop ends a talk for good: it can't go on after them. */
const ENDS_A_TALK: readonly StopReason[] = ["turns", "day"];

/** The chat's events, each sent safely: a recorder that throws breaks nothing. */
export function chatEvents(record: Recorder) {
  return {
    talkStarted: () => {
      safely(record, { kind: "talk-started", source: "chat", outcome: "fine" });
    },
    toolCall: (tool: string, outcome: "fine" | "refused" | "failed") => {
      safely(record, { kind: "tool-call", source: "chat", outcome, tool });
    },
    stopped: (reason: StopReason) => {
      if (reason === "busy") return;
      if (reason === "secret") {
        safely(record, { kind: "refusal", source: "chat", outcome: "refused" });
        return;
      }
      safely(record, {
        kind: "cap-reached",
        source: "chat",
        outcome: "refused",
      });
      if (ENDS_A_TALK.includes(reason)) {
        safely(record, {
          kind: "talk-finished",
          source: "chat",
          outcome: "refused",
        });
      }
    },
  };
}
