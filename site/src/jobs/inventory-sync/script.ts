// Real-time inventory sync across marketplaces, as a script: who is on
// stage, and what happens. A suggested scene from the storyboard in
// direction/02. He has not described this job yet. The shared kit and
// verbs are in src/kit/. Its own objects and verbs are in this folder.
// src/kit/KitScene.astro draws it, with this folder's drawings.
//
// This job is automation with no AI in it, so it has no robot. A hub of
// gears does the work. Sample data only. No real marketplace, store, or
// brand: they are Marketplace A, B, and C. The boxes on the shelf and in
// the windows are a count the visitor can see.

import type { Script } from "../../kit/script";
import type { InventoryBeat } from "./verbs";

/** The job's id, the one the site already uses for it in build-items.ts. */
export const JOB_ID = "inventory-sync";

// Beats 4 to 6 play in the run, and again on their own in Break it.
const down = {
  caption: "One channel is down.",
  verb: "wait",
  at: "tray",
  from: "c",
  tape: ["C is down. Its update waits."],
} as const satisfies InventoryBeat;

const retry = {
  caption: "Its update waits and is tried again.",
  verb: "retry",
  at: "c",
  from: "tray",
  tape: ["Tried again. C is up to date."],
} as const satisfies InventoryBeat;

const last = {
  caption: "Nothing sells twice.",
  verb: "race",
  at: "a",
  rival: "b",
  tape: ["Last box sold once. B shows sold out."],
} as const satisfies InventoryBeat;

export const script = {
  job: "sale",
  notice: "Scripted demo with sample data. No real marketplace.",
  end: "Done. This is a demo, so no real stock moved.",
  lightEachBeat: true,
  // The sign in a window once its last box has gone.
  words: { "sold-out": "Sold out" },
  cast: [
    { id: "shelf", object: "count-shelf", label: "The shelf" },
    { id: "hub", object: "gear-hub", label: "The hub" },
    { id: "a", object: "marketplace-a", label: "Marketplace A" },
    { id: "b", object: "marketplace-b", label: "Marketplace B" },
    { id: "c", object: "marketplace-c", label: "Marketplace C" },
    { id: "tray", object: "waiting-tray", label: "Waiting tray" },
  ],
  beats: [
    {
      id: "sale",
      title: "A sale",
      caption: "Something sells on one marketplace.",
      verb: "sell",
      at: "hub",
      from: "a",
      form: "ticket",
      tape: ["Sold on Marketplace A."],
    },
    {
      id: "count",
      title: "The count drops",
      caption: "The count drops once, in one place.",
      verb: "count",
      at: "hub",
      from: "shelf",
      tape: ["Count dropped on the shelf."],
    },
    {
      id: "sync",
      title: "The count goes out",
      caption: "The new count goes out to every channel.",
      verb: "sync",
      at: "c",
      from: "hub",
      to: ["a", "b"],
      form: "pulse",
      tape: ["New count sent to A, B, and C."],
    },
    { id: "down", title: "A channel is down", ...down },
    { id: "retry", title: "Wait and try again", ...retry },
    { id: "last", title: "The last box", ...last },
  ],
  troubles: [
    {
      id: "channel-down",
      label: "One channel is down",
      // A trouble plays from a step. This one cuts at once to where beat
      // 4 starts, so beats 4 to 6 play on their own. Its first beat says
      // so, in starts.
      from: "sale",
      beats: [{ ...down, starts: "down" }, retry, last],
    },
  ],
} as const satisfies Script<InventoryBeat>;
