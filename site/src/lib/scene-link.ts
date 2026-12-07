// A script from the page's address: /create#scene=<the script>. The MCP
// server hands these links out after each check, and the evals write one
// per talk. The page draws only a script that passes the same check the
// server runs. This file loads only when the address carries a script, so
// the page starts as small as it did.

import { checkScript, decodeScript } from "./scene-schema";

const MARK = "#scene=";

/** The script in an address's #scene=, if it is one the stage may play. */
export function scriptFromHash(hash: string): Record<string, unknown> | null {
  if (!hash.startsWith(MARK)) return null;
  const script = decodeScript(hash.slice(MARK.length));
  if (script === null) return null;
  return checkScript(script, { forLink: true }).ok ? script : null;
}
