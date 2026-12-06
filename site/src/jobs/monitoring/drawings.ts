// Monitoring and observability's drawings, for the build only: the browser
// never loads this file. src/kit/KitScene.astro draws each of its own
// objects with these, and the job as a heartbeat. It has the big beacon,
// with an amber light, and an alert whose bolts start at that beacon's
// lamp. Its look is in job.css.

import type { AstroComponentFactory } from "astro/runtime/server/index.js";
import "./job.css";

// The drawings in this folder, by file. Found this way, they keep their
// type for the linter, which can't read an .astro file.
const files = import.meta.glob<AstroComponentFactory>("./*.astro", {
  eager: true,
  import: "default",
});
const drawing = (name: string): AstroComponentFactory => {
  const path = `./${name}.astro`;
  if (!Object.hasOwn(files, path)) throw new Error(`No drawing ${name}.`);
  return files[path];
};

/** Its own objects' drawings, by their names in its kit. */
export const objects = {
  "service-rack": drawing("ServiceRack"),
  "dashboard-wall": drawing("DashboardWall"),
  "on-call-phone": drawing("OnCallPhone"),
};

/** The job itself, in its kind's forms: the heartbeat. */
export const job = drawing("PulseJob");

/** The big beacon, in place of the shared one. */
export const beacon = drawing("BigBeacon");

/** The alert, with its bolts from the big beacon's lamp. */
export const alert = drawing("BigAlert");
