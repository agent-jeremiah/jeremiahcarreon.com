// The MCP server's Worker. It has no bindings, so it can read nothing and
// keep nothing. server.ts holds all it does.
//
// "mcp-bundle" is the samples' files and the drawn scenes, read from the
// repo at build time by bundle-samples.ts. wrangler.jsonc points the name
// at src/generated/bundle.json, and bundle.d.ts gives its type, so the
// code checks before the file is made.
import bundle from "mcp-bundle";
import { handle } from "./server.ts";

export default {
  fetch(request: Request): Promise<Response> {
    return handle(request, bundle);
  },
};
