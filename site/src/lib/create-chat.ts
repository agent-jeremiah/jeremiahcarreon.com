// The chat on /create, as data: the lines the chat Worker streams, the
// request the page sends, and the talk the page keeps. The contract is
// slice 1's, from direction/14. The page keeps the talk and the last
// script in memory only. The Worker stores nothing.

import { KEY_REFUSAL, looksLikeKey } from "./key-shapes";

/** What the page shows when a turn fails, and the Worker's own words for it. */
export const ERROR_TEXT =
  "Something went wrong on our side. Try again in a minute.";

/** The most a visitor's message may hold. The Worker stops a longer one. */
export const MESSAGE_LIMIT = 2000;

export type Mode = "recorded" | "live";

/** One line of the stream, as the contract names it. */
export type ChatEvent =
  | { type: "start"; mode: Mode }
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
      script: Record<string, unknown>;
      link: string;
      /** A change's caption, in the visitor's words. */
      caption?: string;
    }
  | { type: "suggest"; replies: string[] }
  | { type: "done" }
  | { type: "stop"; reason: string; text: string }
  | { type: "error"; text: string };

/** One message of the talk. Only plain text. */
export interface TalkEntry {
  role: "visitor" | "chat";
  text: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";

/** A line of the stream, read. Nothing for a line the contract doesn't name. */
export function parseEvent(line: string): ChatEvent | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  const { type } = value;
  if (type === "start") {
    const { mode } = value;
    return mode === "recorded" || mode === "live" ? { type, mode } : undefined;
  }
  if (type === "text") {
    return isText(value.text) ? { type, text: value.text } : undefined;
  }
  if (type === "tool") {
    const { phase, call, tool } = value;
    if (!isText(call) || !isText(tool)) return undefined;
    if (phase === "start") return { type, phase, call, tool };
    if (
      phase === "end" &&
      typeof value.ok === "boolean" &&
      isText(value.note)
    ) {
      return { type, phase, call, tool, ok: value.ok, note: value.note };
    }
    return undefined;
  }
  if (type === "script") {
    if (!isRecord(value.script) || !isText(value.link)) return undefined;
    const { caption } = value;
    return {
      type,
      script: value.script,
      link: value.link,
      ...(isText(caption) ? { caption } : {}),
    };
  }
  if (type === "suggest") {
    const { replies } = value;
    return Array.isArray(replies) && replies.every(isText)
      ? { type, replies }
      : undefined;
  }
  if (type === "done") return { type };
  if (type === "stop") {
    return isText(value.reason) && isText(value.text)
      ? { type, reason: value.reason, text: value.text }
      : undefined;
  }
  if (type === "error") {
    return isText(value.text) ? { type, text: value.text } : undefined;
  }
  return undefined;
}

export type Prepared =
  | { send: false; say: string }
  | { send: true; talk: TalkEntry[]; body: string };

/**
 * A message, checked before it is sent. Text shaped like a key is held
 * back, and the page says why. Otherwise the message goes last in a new
 * copy of the talk, and the body carries it with the last script.
 */
export function prepareSend(
  message: string,
  talk: readonly TalkEntry[],
  script: Record<string, unknown> | null,
): Prepared {
  const text = message.trim();
  if (text === "") return { send: false, say: "" };
  if (looksLikeKey(text)) return { send: false, say: KEY_REFUSAL };
  const next: TalkEntry[] = [...talk, { role: "visitor", text }];
  return {
    send: true,
    talk: next,
    body: JSON.stringify({ talk: next, script }),
  };
}

/**
 * The talk once a turn has ended. The chat's words join it. A turn that
 * ended before the chat said anything drops the visitor's message, so it
 * can be sent again.
 */
export function settleTalk(
  talk: readonly TalkEntry[],
  reply: string,
  ended: "done" | "stop" | "error",
): TalkEntry[] {
  const text = reply.trim();
  if (text !== "") return [...talk, { role: "chat", text }];
  if (ended === "done") return [...talk];
  return talk.at(-1)?.role === "visitor" ? talk.slice(0, -1) : [...talk];
}
