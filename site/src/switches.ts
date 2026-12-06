// The switches for new things on the page. Each new thing that changes a
// page reads its switch from here. Set one to false, and that thing is
// off, without unpicking the rest. Each pull request that adds a thing
// adds its switch to this file, with a line on what it turns on. A job
// drawn from the kit has its switch in its own folder instead: "on" in
// src/jobs/<id>/job.ts.

export const SWITCHES: Record<string, boolean> = {
  // A watcher over the line, and "Make it fail": the EHR gives no answer,
  // and the alert goes out on Slack, email, and text.
  failingRun: true,
  // Watch and Code on the screen: the run as code, from a real sample
  // project, with a mark that follows the step.
  codeView: true,
  // The robot as the face of the site: its eyes follow the pointer on the
  // title card and the badge, the 404 page shows it with an empty folder,
  // the tab icon is its head, and it nods at the end of a run and wipes
  // its brow after a trouble.
  robotFace: true,
};

/** Whether a new thing is on. A switch that is not in the file is off. */
export const isOn = (name: string): boolean =>
  Object.hasOwn(SWITCHES, name) && SWITCHES[name];
