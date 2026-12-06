import { describe, expect, test } from "vitest";
import { profile } from "../data/profile.ts";
import { resume } from "../data/resume.ts";
import { aboutFacts, factLines } from "./about-facts.ts";

describe("the facts in the About section", () => {
  test("take their words from the site's data, not from this file", () => {
    expect(
      aboutFacts({ terms: "Part time.", availability: "Open to travel" }),
    ).toEqual([
      { label: "Work I want", value: "Part time." },
      { label: "Where I work from", value: "Open to travel" },
      { label: "When I am free" },
    ]);
  });

  test("today read the terms from the profile and the availability from the resume", () => {
    expect(
      aboutFacts({
        terms: profile.terms,
        availability: resume.availability,
      }),
    ).toEqual([
      { label: "Work I want", value: "Full time or contract." },
      { label: "Where I work from", value: "Open to Remote / SoCal Hybrid" },
      { label: "When I am free" },
    ]);
  });

  test("when I am free has no source, so it has no value and is never guessed", () => {
    const facts = aboutFacts({ terms: "Any.", availability: "Any." });
    expect(facts.find((one) => one.label === "When I am free")).toEqual({
      label: "When I am free",
    });
  });

  test("a resume with no availability leaves that fact with no value", () => {
    expect(aboutFacts({ terms: "Any.", availability: undefined })[1]).toEqual({
      label: "Where I work from",
    });
  });
});

describe("the lines shown", () => {
  test("are none with the switch off", () => {
    expect(
      factLines([{ label: "Work I want", value: "Some work." }], false),
    ).toEqual([]);
  });

  test("with the switch on, are each fact that has a value, in order, and a fact with none is left out", () => {
    expect(
      factLines(
        [
          { label: "A", value: "Given words." },
          { label: "B", value: "   " },
          { label: "C" },
          { label: "D", value: "More words." },
        ],
        true,
      ),
    ).toEqual([
      { label: "A", text: "Given words." },
      { label: "D", text: "More words." },
    ]);
  });
});
