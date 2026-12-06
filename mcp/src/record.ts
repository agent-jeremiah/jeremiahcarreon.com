// The record seam, from direction/15. The MCP server and the chat Worker
// send every handshake, tool call, and talk through one function. In slice
// 1 it writes nowhere. The store comes in slice 6, so nothing has to be
// reopened then.
//
// An event has no free text. It never holds what a visitor typed, what a
// model wrote, a script, a link, a tool's arguments, or an address. A
// client's name and version come from its handshake, cleaned.

export interface UseEvent {
  kind:
    | "handshake"
    | "tool-call"
    | "talk-started"
    | "talk-finished"
    | "refusal"
    | "cap-reached";
  /** The site's own chat, or any other agent. */
  source: "chat" | "agent";
  outcome: "fine" | "refused" | "failed";
  /** A tool's name, from the server's own list only. */
  tool?: string;
  /** The client app, from its handshake. */
  client?: { name: string; version: string };
}

/** Takes an event. It never throws, and nobody waits for it. */
export type Recorder = (event: UseEvent) => void;

/** The recorder for slice 1, and for tests that don't look: it keeps nothing. */
export const recordNowhere: Recorder = () => undefined;

/**
 * The name the site's chat gives, in its handshake and in the user-agent of
 * each call. The server is sessionless, so a call says who it is each time.
 */
export const CHAT_CLIENT = "jeremiahcarreon.com chat";

/** A client's name or version, cleaned: plain characters, at most 64. */
export function cleanClientText(value: unknown): string {
  if (typeof value !== "string") return "unknown";
  const plain = value
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .trim()
    .slice(0, 64);
  return plain === "" ? "unknown" : plain;
}

/** Calls a recorder, and swallows anything it throws. */
export function safely(record: Recorder, event: UseEvent): void {
  try {
    record(event);
  } catch {
    // A record must never break a call.
  }
}
