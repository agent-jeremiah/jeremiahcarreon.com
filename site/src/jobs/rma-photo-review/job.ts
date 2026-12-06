// RMA photo review: a job drawn from the kit, in its own folder. The
// build finds this file by itself, in src/kit/folders.ts. It is safe for
// the browser: the page loads it, and only on this job's own page.
//
// To drop this job, delete this folder.

import type { KitJob } from "../../kit/script";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";
import { VERBS, type RmaBeat } from "./verbs";

const job: KitJob<RmaBeat> = {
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
    arrive:
      "The customer's phone flashes, and the photos arc to the agent and fan out. With from: the sender. With form: its form. With missing: that photo is blurry.",
    inspect:
      "The agent passes its magnifying glass over each photo. With find: it rings the mark on that one. With missing: it holds that one up and shakes its head.",
    consult:
      "The rule book opens, and its lines get a tick one by one. With from: the station that turns to read. With missing: that line gets a question mark.",
    notify:
      "Word goes back to a station, such as a tick on the customer's phone. With from: the sender. With form: it prints the job first. With back: what goes back.",
    send: "Unlike the shared send, at the chutes the photos drop down a chute, which lights as the others dim. With way: the chute. With from: where they lie.",
  },
  // Its link preview picture: the robot passes its glass over the three
  // photos.
  preview: "look",
};

export default job;
