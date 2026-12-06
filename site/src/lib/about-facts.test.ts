import { describe, expect, test } from "vitest";
import { ABOUT_FACTS, factLines, NOT_GIVEN } from "./about-facts.ts";

describe("the three facts in the About section", () => {
  test("are the three I have not given yet, with no value in any", () => {
    expect(ABOUT_FACTS.map((fact) => fact.label)).toEqual([
      "Work I want",
      "Where I work from",
      "When I am free",
    ]);
    expect(ABOUT_FACTS.every((fact) => fact.value === undefined)).toBe(true);
  });

  test("show nothing at all with the switch off, given or not", () => {
    expect(factLines(ABOUT_FACTS, false)).toEqual([]);
    expect(
      factLines([{ label: "Work I want", value: "Some work." }], false),
    ).toEqual([]);
  });

  test("with the switch on, show each one empty until I give it, in words that read as empty", () => {
    expect(NOT_GIVEN).toBe("Not filled in yet.");
    expect(factLines(ABOUT_FACTS, true)).toEqual([
      { label: "Work I want", text: "Not filled in yet.", empty: true },
      { label: "Where I work from", text: "Not filled in yet.", empty: true },
      { label: "When I am free", text: "Not filled in yet.", empty: true },
    ]);
  });

  test("with the switch on, show my words once I give them, and a blank value still reads as empty", () => {
    expect(
      factLines(
        [
          { label: "A", value: "Given words." },
          { label: "B", value: "   " },
          { label: "C" },
        ],
        true,
      ),
    ).toEqual([
      { label: "A", text: "Given words.", empty: false },
      { label: "B", text: "Not filled in yet.", empty: true },
      { label: "C", text: "Not filled in yet.", empty: true },
    ]);
  });
});
