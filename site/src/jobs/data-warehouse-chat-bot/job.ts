// Data warehouse pipelines and a company chat bot: a job drawn from the
// kit, in its own folder. The build finds this file by itself, in
// src/kit/folders.ts. It is safe for the browser: the page loads it, and
// only on this job's own page.
//
// To drop this job, delete this folder.

import type { KitJob } from "../../kit/script";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";
import { VERBS, type WarehouseBeat } from "./verbs";

const job: KitJob<WarehouseBeat> = {
  id: JOB_ID,
  // Its switch: its page plays its scene, drawn from the kit, in place of
  // "This scene is being drawn". A suggested scene. He has not described
  // it.
  on: true,
  script,
  objects: OBJECTS,
  kinds: KINDS,
  verbs: VERBS,
  // One line on what each of its own verbs shows, for a visitor's agent.
  lines: {
    flow: "The source buildings' windows light, and a crate pops out of the hatch atop each pipe and rolls down to its end.",
    clean:
      "The crates line up on the wash arch's belt and ride through under the spray. Each takes the same clean shape as it passes the middle.",
    shelve:
      "The crates hop one after another into the warehouse, each onto its own shelf.",
    index:
      "A card lifts off each crate and drops into its drawer here. A thread draws from each drawer back to its shelf. With from: the warehouse.",
    chat: "The window shows a message, and the question leaves it and crosses to the chat bot, who watches it come. With from: the window. With says: the message.",
    cite: "Cards rise to the bot, and its answer goes to the window, tagged. With from: the catalog. With via: the bot. With take: cards, 0 for none. With says: reply.",
  },
  // Its link preview picture: the chat window shows the question, and the
  // answer with a tag for each source.
  preview: "answer",
};

export default job;
