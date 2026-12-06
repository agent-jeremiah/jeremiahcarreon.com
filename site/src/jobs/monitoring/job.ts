// Monitoring and observability: a job drawn from the kit, in its own
// folder. The build finds this file by itself, in src/kit/folders.ts. It
// is safe for the browser: the page loads it, and only on this job's own
// page.
//
// To drop this job, delete this folder.

import type { KitJob } from "../../kit/script";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";
import { VERBS, type MonitoringBeat } from "./verbs";

const job: KitJob<MonitoringBeat> = {
  id: JOB_ID,
  // Its switch: its page plays its scene, drawn from the kit, in place of
  // "being drawn". A suggested scene. He has not described it.
  on: true,
  script,
  objects: OBJECTS,
  kinds: KINDS,
  verbs: VERBS,
  // One line on what each of its own verbs shows, for a visitor's agent.
  lines: {
    report:
      "Each service sends a pulse down its wire to its dial, and the graph draws. With from: the rack. With wire: the one the job runs. With form: its form.",
    exceed:
      "One service's pulse runs to its dial, which swings into the red, and its light goes red. With from: the rack. With wire: which one. With form: the alarm.",
    take: "The alert's devices leave, and the job crosses to the on-call phone, which buzzes. A hand taps it, and the beacon goes amber. With form: the job's form.",
    find: "The job crosses to the dashboard, which gives way to the log strip, and the line with the cause lights. With from: where the job comes out.",
    clear:
      "The log rolls away, the dial swings back, and the job runs its wire home. The light and then the beacon go green. With from: the rack. With wire: which one.",
    alert:
      "Unlike the shared alert, no job is stuck. The camera pulls back, the beacon turns red, bolts fly to each device, and the job swells. There is no second alert.",
  },
  // Its link preview picture: the beacon turns red, and the bolts reach
  // the devices.
  preview: "alert",
};

export default job;
