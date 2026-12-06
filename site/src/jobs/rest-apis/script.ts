// REST APIs for ERP and order management, as a script: who is on stage,
// and what happens. A suggested scene from the storyboard in direction/02.
// He has not described this job yet. The shared kit and verbs are in
// src/kit/. Its own objects and verbs are in this folder.
// src/kit/KitScene.astro draws it, with this folder's drawings.
//
// This job has no AI in it, so it has no robot. Sample data only. No real
// store, ERP, or order system, and no number.

import type { Script } from "../../kit/script";
import type { RestBeat } from "./verbs";

/** The job's id, the one the site already uses for it in build-items.ts. */
export const JOB_ID = "rest-apis";

export const script = {
  job: "parcel",
  notice: "Scripted demo with sample data. Not a real store or ERP.",
  end: "Done. This is a demo, so no order was placed.",
  lightEachBeat: true,
  // The stamp on the twin, and the card that says why an order is turned back.
  words: { seen: "Seen", reason: "Missing: address" },
  cast: [
    { id: "store", object: "cart-store", label: "The store" },
    { id: "gate", object: "api-gate", label: "The API" },
    { id: "erp", object: "erp-cabinet", label: "The ERP" },
    { id: "antenna", object: "antenna", label: "Antenna" },
    { id: "warehouse", object: "warehouse-building", label: "Warehouse" },
    { id: "accounts", object: "office", label: "Accounts" },
  ],
  beats: [
    {
      id: "order",
      title: "Send an order",
      caption: "A storefront sends an order.",
      verb: "deliver",
      at: "gate",
      from: "store",
      form: "parcel",
      tape: ["Order in from the store."],
    },
    {
      id: "shape",
      title: "Check its shape",
      caption: "The API checks its shape.",
      verb: "fit",
      at: "gate",
      tape: ["Shape checked. Let in."],
    },
    {
      id: "again",
      title: "The same order again",
      caption: "The same order arrives again.",
      verb: "stamp",
      at: "gate",
      from: "store",
      tape: ["Seen before. Same receipt sent back."],
    },
    {
      id: "write",
      title: "Write it to the ERP",
      caption: "It writes the order to the ERP.",
      verb: "deliver",
      at: "erp",
      from: "gate",
      tape: ["Order written to the ERP."],
    },
    {
      id: "word",
      title: "Send word on",
      caption: "It sends word on.",
      verb: "broadcast",
      at: "antenna",
      from: "erp",
      to: ["warehouse", "accounts"],
      tape: ["Warehouse and accounts told."],
    },
  ],
  troubles: [
    {
      id: "wrong-shape",
      label: "The wrong shape",
      from: "order",
      beats: [
        {
          caption: "An order comes in with a field left out.",
          verb: "deliver",
          at: "gate",
          from: "store",
          form: "notched",
          tape: ["Order in. A field is missing."],
        },
        {
          caption: "It does not fit the shape.",
          verb: "fit",
          at: "gate",
          tape: ["Shape check failed."],
        },
        {
          caption: "A bad request is turned back at the door, with the reason.",
          verb: "refuse",
          at: "gate",
          from: "store",
          form: "card",
          tape: ["Turned back: missing address."],
        },
      ],
    },
    {
      id: "slow-erp",
      label: "The ERP is slow",
      from: "write",
      goOn: "word",
      beats: [
        {
          caption: "The ERP is slow to answer.",
          verb: "wait",
          at: "erp",
          tape: ["ERP slow. Order waits in the tray."],
        },
        {
          caption: "The order waits its turn, then goes in.",
          verb: "deliver",
          at: "erp",
          tape: ["ERP back. Order written."],
        },
      ],
    },
  ],
} as const satisfies Script<RestBeat>;
