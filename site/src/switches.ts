// The switches for new things on the page. Each new thing that changes a
// page reads its switch from here. Set one to false, and that thing is
// off, without unpicking the rest. Each pull request that adds a thing
// adds its switch to this file, with a line on what it turns on.

export const SWITCHES: Record<string, boolean> = {
  // Build your own: the MCP server's address and a first prompt, under the
  // jobs list on the stage page. Pull request #70.
  buildYourOwn: true,
  // A second prompt in Build your own, to start from any job's blueprint
  // on the MCP server. Pull request on top of #70.
  blueprintPrompt: true,
  // A watcher over the line, and "Make it fail": the EHR gives no answer,
  // and the alert goes out on Slack, email, and text.
  failingRun: true,
  // Watch and Code on the screen: the run as code, from a real sample
  // project, with a mark that follows the step.
  codeView: true,
};

/** Whether a new thing is on. A switch that is not in the file is off. */
export const isOn = (name: string): boolean =>
  Object.hasOwn(SWITCHES, name) && SWITCHES[name];
