// Build your own: the MCP server on this domain, and a first prompt to
// hand to Claude or any agent that can use one. No command is printed:
// every command the site prints has to run in CI. The block under the
// page and the monitor's Build tab both show these words.

export const SERVER = "https://mcp.jeremiahcarreon.com/mcp";

export const PROMPT = `Use the MCP server at ${SERVER}. Call its build_prior_authorization tool with step 1, then walk me through building my own prior authorization flow, one step at a time.`;

/** What the server will ask, in one line. */
export const ASKS =
  "The server walks you through it one step at a time: your EHR, its API, a key you save on your own machine, one test patient, your earlier letters, and the size of the job. Then it gives a plan with my defaults.";

export const KEEPS =
  "It has no login, keeps nothing, and never asks for a key or patient data.";
