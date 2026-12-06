// Real-time inventory sync across marketplaces: a job drawn from the kit,
// in its own folder. The build finds this file by itself, in
// src/kit/folders.ts. It is safe for the browser: the page loads it, and
// only on this job's own page.
//
// To drop this job, delete this folder.

import type { KitJob } from "../../kit/script";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";
import { VERBS, type InventoryBeat } from "./verbs";

const job: KitJob<InventoryBeat> = {
  id: JOB_ID,
  // Its switch: its page plays its scene, drawn from the kit, in place of
  // "This scene is being drawn." A suggested scene. He has not described
  // it.
  on: true,
  script,
  objects: OBJECTS,
  kinds: KINDS,
  verbs: VERBS,
  // One line on what each of its own verbs shows, for a visitor's agent.
  lines: {
    sell: "A marketplace's bell rings, and a ticket pops out of its door and arcs into the hub's slot. With from: the marketplace. With form: the ticket's form.",
    count:
      "The hub's gears turn a notch, and one box on the shelf lights, lifts, and leaves. With from: the shelf.",
    sync: "Pulses carry the new count out, each window loses a box, and the job waits at this door. With from: the hub. With to: other channels. With form: its form.",
    race: "Two hands reach for the last box, here and at the rival. This one wins, every count drops, and the rival shows Sold out. With rival: the other one.",
    wait: "Unlike the shared wait, the job bounces off a marketplace that is down and waits in the tray. With from: the one down. With starts: jump to that step.",
    retry:
      "Unlike the shared retry, the tray's arrow turns, the marketplace comes back up, and the job lands in it as it loses a box. With from: the tray.",
  },
  // Its link preview picture: three pulses leave the hub for the three
  // marketplaces.
  preview: "sync",
};

export default job;
