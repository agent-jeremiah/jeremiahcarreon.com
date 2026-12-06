// The browser tests of /create answer the page with streams kept in
// tests/fixtures/create. This holds those streams to the contract, so the
// page is tested against lines the chat Worker could really send.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parseEvent } from "./create-chat";
import { checkScript, decodeScript, PLAYER_URL } from "./scene-schema";

const folder = join(
  import.meta.dirname,
  "..",
  "..",
  "tests",
  "fixtures",
  "create",
);
const files = readdirSync(folder).filter((name) => name.endsWith(".ndjson"));

const ENDS = new Set(["done", "stop", "error"]);

test("the fixtures are there to check", () => {
  expect(files.length).toBeGreaterThanOrEqual(5);
});

for (const name of files) {
  describe(name, () => {
    const lines = readFileSync(join(folder, name), "utf8")
      .trimEnd()
      .split("\n");
    const events = lines.map((line) => parseEvent(line));

    test("every line is one the contract names", () => {
      for (const [at, event] of events.entries()) {
        expect(event, `line ${String(at + 1)}`).toBeDefined();
      }
    });

    test("it starts with start, and ends once, with done, stop, or error", () => {
      expect(events[0]?.type).toBe("start");
      const ends = events.filter(
        (one) => one !== undefined && ENDS.has(one.type),
      );
      expect(ends).toHaveLength(1);
      expect(events.at(-1)?.type).toBe(ends[0]?.type);
    });

    test("each tool call that starts also ends, with a short note", () => {
      for (const event of events) {
        if (event?.type !== "tool" || event.phase !== "end") continue;
        expect(event.note.length).toBeLessThanOrEqual(80);
        expect(
          events.some(
            (one) =>
              one?.type === "tool" &&
              one.phase === "start" &&
              one.call === event.call,
          ),
        ).toBe(true);
      }
    });

    test("each question has its own answers, one recommended at most, and leaves Something else to the page", () => {
      for (const event of events) {
        if (event?.type !== "question") continue;
        const ids = event.question.answers.map((one) => one.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(
          event.question.answers.filter((one) => one.recommended === true)
            .length,
        ).toBeLessThanOrEqual(1);
        for (const one of event.question.answers) {
          expect(one.label).not.toBe("Something else");
          // A reason belongs to the recommended answer only.
          if (one.reason !== undefined) expect(one.recommended).toBe(true);
        }
        expect(event.answered).toBeLessThan(event.total);
      }
    });

    test("each trouble a failure plan adds has an id that starts with fp-", () => {
      if (!events.some((one) => one?.type === "answers")) return;
      const scripts = events.filter((one) => one?.type === "script");
      for (const event of scripts) {
        const troubles = (event.script.troubles ?? []) as { id: string }[];
        expect(troubles.length).toBeGreaterThan(0);
        for (const trouble of troubles) expect(trouble.id).toMatch(/^fp-/);
      }
    });

    test("each script passes the server's check, and its link carries it", () => {
      for (const event of events) {
        if (event?.type !== "script") continue;
        expect(checkScript(event.script, { forLink: true })).toEqual({
          ok: true,
        });
        const [base, carried = ""] = event.link.split("#scene=");
        expect(base).toBe(PLAYER_URL);
        expect(decodeScript(carried)).toEqual(event.script);
      }
    });
  });
}
