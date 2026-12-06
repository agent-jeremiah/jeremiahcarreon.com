// The eBay store agent: a job drawn from the kit, in its own folder. The
// build finds this file by itself, in src/kit/folders.ts. It is safe for
// the browser: the page loads it, and only on this job's own page.
//
// To drop this job, delete this folder.

import type { KitJob } from "../../kit/script";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";
import { VERBS, type EbayBeat } from "./verbs";

const job: KitJob<EbayBeat> = {
  id: JOB_ID,
  // Its switch: its page plays its scene, drawn from the kit, in place of
  // "Scene coming". A suggested scene. He has not described it.
  on: true,
  script,
  objects: OBJECTS,
  kinds: KINDS,
  verbs: VERBS,
  // One line on what each of its own verbs shows, for a visitor's agent.
  lines: {
    reply:
      "The agent reads a message from a station, turns it into a reply, and sends it back. With from: the station. With form: the message. With back: the reply.",
    pick: "Unlike the shared pick, a box on the shelf lights and crosses to the agent, and the job becomes that box. With from: the shelf. With form: its new form.",
    send: "Unlike the shared send, the job stops at the printer, gets its label, and rides out on a belt. With way: the station it rides out on.",
    ask: "Unlike the shared ask, the job goes to the person's desk to be stamped. With via: it stops at the agent first. With from and form: it leaves there in that form.",
    refuse:
      "Unlike the shared refuse, at the store with no lock, the second order shakes and goes back with Sold out, and the window's last boxes go.",
  },
  // Its link preview picture: the robot takes a box off the shelf.
  preview: "shelf",
};

export default job;
