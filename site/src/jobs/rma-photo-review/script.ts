// RMA photo review, as a script: who is on stage, and what happens. A
// suggested scene from the storyboard in direction/02. He has not
// described this job yet. The shared kit and verbs are in src/kit/. Its
// own objects and verbs are in this folder. src/kit/KitScene.astro draws
// it, with this folder's drawings.
//
// Sample data only. No real customer, part, store, or brand. The three
// photos are a count the visitor can see.

import type { Script } from "../../kit/script";
import type { RmaBeat } from "./verbs";

/** The job's id, the one the site already uses for it in build-items.ts. */
export const JOB_ID = "rma-photo-review";

export const script = {
  job: "photos",
  notice: "Scripted demo with sample data. Not a real return.",
  end: "Done. This is a demo, so no real return was checked.",
  lightEachBeat: true,
  // The chutes' signs, and what the agent asks the customer.
  words: {
    approve: "Approve",
    deny: "Deny",
    person: "Ask a person",
    ask: "Please send that one again.",
  },
  cast: [
    { id: "phone", object: "customer-phone", label: "Customer" },
    { id: "agent", object: "robot-bench", label: "The agent" },
    { id: "rules", object: "rule-book", label: "Return rules" },
    { id: "chutes", object: "chutes", label: "The decision" },
    { id: "printer", object: "label-printer", label: "Note printer" },
  ],
  beats: [
    {
      id: "photos",
      title: "Photos come in",
      caption: "A customer sends photos of a returned part.",
      verb: "arrive",
      at: "agent",
      from: "phone",
      form: "photos",
      tape: ["Photos in."],
    },
    {
      id: "look",
      title: "Look at each photo",
      caption: "The agent looks at each photo.",
      verb: "inspect",
      at: "agent",
      find: 3,
      tape: ["Mark found on one photo."],
    },
    {
      id: "rules",
      title: "Check the rules",
      caption: "It checks them against the return rules.",
      verb: "consult",
      at: "rules",
      from: "agent",
      tape: ["Return rules met."],
    },
    {
      id: "decide",
      title: "Decide",
      caption: "It decides.",
      verb: "send",
      at: "chutes",
      from: "agent",
      way: "approve",
      tape: ["Approved."],
    },
    {
      id: "tell",
      title: "Tell the customer",
      caption: "It writes the note and tells the customer.",
      verb: "notify",
      at: "phone",
      from: "printer",
      form: "note",
      back: "reply",
      tape: ["Note printed. Customer told."],
    },
  ],
  troubles: [
    {
      id: "blurry-photo",
      label: "A blurry photo",
      from: "photos",
      beats: [
        {
          caption: "One of the photos comes in blurry.",
          verb: "arrive",
          at: "agent",
          from: "phone",
          form: "photos",
          missing: 2,
          tape: ["Photos in. One is blurry."],
        },
        {
          caption: "The agent holds it up and shakes its head.",
          verb: "inspect",
          at: "agent",
          missing: 2,
          tape: ["Blurry photo. Not used."],
        },
        {
          caption: "It asks for a better photo. It does not guess.",
          verb: "notify",
          at: "phone",
          from: "agent",
          back: "ask",
          tape: ["Asked for a new photo."],
        },
      ],
    },
    {
      id: "not-sure",
      label: "Not sure",
      from: "rules",
      beats: [
        {
          caption: "One rule does not fit these photos.",
          verb: "consult",
          at: "rules",
          from: "agent",
          missing: 3,
          tape: ["One rule is unclear."],
        },
        {
          caption: "When it is not sure, a person decides.",
          verb: "send",
          at: "chutes",
          from: "agent",
          way: "person",
          tape: ["Sent to a person."],
        },
      ],
    },
  ],
} as const satisfies Script<RmaBeat>;
