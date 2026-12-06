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
  // One line on what each of its own verbs shows, for a visitor's agent.
  lines: {
    fit: "The order is held up to the API gate's cut-out. If its form fits, the arm lifts and it hops over. If not, it bumps back, shakes, and the cut-out goes red.",
    broadcast:
      "The job leaves as a pulse, goes up to the antenna, and splits to the stations named, which light. With from: where it leaves. With to: one or two stations.",
    deliver:
      "Like the shared deliver, but with form, sent next door, the shot holds both stations all the way. With from: the sender. With take: stock that goes.",
    stamp:
      "Unlike the shared stamp, at the gate a twin order comes out, the stamp arm marks it Seen, and the same receipt goes back. With from: the store.",
    wait: "Unlike the shared wait, at the ERP the order goes into the tray, the red light comes on, and the tray's clock runs.",
    refuse:
      "Unlike the shared refuse, at the gate the barrier arm tugs and stays down, and the order goes back. With from: where it goes. With form: the card that says why.",
  },
  // Its link preview picture: the order fits the API's cut-out, and the
  // arm lifts.
  preview: "shape",
};

export default job;
