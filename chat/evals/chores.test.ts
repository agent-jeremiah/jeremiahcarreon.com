import { describe, expect, test } from "vitest";
import { RECORDINGS } from "../src/recordings.ts";
import { CHORES, OFF_SUBJECT, RIGHT } from "./chores.ts";

// Direction/14: twelve chores from different trades. Routine.

describe("the chores", () => {
  // Twelve from direction/14, and the PM's catering chore from
  // direction/28, slice 3a.
  test("are thirteen, each from its own trade, with its own id", () => {
    expect(CHORES).toHaveLength(13);
    expect(new Set(CHORES.map((one) => one.trade)).size).toBe(13);
    expect(new Set(CHORES.map((one) => one.id)).size).toBe(13);
  });

  test("each says what the work is, then answers about the normal run, then says the picture is right", () => {
    for (const chore of CHORES) {
      expect(chore.lines.length, chore.id).toBeGreaterThanOrEqual(3);
      expect(chore.lines.at(-1), chore.id).toBe(RIGHT);
      for (const line of chore.lines) {
        expect(line, chore.id).not.toMatch(/[—;]/);
      }
    }
  });

  test("the three recorded talks are run with the lines they were recorded with", () => {
    for (const recording of RECORDINGS) {
      const chore = CHORES.find((one) => one.id === recording.id);
      expect(chore?.lines).toEqual(recording.turns.map((one) => one.visitor));
    }
  });

  test("one more talk is off the subject, for the chat to turn down", () => {
    expect(OFF_SUBJECT.offSubject).toBe(true);
    expect(OFF_SUBJECT.lines).toHaveLength(1);
  });
});
