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
  // "Copy address" next to "Email me", on the pages that run a script.
  copyAddress: true,
  // Lines in About: the work I want and where I work from, in the words
  // of the site's data. When I am free shows once data states it.
  aboutFacts: true,
};

/** Whether a new thing is on. A switch that is not in the file is off. */
export const isOn = (name: string): boolean =>
  Object.hasOwn(SWITCHES, name) && SWITCHES[name];
