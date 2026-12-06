// REST APIs for ERP and order management: a job drawn from the kit, in its
// own folder. The build finds this file by itself, in src/kit/folders.ts.
// It is safe for the browser: the page loads it, and only on this job's
// own page.
//
// To drop this job, delete this folder.

import type { KitJob } from "../../kit/script";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";
import { VERBS, type RestBeat } from "./verbs";

const job: KitJob<RestBeat> = {
  id: JOB_ID,
  // Its switch: its page plays its scene, drawn from the kit, in place of
  // "Scene coming". A suggested scene. He has not described it.
  on: true,
  script,
  objects: OBJECTS,
  kinds: KINDS,
  verbs: VERBS,
  // Its link preview picture: the order fits the API's cut-out, and the
  // arm lifts.
  preview: "shape",
};

export default job;
