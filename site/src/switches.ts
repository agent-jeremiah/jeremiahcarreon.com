// The switches for new things on the page. Each new thing that changes a
// page reads its switch from here. Set one to false, and that thing is
// off, without unpicking the rest. Each pull request that adds a thing
// adds its switch to this file, with a line on what it turns on.

export const SWITCHES: Record<string, boolean> = {
  // A watcher over the line, and "Make it fail": the EHR gives no answer,
  // and the alert goes out on Slack, email, and text.
  failingRun: true,
  // Watch and Code on the screen: the run as code, from a real sample
  // project, with a mark that follows the step.
  codeView: true,
  // The eBay store agent's page plays its scene, drawn from the kit, in
  // place of "Scene coming". A suggested scene. He has not described it.
  ebayStoreScene: true,
  // The data warehouse and chat bot page plays its scene, drawn from the
  // kit, in place of "This scene is being drawn". A suggested scene. He
  // has not described it.
  dataWarehouseScene: true,
};

/** Whether a new thing is on. A switch that is not in the file is off. */
export const isOn = (name: string): boolean =>
  Object.hasOwn(SWITCHES, name) && SWITCHES[name];
