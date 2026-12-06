// The MCP server's Worker. It has no bindings, so it can read nothing and
// keep nothing. server.ts holds all it does. The bundle is the samples'
// files and the drawn scenes, read from the repo at build time by
// bundle-samples.ts.
import bundle from "./generated/bundle.json" with { type: "json" };
import type { Bundle } from "./bundle-types.ts";
import { handle } from "./server.ts";

const BUNDLE: Bundle = bundle;

export default {
  fetch(request: Request): Promise<Response> {
    return handle(request, BUNDLE);
  },
};
