// The recorded driver: it replays saved talks, for the tests, for CI, and
// for the preview with no key. The page says the replies are recorded.
//
// A talk picks its recording by its first visitor message, with
// whitespace and case set aside. The turn is the number of visitor
// messages less one. The reply within a turn is the number of tool rounds
// already in this request's messages. Tool calls are recorded as the model
// made them, and never their answers: the Worker runs each one for real
// against the MCP server, so the tape and the drawing are real.
//
// This file reads no files, so the Worker can use it. recorded-folder.ts
// reads a folder of recordings, in Node.

import { NO_USAGE } from "../cost.ts";
import type { Block, Driver, ModelCall, ModelMessage } from "./driver.ts";

export interface RecordedReply {
  content: Block[];
  stop_reason: string;
}

export interface Recording {
  id: string;
  /** The visitor's first line, word for word. */
  chip: string;
  trade: string;
  turns: { visitor: string; replies: RecordedReply[] }[];
}

/** What a talk that matches no recording is told. */
export const NO_MATCH =
  "This preview plays three recorded talks. Press Start over to pick another.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

function isBlock(value: unknown): value is Block {
  if (!isRecord(value)) return false;
  if (value.type === "text") return typeof value.text === "string";
  return (
    value.type === "tool_use" &&
    isText(value.id) &&
    isText(value.name) &&
    isRecord(value.input)
  );
}

/** A recording, checked. It throws with what is wrong, and where. */
export function parseRecording(
  value: unknown,
  where = "a recording",
): Recording {
  const fail = (what: string): never => {
    throw new Error(`${where}: ${what}`);
  };
  if (!isRecord(value)) return fail("is not an object");
  const { id, chip, trade, turns } = value;
  if (!isText(id) || !isText(chip) || !isText(trade)) {
    return fail("needs id, chip, and trade, as text");
  }
  if (!Array.isArray(turns) || turns.length === 0) {
    return fail("needs turns, a list with at least one");
  }
  turns.forEach((turn: unknown, index) => {
    if (!isRecord(turn) || !isText(turn.visitor)) {
      fail(`turn ${String(index)} needs visitor, as text`);
      return;
    }
    if (!Array.isArray(turn.replies) || turn.replies.length === 0) {
      fail(`turn ${String(index)} needs replies, a list with at least one`);
      return;
    }
    for (const reply of turn.replies as unknown[]) {
      if (
        !isRecord(reply) ||
        !isText(reply.stop_reason) ||
        !Array.isArray(reply.content) ||
        !(reply.content as unknown[]).every(isBlock)
      ) {
        fail(`turn ${String(index)} has a reply that is not text and tool_use`);
      }
    }
  });
  const first = turns[0] as { visitor: string };
  if (first.visitor !== chip) fail("its first visitor line is not its chip");
  return value as unknown as Recording;
}

const plain = (text: string): string =>
  text.trim().replace(/\s+/g, " ").toLowerCase();

const isToolResults = (message: ModelMessage): boolean =>
  Array.isArray(message.content) &&
  message.content.some((block) => block.type === "tool_result");

/** The visitor's own words in a message, without the script beside them. */
function wordsOf(message: ModelMessage): string {
  if (typeof message.content === "string") return message.content;
  const first = message.content[0];
  return first?.type === "text" ? first.text : "";
}

/** Where a request stands in a talk: its first line, its turn, and its reply. */
export function placeOf(messages: readonly ModelMessage[]): {
  first: string;
  latest: string;
  turn: number;
  reply: number;
} {
  const visitor = messages.filter(
    (message) => message.role === "user" && !isToolResults(message),
  );
  const last = messages.lastIndexOf(visitor.at(-1) as ModelMessage);
  const rounds = messages
    .slice(last + 1)
    .filter((message) => message.role === "user" && isToolResults(message));
  return {
    first: visitor[0] === undefined ? "" : wordsOf(visitor[0]),
    latest:
      visitor.at(-1) === undefined
        ? ""
        : wordsOf(visitor.at(-1) as ModelMessage),
    turn: visitor.length - 1,
    reply: rounds.length,
  };
}

/** The driver that replays these recordings. */
export function recordedDriver(recordings: readonly Recording[]): Driver {
  const byChip = new Map(
    recordings.map((recording) => [plain(recording.chip), recording]),
  );
  const find = (request: ModelCall) => {
    const place = placeOf(request.messages);
    return { place, recording: byChip.get(plain(place.first)) };
  };
  return {
    mode: "recorded",
    call(request, onText) {
      const { place, recording } = find(request);
      // A turn plays only when the visitor said its words. Anything else
      // gets the no-match line, never another turn's words.
      const turn = recording?.turns[place.turn];
      const said =
        turn !== undefined && plain(turn.visitor) === plain(place.latest);
      const reply = said ? turn.replies[place.reply] : undefined;
      // The no-match line speaks through the reply tool, as every line
      // to the visitor does (direction/25).
      const content: Block[] =
        reply === undefined
          ? [
              {
                type: "tool_use",
                id: "toolu_no_match",
                name: "reply",
                input: { say: NO_MATCH },
              },
            ]
          : reply.content;
      for (const block of content) {
        if (block.type === "text") onText(block.text);
      }
      return Promise.resolve({
        content: structuredClone(content),
        stopReason: reply === undefined ? "tool_use" : reply.stop_reason,
        usage: { ...NO_USAGE },
      });
    },
    next(request) {
      const { place, recording } = find(request);
      return recording?.turns[place.turn + 1]?.visitor ?? null;
    },
  };
}
