// The one command, from direction/14. It runs the built site, the MCP
// server, and the chat on this machine, with Node only, from the bundle
// pack.ts makes. In the unpacked folder:
//
//   node serve.mjs
//
// It installs nothing and opens one port, on 127.0.0.1 only: 4400, or
// PORT if it is set. The chat runs on recorded replies. With CHAT_MODE=live
// it calls the model in CHAT_MODEL, Sonnet 5.5 when that is not set, with
// the key from ANTHROPIC_API_KEY.
//
// It logs only that it started and where. Never anything a visitor sends.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Bundle } from "../mcp/src/bundle-types.ts";
import { createLocalServer, headerRules } from "./src/server.ts";
import { localHandlers, spentLine } from "./src/stack.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "site");
const port = Number(process.env.PORT ?? "4400");
const bundle = JSON.parse(
  readFileSync(join(here, "mcp-bundle.json"), "utf8"),
) as Bundle;

const stack = localHandlers({
  mcpEndpoint: `http://127.0.0.1:${String(port)}/mcp`,
  bundle,
  mode: process.env.CHAT_MODE,
  apiKey: process.env.ANTHROPIC_API_KEY,
  model: process.env.CHAT_MODEL,
  say: (line) => {
    console.log(line);
  },
});

const server = createLocalServer({
  root,
  rules: headerRules(readFileSync(join(root, "_headers"), "utf8")),
  chat: stack.chat,
  mcp: stack.mcp,
});

// On Ctrl+C, or when it is told to stop, it says what the talks since it
// started cost: the calls to the model, and the dollars (direction/28).
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    console.log(spentLine(stack.spent()));
    server.close();
    process.exit(0);
  });
}

server.listen(port, "127.0.0.1", () => {
  const at = `http://127.0.0.1:${String(port)}`;
  console.log(`The site is at ${at}/create, with ${stack.mode} replies.`);
  console.log(`The MCP server is at ${at}/mcp, for your own agent too.`);
  console.log("Press Ctrl+C to stop.");
});
