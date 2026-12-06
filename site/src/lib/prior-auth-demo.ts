// The prior authorization demo: its steps and its sample data. The flow
// is the owner's description, given on 5 December 2026. It is scripted.
// Every value is invented, and it is not the flow of any real system.
//
// A prior authorization is a letter to the health plan. In his words, it
// "states why this drug needs to be prescribed", here for an off-label
// use, with what was tried before and how it "hadn't worked". The names
// are made up: Medication A, B, and C, and Condition X. Nothing here is
// medical advice.

export interface Field {
  key: string;
  label: string;
  value: string;
  /** True when the flow keeps it for the letter. */
  keep: boolean;
}

export interface Step {
  id: string;
  title: string;
  caption: string;
}

export interface LetterPart {
  /** The field this part of the letter rests on. */
  field: string;
  text: string;
}

export const demo = {
  notice:
    "Scripted animation with sample data. Not the flow of any real system.",
  patient: { id: "1001" },
  record: [
    { key: "name", label: "Patient", value: "Pat Example", keep: true },
    {
      key: "birthDate",
      label: "Date of birth",
      value: "1970-01-01",
      keep: true,
    },
    { key: "memberId", label: "Member ID", value: "SAMPLE-0001", keep: true },
    {
      key: "payer",
      label: "Health plan",
      value: "Sample Health Plan",
      keep: true,
    },
    { key: "diagnosis", label: "Diagnosis", value: "Condition X", keep: true },
    {
      key: "medication",
      label: "Asked for",
      value: "Medication A, off-label",
      keep: true,
    },
    {
      key: "history",
      label: "Tried first",
      value: "Medication B, Medication C",
      keep: true,
    },
    { key: "address", label: "Address", value: "On file", keep: false },
    { key: "phone", label: "Phone", value: "On file", keep: false },
    { key: "lastVisit", label: "Last visit", value: "2026-11-02", keep: false },
  ] satisfies Field[],
  steps: [
    {
      id: "press",
      title: "Press the button",
      caption: "Someone on staff presses Draft prior authorization.",
    },
    {
      id: "request",
      title: "Ask the EHR",
      caption: "The flow sends a request for the patient to the EHR's API.",
    },
    {
      id: "process",
      title: "The EHR works",
      caption: "The EHR's server finds the patient's record.",
    },
    {
      id: "answer",
      title: "The answer comes back",
      caption: "The API answers with the whole record.",
    },
    {
      id: "pick",
      title: "Pick the fields",
      caption:
        "The flow keeps the patient's details and what was tried first, and leaves the rest.",
    },
    {
      id: "pass",
      title: "Pass them on",
      caption: "The fields go to the next step, which writes the letter.",
    },
    {
      id: "letter",
      title: "A new letter",
      caption:
        "A letter to the health plan, drafted for a person to check and sign.",
    },
  ] satisfies Step[],
  letter: {
    to: "Sample Health Plan, prior authorization review",
    re: "Pat Example, member SAMPLE-0001",
    parts: [
      {
        field: "medication",
        text: "We ask you to cover Medication A for Pat Example, for an off-label use.",
      },
      {
        field: "history",
        text: "Medication B and Medication C were tried first. Neither worked.",
      },
      {
        field: "diagnosis",
        text: "Medication A is the next step in the care of Condition X.",
      },
    ] satisfies LetterPart[],
  },
  sends: [
    { id: "mail", label: "Mail", done: "Mailed" },
    { id: "fax", label: "Fax", done: "Faxed" },
    { id: "email", label: "Email", done: "Emailed" },
  ],
};

/** The request the flow sends to the EHR. */
export const request = `GET /Patient/${demo.patient.id}`;

/** The fields the flow keeps, in the record's order. */
export const picked = demo.record.filter((field) => field.keep);
