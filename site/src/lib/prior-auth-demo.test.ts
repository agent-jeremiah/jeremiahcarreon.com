import { describe, expect, test } from "vitest";
import {
  EMAIL,
  PHONE,
  POSTAL,
  STREET,
  TEN_DIGITS,
} from "../../tests/private-shapes";
import { demo, picked, request } from "./prior-auth-demo";

// The prior authorization demo is a scripted animation. Its steps and its
// sample data live in one file, so the page, its plain list, and these
// tests can't drift apart.
//
// A prior authorization is a letter to the health plan. The owner's words,
// on 5 December 2026: it "states why this drug needs to be prescribed",
// for an off-label use, with "the steps that they did before going to
// this medication", how they "hadn't worked", and that this is "the last
// progression for this patient's care".

describe("the prior authorization demo", () => {
  test("has seven steps on the stage, in the order of the flow, and a person signs before it is sent", () => {
    expect(demo.steps.map((step) => step.id)).toEqual([
      "press",
      "request",
      "answer",
      "pick",
      "letter",
      "sign",
      "send",
    ]);
    expect(demo.steps.map((step) => step.title)).toEqual([
      "Press the button",
      "Ask the EHR",
      "The record comes back",
      "Pick the fields",
      "Draft the letter",
      "A person signs",
      "Send it",
    ]);
    expect(demo.steps.map((step) => step.caption)).toEqual([
      "Staff clicks one button.",
      "The request goes to the EHR.",
      "The patient record comes back.",
      "The agent picks the fields the letter needs.",
      "It drafts the letter to the health plan.",
      "A person reads it and signs.",
      "The letter goes out by mail, fax, or email.",
    ]);
  });

  test("ends by saying nothing was sent", () => {
    expect(demo.end).toBe("Done. This is a demo, so nothing was sent.");
  });

  test("says on screen that it is scripted, with sample data, and not any real system", () => {
    expect(demo.notice).toMatch(/scripted/i);
    expect(demo.notice).toMatch(/sample data/i);
    expect(demo.notice).toMatch(/not the flow of any real system/i);
  });

  test("asks the EHR for the sample patient by its ID", () => {
    expect(request).toBe(`GET /Patient/${demo.patient.id}`);
  });

  test("picks the patient's details and what was tried first, and leaves some fields out", () => {
    const keys = demo.record.map((field) => field.key);
    for (const field of picked) expect(keys).toContain(field.key);
    expect(picked.map((field) => field.key)).toEqual([
      "name",
      "birthDate",
      "memberId",
      "payer",
      "diagnosis",
      "medication",
      "history",
    ]);
    expect(picked.length).toBeLessThan(demo.record.length);
  });

  test("the letter is to the health plan, about the patient, in three parts", () => {
    const payer = demo.record.find((field) => field.key === "payer")?.value;
    const name = demo.record.find((field) => field.key === "name")?.value;
    expect(demo.letter.to).toContain(payer);
    expect(demo.letter.re).toContain(name);
    expect(demo.letter.parts.map((part) => part.field)).toEqual([
      "medication",
      "history",
      "diagnosis",
    ]);
  });

  test("the letter asks for a medication for an off-label use, says what was tried first and did not work, and says why it is the next step", () => {
    const [ask, tried, why] = demo.letter.parts.map((part) => part.text);
    expect(ask).toMatch(/Medication A/);
    expect(ask).toMatch(/off-label/);
    expect(tried).toMatch(/Medication B and Medication C were tried first/);
    expect(tried).toMatch(/Neither worked/);
    expect(why).toMatch(/next step in .* care/);
  });

  test("ends with three ways to send the letter", () => {
    expect(demo.sends.map((send) => send.label)).toEqual([
      "Mail",
      "Fax",
      "Email",
    ]);
  });

  test("uses made-up names for every medication, condition, and plan, and no real code", () => {
    const text = JSON.stringify(demo);
    const medicines = text.match(/Medication [A-Z]\b/g) ?? [];
    expect(medicines.length).toBeGreaterThan(0);
    expect(text).toMatch(/Condition X/);
    // No diagnosis code in the shape of ICD-10, and no five-digit
    // procedure code.
    expect(text).not.toMatch(/\b[A-Z]\d{2}\.\d{1,4}\b/);
    expect(text).not.toMatch(/(?<![\d-])\d{5}(?![\d-])/);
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
