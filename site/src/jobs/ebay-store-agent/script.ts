// The eBay store agent, as a script: who is on stage, and what happens.
// A suggested scene from the storyboard in direction/02. He has not
// described this job yet. The shared kit and verbs are in src/kit/. Its
// own objects and verbs are in this folder. src/kit/KitScene.astro draws
// it, with this folder's drawings.
//
// Sample data only. No real store, marketplace, buyer, or brand. The
// boxes on the shelf and in the window are a count the visitor can see.

import type { Script } from "../../kit/script";
import type { EbayBeat } from "./verbs";

/** The job's id, the one the site already uses for it in build-items.ts. */
export const JOB_ID = "ebay-store-agent";

export const script = {
  job: "ticket",
  notice: "Scripted demo with sample data. Not a real store.",
  end: "Done. This is a demo, so nothing was sold.",
  lightEachBeat: true,
  // The second ticket's bubble, and the sign in the store's window.
  words: { "sold-out": "Sold out", sign: "Sold out" },
  cast: [
    { id: "store", object: "storefront", label: "The store" },
    { id: "shelf", object: "shelf", label: "The shelf" },
    { id: "agent", object: "robot-counter", label: "The agent" },
    { id: "printer", object: "label-printer", label: "Printer" },
    { id: "out", object: "conveyor", label: "Out" },
    { id: "person", object: "person-desk", label: "A person" },
  ],
  beats: [
    {
      id: "order",
      title: "An order comes in",
      caption: "An order comes in.",
      verb: "produce",
      at: "store",
      form: "ticket",
      tape: ["Order in."],
    },
    {
      id: "shelf",
      title: "Check the shelf",
      caption: "The agent checks the shelf.",
      verb: "pick",
      at: "agent",
      from: "shelf",
      form: "parcel",
      tape: ["Took a box off the shelf."],
    },
    {
      id: "pack",
      title: "Label and pack",
      caption: "It prints the label and packs the box.",
      verb: "send",
      at: "printer",
      way: "out",
      tape: ["Label printed. Box packed."],
    },
    {
      id: "listing",
      title: "Update the listing",
      caption: "It updates the listing.",
      verb: "deliver",
      at: "store",
      from: "agent",
      form: "pulse",
      take: 1,
      tape: ["Listing updated."],
    },
    {
      id: "question",
      title: "Answer a buyer",
      caption: "A buyer asks a question. It drafts the reply.",
      verb: "reply",
      at: "agent",
      from: "store",
      form: "bubble",
      back: "reply",
      tape: ["Reply drafted."],
    },
    {
      id: "refund",
      title: "A refund comes in",
      caption: "A refund comes in. Money decisions wait for a person.",
      verb: "ask",
      at: "person",
      from: "store",
      via: "agent",
      form: "refund",
      tape: ["Refund sent to a person."],
    },
  ],
  troubles: [
    {
      id: "two-buyers",
      label: "Two buyers, one box",
      from: "order",
      beats: [
        {
          caption: "Two buyers order the last box.",
          verb: "produce",
          at: "store",
          form: "ticket",
          twice: true,
          left: 1,
          tape: ["Two orders, one box."],
        },
        {
          caption: "One order gets it.",
          verb: "pick",
          at: "agent",
          from: "shelf",
          form: "parcel",
          tape: ["Sold to the first order."],
        },
        {
          caption: "The last one sells once.",
          verb: "refuse",
          at: "store",
          tape: ["Second order: sold out."],
        },
      ],
    },
  ],
} as const satisfies Script<EbayBeat>;
