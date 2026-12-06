// Sales call analysis: a job drawn from the kit, in its own folder. The
// build finds this file by itself, in src/kit/folders.ts. It is safe for
// the browser: the page loads it, and only on this job's own page.
//
// To drop this job, delete this folder.

import type { KitJob } from "../../kit/script";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";
import { VERBS, type SalesBeat } from "./verbs";

const job: KitJob<SalesBeat> = {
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
    convert:
      "The recording drops into the agent's slot, and the job rises out in a new form. With from: lit too. With form: the new form. With missing: it has gaps.",
    check:
      "The agent reads the transcript against its clipboard. Each line lights in turn, and its item gets a check mark.",
    write:
      "The job folds onto the desk and opens in a new form, its parts building in turn. With form: that form. If the transcript had gaps, it is tagged low confidence.",
    ask: "Unlike the shared ask, at the agent's desk it stops and looks up, the kept recording pops up from the slot, and a person's hand lifts it away.",
  },
  // Its link preview picture: the robot ticks its clipboard as each line
  // lights.
  preview: "checklist",
};

export default job;
