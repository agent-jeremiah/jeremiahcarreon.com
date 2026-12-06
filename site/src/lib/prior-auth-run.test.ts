import { describe, expect, test } from "vitest";
import { demo, picked } from "./prior-auth-demo";
import { NOTE_LIMIT, planRun } from "./prior-auth-run";

// After the draft, a visitor can add a short note and run the flow again
// from a named step. The demo is scripted: no model reads the note. A
// simple rule looks for the name of a field in it, and that field is set
// aside in the new draft.

const ids = (from: string, note = "") =>
  planRun(from, note).steps.map((step) => step.id);

describe("running the flow again", () => {
  test("from the first step runs all six", () => {
    expect(ids("press")).toEqual(demo.steps.map((step) => step.id));
  });

  test("from a named step runs that step and the ones after it", () => {
    expect(ids("pick")).toEqual(["pick", "letter", "sign", "send"]);
    expect(ids("send")).toEqual(["send"]);
  });

  test("from a step it does not know runs all six", () => {
    expect(ids("nowhere")).toEqual(demo.steps.map((step) => step.id));
  });

  test("with no note, sets nothing aside and keeps every picked field in the draft", () => {
    const run = planRun("pick", "");
    expect(run.note).toBe("");
    expect(run.setAside).toEqual([]);
    expect(run.lines.map((line) => line.label)).toEqual(
      picked.map((field) => field.label),
    );
    expect(run.lines.every((line) => !line.setAside)).toBe(true);
  });

  test.each([
    ["let's not focus on this diagnosis code", ["diagnosis"]],
    ["Leave out the CONDITION", ["diagnosis"]],
    ["skip what was tried and the member ID", ["memberId", "history"]],
    ["the health plan is wrong", ["payer"]],
    ["check the date of birth", ["birthDate"]],
    ["ask for another medication", ["medication"]],
    ["looks good", []],
  ])("the note %j sets aside %j", (note, keys) => {
    const run = planRun("pick", note);
    expect(run.setAside).toEqual(keys);
    for (const line of run.lines) {
      expect(line.setAside, line.label).toBe(keys.includes(line.key));
    }
  });

  test("a field set aside stays in the letter's data, marked, so a person sees what changed", () => {
    const run = planRun("pick", "not the diagnosis");
    expect(run.lines.find((line) => line.key === "diagnosis")).toMatchObject({
      label: "Diagnosis",
      value: "Condition X",
      setAside: true,
    });
  });

  test("a word inside another word is not a field's name", () => {
    expect(planRun("pick", "the planner said ok").setAside).toEqual([]);
    expect(planRun("pick", "membership is fine").setAside).toEqual([]);
    expect(planRun("pick", "medications in general").setAside).toEqual([]);
  });

  test("the note is trimmed, its spaces and line breaks made single spaces, and cut to the limit", () => {
    expect(planRun("pick", "  two\n\nlines  ").note).toBe("two lines");
    const long = "a".repeat(NOTE_LIMIT + 50);
    expect(planRun("pick", long).note).toHaveLength(NOTE_LIMIT);
    expect(NOTE_LIMIT).toBe(140);
  });

  test("the note is kept as text, whatever it holds", () => {
    const note = '<img src=x onerror="alert(1)">';
    expect(planRun("pick", note).note).toBe(note);
  });
});
