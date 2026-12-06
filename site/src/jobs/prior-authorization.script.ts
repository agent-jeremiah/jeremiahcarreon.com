// Prior authorization, as a script: who is on stage, and what happens.
// The storyboard is direction/01. The kit and the verbs are in
// src/kit/. The engine turns each beat into motion.

import type { Script } from "../kit/script";

export const script = {
  cast: [
    { id: "desk", object: "front-desk", label: "Front desk" },
    { id: "ehr", object: "cabinet", label: "The EHR" },
    { id: "agent", object: "robot", label: "The agent" },
    { id: "letter", object: "writing-desk", label: "The writing desk" },
    { id: "out", object: "way-out", label: "Mail, fax, or email" },
  ],
  values: [
    "Pat Example",
    "SAMPLE-0001",
    "Medication A",
    "Tried first: B and C",
  ],
  beats: [
    {
      id: "press",
      title: "Press the button",
      caption: "Staff clicks one button.",
      verb: "press",
      at: "desk",
      tape: ["Request made."],
    },
    {
      id: "request",
      title: "Ask the EHR",
      caption: "The request goes to the EHR.",
      verb: "deliver",
      at: "ehr",
      tape: ["Asked the EHR."],
    },
    {
      id: "answer",
      title: "The record comes back",
      caption: "The patient record comes back.",
      verb: "produce",
      at: "agent",
      from: "ehr",
      form: "record",
      tape: ["Got the record."],
    },
    {
      id: "pick",
      title: "Pick the fields",
      caption: "The agent picks the fields the letter needs.",
      verb: "pick",
      at: "agent",
      tape: ["Picked 4 fields."],
    },
    {
      id: "letter",
      title: "Draft the letter",
      caption: "It drafts the letter to the health plan.",
      verb: "fill",
      at: "letter",
      from: "agent",
      tape: ["Drafted the letter."],
    },
    {
      id: "sign",
      title: "A person signs",
      caption: "A person reads it and signs.",
      verb: "sign",
      at: "letter",
      tape: ["Signed by a person."],
    },
    {
      id: "send",
      title: "Send it",
      caption: "The letter goes out by mail, fax, or email.",
      verb: "send",
      at: "out",
      way: "mail",
      tape: ["Sent by mail."],
    },
  ],
  troubles: [
    // From direction/11: two troubles. The EHR is slow recovers on the
    // retry. The EHR is down fails again, tells a person, and stops. The
    // first beat of each lights the request step, where the EHR is asked.
    {
      id: "ehr-slow",
      label: "The EHR is slow",
      from: "request",
      goOn: "answer",
      beats: [
        {
          caption: "The EHR gives no answer.",
          verb: "wait",
          at: "ehr",
          code: "request",
          tape: ["No answer."],
        },
        {
          caption: "The watcher sees it and sends the alert.",
          verb: "alert",
          at: "ehr",
          code: "alert",
          tape: ["Alert sent: Slack, email, text."],
        },
        {
          caption: "It tries again, and the EHR answers.",
          verb: "retry",
          at: "ehr",
          code: "retry",
          tape: ["Tried again."],
        },
      ],
    },
    {
      id: "ehr-down",
      label: "The EHR is down",
      from: "request",
      beats: [
        {
          caption: "The EHR gives no answer.",
          verb: "wait",
          at: "ehr",
          code: "request",
          tape: ["No answer."],
        },
        {
          caption: "The watcher sees it and sends the alert.",
          verb: "alert",
          at: "ehr",
          code: "alert",
          tape: ["Alert sent: Slack, email, text."],
        },
        {
          caption: "It tries again. Still no answer.",
          verb: "retry",
          again: true,
          at: "ehr",
          code: "retry",
          tape: ["Tried again. No answer."],
        },
        {
          caption:
            "It stops and tells a person. It does not keep trying forever.",
          verb: "alert",
          again: true,
          at: "ehr",
          code: "ehr-down",
          tape: ["Stopped. A person was told."],
        },
      ],
    },
    {
      id: "sent-twice",
      label: "Sent twice",
      from: "press",
      goOn: "answer",
      beats: [
        {
          caption: "The same request arrives twice.",
          verb: "press",
          at: "desk",
          twice: true,
          code: "sent-twice",
          tape: ["Request made."],
        },
        {
          caption: "It is answered once.",
          verb: "stamp",
          at: "ehr",
          code: "sent-twice",
          tape: ["Same request again. Not run twice."],
        },
      ],
    },
    {
      id: "wrong-person",
      label: "The wrong person",
      from: "press",
      beats: [
        {
          caption: "This person may not send letters.",
          verb: "refuse",
          at: "desk",
          code: "wrong-person",
          tape: ["Refused: not allowed."],
        },
        {
          caption: "The platform says no. The agent is never asked.",
          verb: "look",
          at: "desk",
          from: "agent",
          code: "wrong-person",
        },
      ],
    },
    {
      id: "missing-field",
      label: "A field is missing",
      from: "pick",
      beats: [
        {
          caption: "A field is missing.",
          verb: "pick",
          at: "agent",
          missing: 3,
          code: "missing-field",
          tape: ["Missing: what was tried first."],
        },
        {
          caption: "It stops and asks a person. It does not guess.",
          verb: "ask",
          at: "agent",
          code: "missing-field",
          tape: ["Sent to a person."],
        },
      ],
    },
  ],
  ways: {
    mail: "Sent by mail.",
    fax: "Sent by fax.",
    email: "Sent by email.",
  },
} as const satisfies Script;
