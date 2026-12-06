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
  // Present mode: a Present button on the monitor's strip fills the screen
  // with the monitor, for a call. Direction/10, item 1.
  presentMode: true,
  // A link to an exact moment: the address names a step, a trouble, and a
  // view, and Copy link in the bar copies it. Direction/10, item 2.
  momentLink: true,
  // Logs, Deploy, and Build: three more tabs on the monitor, so the
  // screen shows all five parts of a blueprint. Direction/10, item 3.
  logsTab: true,
  deployTab: true,
  // Build moves "Build your own" onto the screen, so the block under the
  // page goes while it is on.
  buildTab: true,
  // Build your own: the MCP server's address and a first prompt, under the
  // jobs list on the stage page. Pull request #70.
  buildYourOwn: true,
  // A second prompt in Build your own, to start from any job's blueprint
  // on the MCP server. Pull request on top of #70.
  blueprintPrompt: true,
  // "Copy address" next to "Email me", on the pages that run a script.
  copyAddress: true,
  // Lines in About: the work I want and where I work from, in the words
  // of the site's data. When I am free shows once data states it.
  aboutFacts: true,
  // The blueprints page: each job, its five parts, and a mark where a
  // part is ready.
  blueprintsPage: true,
  // The robot as the face of the site: its eyes follow the pointer on the
  // title card and the badge, the 404 page shows it with an empty folder,
  // the tab icon is its head, and it nods at the end of a run and wipes
  // its brow after a trouble.
  robotFace: true,
  // /create: a chat draws a visitor's chore as a workflow on the stage,
  // and "Create your own time saving workflow" leads there from the home
  // page and each job's page. Direction/14, slice 1. Off, the page and
  // its drawings are not built, and nothing leads there.
  createPage: true,
};

/** Whether a new thing is on. A switch that is not in the file is off. */
export const isOn = (name: string): boolean =>
  Object.hasOwn(SWITCHES, name) && SWITCHES[name];
