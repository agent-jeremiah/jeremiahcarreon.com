// The prior authorization demo: its steps and its sample data. The flow
// is the owner's description, given on 5 December 2026. It is scripted.
// Every value is invented, and it is not the flow of any real system.

export interface Field {
  key: string;
  label: string;
  value: string;
  /** True when the flow keeps it for the draft. */
  keep: boolean;
}

export interface Step {
  id: string;
  title: string;
  caption: string;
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
    { key: "diagnosis", label: "Diagnosis code", value: "M54.50", keep: true },
    { key: "procedure", label: "Procedure code", value: "72148", keep: true },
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
        "The flow keeps the fields a prior authorization needs, and leaves the rest.",
    },
    {
      id: "pass",
      title: "Pass them on",
      caption: "The fields go to the next step, which writes the draft.",
    },
    {
      id: "draft",
      title: "A new draft",
      caption: "A prior authorization draft, filled in, for a person to check.",
    },
  ] satisfies Step[],
  actions: ["Print", "Fax", "Retry"],
};

/** The request the flow sends to the EHR. */
export const request = `GET /Patient/${demo.patient.id}`;

/** The fields the flow keeps, in the record's order. */
export const picked = demo.record.filter((field) => field.keep);

/** The lines of the draft: each kept field, with its value. */
export const draftLines = picked.map((field) => ({
  label: field.label,
  value: field.value,
}));
