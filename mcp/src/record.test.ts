import { describe, expect, test } from "vitest";
import {
  CHAT_CLIENT,
  cleanClientText,
  recordNowhere,
  safely,
  type UseEvent,
} from "./record.ts";

// The record seam, from direction/15. In slice 1 it writes nowhere. These
// tests hold the parts that stay when the store comes: a client's name is
// cleaned, and a recorder that throws never breaks a call.

const EVENT: UseEvent = { kind: "handshake", source: "agent", outcome: "fine" };

describe("a client's name and version, as an event keeps them", () => {
  test.each([
    ["Claude Desktop", "Claude Desktop"],
    ["cursor-vscode 1.2.3", "cursor-vscode 1.2.3"],
    ["<script>alert(1)</script>", "scriptalert1script"],
    ["  spaced  ", "spaced"],
    ["x".repeat(100), "x".repeat(64)],
  ])("%s", (given, kept) => {
    expect(cleanClientText(given)).toBe(kept);
  });

  test("anything that is not text, or nothing left once cleaned, is unknown", () => {
    expect(cleanClientText(undefined)).toBe("unknown");
    expect(cleanClientText(42)).toBe("unknown");
    expect(cleanClientText("<>{}")).toBe("unknown");
  });
});

describe("a recorder", () => {
  test("that writes nowhere takes an event, and never throws", () => {
    expect(() => {
      recordNowhere(EVENT);
    }).not.toThrow();
  });

  test("that throws never breaks the call that used it", () => {
    const record = () => {
      throw new Error("The store is down.");
    };
    expect(() => {
      safely(record, EVENT);
    }).not.toThrow();
  });

  test("that works gets the event as given", () => {
    const seen: UseEvent[] = [];
    safely((event) => seen.push(event), EVENT);
    expect(seen).toEqual([EVENT]);
  });
});

test("the site's chat names itself the same way every time", () => {
  expect(CHAT_CLIENT).toBe("jeremiahcarreon.com chat");
});
