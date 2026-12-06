import { describe, expect, test } from "vitest";
import {
  EMAIL,
  PHONE,
  POSTAL,
  STREET,
  TEN_DIGITS,
} from "../../tests/private-shapes";
import { demo, draftLines, picked, request } from "./prior-auth-demo";

// The prior authorization demo is a scripted animation. Its steps and its
// sample data live in one file, so the page, its plain list, and these
// tests can't drift apart.

describe("the prior authorization demo", () => {
  test("has seven steps, in the order of the flow", () => {
    expect(demo.steps.map((step) => step.id)).toEqual([
      "press",
      "request",
      "process",
      "answer",
      "pick",
      "pass",
      "draft",
    ]);
  });

  test("says on screen that it is scripted, with sample data, and not any real system", () => {
    expect(demo.notice).toMatch(/scripted/i);
    expect(demo.notice).toMatch(/sample data/i);
    expect(demo.notice).toMatch(/not the flow of any real system/i);
  });

  test("asks the EHR for the sample patient by its ID", () => {
    expect(request).toBe(`GET /Patient/${demo.patient.id}`);
  });

  test("picks fields the record holds, and leaves some out", () => {
    const keys = demo.record.map((field) => field.key);
    expect(picked.length).toBeGreaterThan(0);
    for (const field of picked) expect(keys).toContain(field.key);
    expect(picked.length).toBeLessThan(demo.record.length);
  });

  test("writes the draft from the picked fields, with the record's values, in order", () => {
    expect(draftLines).toEqual(
      picked.map((field) => ({ label: field.label, value: field.value })),
    );
  });

  test("ends with print, fax, and retry under the draft", () => {
    expect(demo.actions).toEqual(["Print", "Fax", "Retry"]);
  });

  // Routine.
  test("each step has a short title and one or two plain sentences", () => {
    for (const step of demo.steps) {
      expect(step.title.length, step.id).toBeLessThanOrEqual(30);
      expect(step.caption, step.id).toMatch(/^[A-Z][^;]{10,160}\.$/);
      expect(step.caption.includes(String.fromCharCode(0x2014)), step.id).toBe(
        false,
      );
    }
  });

  test("its sample data looks like no phone number, street, postal code, or email address", () => {
    const text = JSON.stringify(demo);
    for (const shape of [PHONE, TEN_DIGITS, STREET, POSTAL, EMAIL]) {
      expect(text, String(shape)).not.toMatch(shape);
    }
  });
});
