// SQL reporting: a job drawn from the kit, in its own folder. The build
// finds this file by itself, in src/kit/folders.ts. It is safe for the
// browser: the page loads it, and only on this job's own page.
//
// To drop this job, delete this folder.

import type { KitJob } from "../../kit/script";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";
import { VERBS } from "./verbs";

const job: KitJob = {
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
    fold: "The job folds flat where it is and opens in a new form. A query card shows its lines one by one. With form: the new form.",
    answer:
      "The query drops into the database, unless it is in already. The database works, and the answer comes out of a drawer. With form: the answer's form.",
    add: "A hand brings a tab to the database on an arc and presses it onto a drawer. The red light goes out, and the hand goes.",
    fill: "Unlike the shared fill, at the easel the table's rows lift off one by one and stand up as the chart's bars. With from: the station framed with it.",
    send: "Unlike the shared send, with from and no way, the calendar's page turns, then the chart lifts off the easel and flies off. With form: the form it flies in.",
    wait: "Unlike the shared wait, at the database the query drops into the slot, a red light comes on, and the lights crawl down each drawer.",
  },
  // Its link preview picture: the table's rows stand up into bars on the
  // easel.
  preview: "chart",
};

export default job;
