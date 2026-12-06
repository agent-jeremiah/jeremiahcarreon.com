import { describe, expect, test } from "vitest";
import {
  changeCaption,
  changeOf,
  LEAST_WORDS,
  panned,
  plateGrowth,
} from "./create-change";

const cast = [
  { id: "desk", object: "front-desk", label: "Front desk" },
  { id: "records", object: "cabinet", label: "Patient records" },
  { id: "agent", object: "robot", label: "The agent" },
];
const beats = [
  {
    id: "start",
    title: "Start",
    caption: "It starts.",
    verb: "press",
    at: "desk",
  },
  {
    id: "find",
    title: "Find",
    caption: "It finds.",
    verb: "deliver",
    at: "records",
  },
  {
    id: "pick",
    title: "Pick",
    caption: "It picks.",
    verb: "pick",
    at: "agent",
  },
];
const before = { cast, beats };

describe("what changed between two scripts", () => {
  test("a new station is added, by its label", () => {
    const after = {
      cast: [...cast, { id: "out", object: "way-out", label: "Fax" }],
      beats,
    };
    expect(changeOf(before, after)).toEqual({
      kind: "added",
      id: "out",
      label: "Fax",
    });
  });

  test("a station that keeps its id but is drawn by another object is new", () => {
    const after = {
      cast: [cast[0], { ...cast[1], object: "writing-desk" }, cast[2]],
      beats,
    };
    expect(changeOf(before, after)).toEqual({
      kind: "added",
      id: "records",
      label: "Patient records",
    });
  });

  test("a station with a new label is changed", () => {
    const after = {
      cast: [cast[0], { ...cast[1], label: "Chart system" }, cast[2]],
      beats,
    };
    expect(changeOf(before, after)).toEqual({
      kind: "changed",
      id: "records",
      label: "Chart system",
    });
  });

  test("a step that changed names the station it happens at", () => {
    const after = {
      cast,
      beats: [beats[0], { ...beats[1], caption: "It looks it up." }, beats[2]],
    };
    expect(changeOf(before, after)).toEqual({
      kind: "changed",
      id: "records",
      label: "Patient records",
    });
    const added = {
      cast,
      beats: [
        ...beats,
        {
          id: "ask",
          title: "Ask",
          caption: "It asks.",
          verb: "ask",
          at: "agent",
        },
      ],
    };
    expect(changeOf(before, added)).toEqual({
      kind: "changed",
      id: "agent",
      label: "The agent",
    });
  });

  test("a new trouble names the station its first beat happens at", () => {
    const after = {
      ...before,
      troubles: [
        {
          id: "fp-read-down",
          label: "Records don't answer",
          from: "find",
          beats: [{ caption: "No answer.", verb: "wait", at: "records" }],
        },
      ],
    };
    expect(changeOf(before, after)).toEqual({
      kind: "changed",
      id: "records",
      label: "Patient records",
    });
  });

  test("the same script again, or none before, changes nothing", () => {
    expect(changeOf(before, structuredClone(before))).toBeUndefined();
    expect(changeOf(null, before)).toBeUndefined();
  });
});

describe("the caption that says what changed", () => {
  const added = { kind: "added", id: "out", label: "Fax" } as const;
  const changed = {
    kind: "changed",
    id: "records",
    label: "Patient records",
  } as const;

  // Direction/20, fix B: the model sends the change's caption, in the
  // visitor's words. Code falls back only when there is none.
  test("the line the chat sent with its change comes first, as it is", () => {
    expect(
      changeCaption(
        "I added the fax at the end. How do the letters go out today?",
        added,
        "  Now the letters go out by fax ",
      ),
    ).toBe("Now the letters go out by fax");
    expect(changeCaption("", added, "")).toBe("Added: Fax");
    expect(changeCaption("", added, "   ")).toBe("Added: Fax");
  });

  test("the chat's own first sentence, when it has said one", () => {
    expect(
      changeCaption(
        "I added the fax at the end. How do the letters go out today?",
        added,
      ),
    ).toBe("I added the fax at the end.");
  });

  test("a first sentence too short to say anything takes the next one with it", () => {
    // The owner's example, from direction/18.
    expect(
      changeCaption(
        "Added. An order over 500 dollars now waits for a manager before it goes in. Who is the manager?",
        added,
      ),
    ).toBe(
      "Added. An order over 500 dollars now waits for a manager before it goes in.",
    );
    expect(LEAST_WORDS).toBe(4);
  });

  test("with no whole sentence yet, it names the station", () => {
    expect(changeCaption("", added)).toBe("Added: Fax");
    expect(changeCaption("I added the fax", added)).toBe("Added: Fax");
    expect(changeCaption("   ", changed)).toBe("Changed: Patient records");
  });

  test("a question is not a change, so it names the station", () => {
    expect(changeCaption("Who signs the letter? It goes by fax.", added)).toBe(
      "Added: Fax",
    );
  });

  test("with nothing changed and nothing said, there is no caption", () => {
    expect(changeCaption("", undefined)).toBe("");
    expect(changeCaption("I tidied the picture.", undefined)).toBe(
      "I tidied the picture.",
    );
  });
});

describe("the name plates in a wide shot", () => {
  test("they grow until their words are at least 14 pixels tall", () => {
    // A name is 33 units tall. At 0.3 pixels a unit it is under 10.
    expect(33 * 0.3 * plateGrowth(0.3, 0.667)).toBeCloseTo(14, 5);
    expect(plateGrowth(0.3, 0.667)).toBeGreaterThan(0.667);
  });

  test("they never shrink below the size the kit gives them", () => {
    expect(plateGrowth(2, 0.667)).toBe(0.667);
    expect(plateGrowth(2, 1)).toBe(1);
  });
});

describe("the wide shot on a phone, slid sideways", () => {
  const strip = { left: 0, right: 2400 };

  test("a finger moves the shot the other way, in the drawing's units", () => {
    // 100 pixels at 0.5 pixels a unit is 200 units.
    expect(panned(1200, 100, 0.5, 700, strip)).toBe(1000);
    expect(panned(1200, -100, 0.5, 700, strip)).toBe(1400);
  });

  test("it stops at either end of the cast", () => {
    expect(panned(500, 1000, 0.5, 700, strip)).toBe(350);
    expect(panned(2000, -1000, 0.5, 700, strip)).toBe(2050);
  });

  test("a cast narrower than the shot stays in the middle", () => {
    expect(panned(300, 200, 0.5, 700, { left: 0, right: 600 })).toBe(300);
  });
});
